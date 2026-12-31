from __future__ import annotations

from contextlib import asynccontextmanager
from datetime import datetime, timezone
from uuid import uuid4

from fastapi import FastAPI, HTTPException, Query, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, PlainTextResponse

from .config import Settings
from .compiler import CompileInput, CompileReport, CompileService, FixInput, FixPreview, InvalidFix, StaleSource, build_report
from .engine import RequirementEngine
from .models import (Brief, CompileProject, CreateProject, Graph, Project, ProjectSummary,
                     Question, RevisionSummary, SubmitAnswer)
from .repository import ProjectNotFound, Repository, RevisionConflict
from .views import brief_for, graph_for


def create_app(settings: Settings | None = None) -> FastAPI:
    settings = settings or Settings()

    @asynccontextmanager
    async def lifespan(app: FastAPI):
        app.state.repository = Repository(settings.db_path)
        app.state.engine = RequirementEngine(settings)
        app.state.compiler = CompileService(app.state.engine)
        yield

    app = FastAPI(title="BriefReady API", version="0.2.0", lifespan=lifespan,
                  description="Compile raw briefs, map dependencies, and resolve missing project decisions. Local prototype; authentication is not implemented.")
    app.add_middleware(CORSMiddleware, allow_origins=settings.cors_origins,
                       allow_credentials=False, allow_methods=["GET", "POST", "OPTIONS"], allow_headers=["Content-Type"])

    @app.exception_handler(ProjectNotFound)
    async def not_found(_: Request, exc: ProjectNotFound):
        return JSONResponse(status_code=404, content={"detail": "Project or revision not found."})

    @app.exception_handler(RevisionConflict)
    async def conflict(_: Request, exc: RevisionConflict):
        return JSONResponse(status_code=409, content={"detail": str(exc)})

    @app.get("/", tags=["System"])
    async def root():
        return {"service": "BriefReady", "version": "0.2.0", "docs": "/docs", "health": "/health"}

    @app.get("/health", tags=["System"])
    async def health():
        with app.state.repository.connection() as conn:
            conn.execute("SELECT 1").fetchone()
        return {"status": "ok", "engine_configured": "llm" if settings.llm_enabled else "rules", "database": "sqlite"}

    @app.post("/api/v1/compile", response_model=CompileReport, tags=["Compile"],
              summary="Compile a raw brief and return source-linked diagnostics")
    async def compile_source(body: CompileInput):
        return await app.state.compiler.compile(body.raw_brief)

    @app.post("/api/v1/compile/fix", response_model=FixPreview, tags=["Compile"],
              summary="Preview a user-provided source edit and recompile")
    async def preview_fix(body: FixInput):
        try:
            return await app.state.compiler.fix(body)
        except StaleSource as exc:
            raise HTTPException(status_code=409, detail=str(exc))
        except InvalidFix as exc:
            raise HTTPException(status_code=422, detail=str(exc))

    prefix = "/api/v1/projects"

    @app.get(prefix + "/{project_id}/diagnostics", response_model=CompileReport, tags=["Compile"],
             summary="Get current project diagnostics without another AI call")
    async def project_diagnostics(project_id: str):
        project = app.state.repository.get(project_id)
        return build_report(project.raw_brief, project.analysis)

    @app.post(prefix, response_model=Project, status_code=201, tags=["Projects"])
    async def create_project(body: CreateProject):
        analysis = await app.state.engine.compile(body.raw_brief)
        timestamp = datetime.now(timezone.utc)
        project = Project(id=str(uuid4()), title=body.title, raw_brief=body.raw_brief, revision=1,
                          created_at=timestamp, updated_at=timestamp, analysis=analysis)
        return app.state.repository.create(project)

    @app.get(prefix, response_model=list[ProjectSummary], tags=["Projects"])
    async def get_projects(limit: int = Query(50, ge=1, le=100), offset: int = Query(0, ge=0)):
        return app.state.repository.list(limit, offset)

    @app.get(prefix + "/{project_id}", response_model=Project, tags=["Projects"])
    async def get_project(project_id: str):
        return app.state.repository.get(project_id)

    @app.post(prefix + "/{project_id}/compile", response_model=Project, tags=["Compile"])
    async def compile_project(project_id: str, body: CompileProject):
        current = app.state.repository.get(project_id)
        if body.expected_revision is not None and body.expected_revision != current.revision:
            raise RevisionConflict("The project changed; refresh before recompiling.")
        raw = body.raw_brief if body.raw_brief is not None else current.raw_brief
        # Preserve decisions on an unchanged source. Revised briefs start a fresh
        # analysis so prior answers cannot silently apply to altered requirements.
        decisions = current.analysis.decisions if raw == current.raw_brief else []
        analysis = await app.state.engine.compile(raw, decisions)
        next_project = current.model_copy(update={"raw_brief": raw, "analysis": analysis,
            "revision": current.revision + 1, "updated_at": datetime.now(timezone.utc)})
        return app.state.repository.save(next_project, current.revision, "compiled")

    @app.get(prefix + "/{project_id}/graph", response_model=Graph, tags=["Graph"])
    async def graph(project_id: str):
        return graph_for(app.state.repository.get(project_id))

    @app.get(prefix + "/{project_id}/questions", response_model=list[Question], tags=["Resolve"])
    async def questions(project_id: str, include_answered: bool = False):
        qs = app.state.repository.get(project_id).analysis.questions
        return qs if include_answered else [q for q in qs if q.status == "open"]

    @app.post(prefix + "/{project_id}/resolve", response_model=Project, tags=["Resolve"])
    async def resolve(project_id: str, body: SubmitAnswer):
        current = app.state.repository.get(project_id)
        if body.expected_revision != current.revision:
            raise RevisionConflict("The project changed; refresh before answering.")
        try:
            analysis = app.state.engine.resolve(current.analysis, body.question_id, body.answer)
        except KeyError:
            raise HTTPException(status_code=404, detail="Question not found in current revision.")
        except ValueError as exc:
            raise HTTPException(status_code=422, detail=str(exc))
        next_project = current.model_copy(update={"analysis": analysis, "revision": current.revision + 1,
                                                "updated_at": datetime.now(timezone.utc)})
        return app.state.repository.save(next_project, current.revision, "decision_recorded")

    @app.get(prefix + "/{project_id}/brief", response_model=Brief, tags=["Export"])
    async def brief(project_id: str):
        return brief_for(app.state.repository.get(project_id))

    @app.get(prefix + "/{project_id}/brief.md", response_class=PlainTextResponse, tags=["Export"])
    async def brief_markdown(project_id: str):
        return PlainTextResponse(brief_for(app.state.repository.get(project_id)).markdown, media_type="text/markdown")

    @app.get(prefix + "/{project_id}/history", response_model=list[RevisionSummary], tags=["History"])
    async def history(project_id: str):
        return app.state.repository.history(project_id)

    @app.get(prefix + "/{project_id}/history/{revision}", response_model=Project, tags=["History"])
    async def revision(project_id: str, revision: int):
        return app.state.repository.get_revision(project_id, revision)

    return app


app = create_app()
