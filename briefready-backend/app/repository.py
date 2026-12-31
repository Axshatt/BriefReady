"""SQLite project storage with append-only revisions and optimistic locking."""
from __future__ import annotations

import sqlite3
from contextlib import contextmanager
from pathlib import Path
from typing import Iterator

from .models import Project, ProjectSummary, RevisionSummary


class ProjectNotFound(Exception):
    pass


class RevisionConflict(Exception):
    pass


class Repository:
    def __init__(self, db_path: str):
        self.db_path = db_path
        Path(db_path).parent.mkdir(parents=True, exist_ok=True)
        with self.connection() as conn:
            conn.executescript("""
                PRAGMA journal_mode=WAL;
                CREATE TABLE IF NOT EXISTS projects (
                    id TEXT PRIMARY KEY,
                    title TEXT NOT NULL,
                    revision INTEGER NOT NULL,
                    updated_at TEXT NOT NULL,
                    document TEXT NOT NULL
                );
                CREATE TABLE IF NOT EXISTS revisions (
                    project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
                    revision INTEGER NOT NULL,
                    reason TEXT NOT NULL,
                    created_at TEXT NOT NULL,
                    document TEXT NOT NULL,
                    PRIMARY KEY(project_id, revision)
                );
                CREATE INDEX IF NOT EXISTS projects_updated ON projects(updated_at DESC);
            """)

    @contextmanager
    def connection(self) -> Iterator[sqlite3.Connection]:
        conn = sqlite3.connect(self.db_path, timeout=10)
        conn.row_factory = sqlite3.Row
        conn.execute("PRAGMA foreign_keys = ON")
        try:
            with conn:
                yield conn
        finally:
            conn.close()

    def create(self, project: Project) -> Project:
        doc = project.model_dump_json()
        with self.connection() as conn:
            conn.execute("INSERT INTO projects VALUES (?, ?, ?, ?, ?)",
                         (project.id, project.title, project.revision, project.updated_at.isoformat(), doc))
            conn.execute("INSERT INTO revisions VALUES (?, ?, ?, ?, ?)",
                         (project.id, project.revision, "created", project.updated_at.isoformat(), doc))
        return project

    def get(self, project_id: str) -> Project:
        with self.connection() as conn:
            row = conn.execute("SELECT document FROM projects WHERE id=?", (project_id,)).fetchone()
        if row is None:
            raise ProjectNotFound(project_id)
        return Project.model_validate_json(row["document"])

    def list(self, limit: int, offset: int) -> list[ProjectSummary]:
        with self.connection() as conn:
            rows = conn.execute("SELECT document FROM projects ORDER BY updated_at DESC, id LIMIT ? OFFSET ?", (limit, offset)).fetchall()
        return [ProjectSummary(id=p.id, title=p.title, revision=p.revision, updated_at=p.updated_at,
                readiness_score=p.analysis.readiness_score, ready=p.analysis.ready)
                for p in (Project.model_validate_json(r["document"]) for r in rows)]

    def save(self, project: Project, expected_revision: int, reason: str) -> Project:
        if project.revision != expected_revision + 1:
            raise ValueError("Revision must increment exactly once")
        doc = project.model_dump_json()
        with self.connection() as conn:
            cursor = conn.execute("UPDATE projects SET title=?, revision=?, updated_at=?, document=? WHERE id=? AND revision=?",
                                  (project.title, project.revision, project.updated_at.isoformat(), doc, project.id, expected_revision))
            if cursor.rowcount != 1:
                raise RevisionConflict("The project changed; refresh before submitting another edit.")
            conn.execute("INSERT INTO revisions VALUES (?, ?, ?, ?, ?)",
                         (project.id, project.revision, reason, project.updated_at.isoformat(), doc))
        return project

    def history(self, project_id: str) -> list[RevisionSummary]:
        self.get(project_id)
        with self.connection() as conn:
            rows = conn.execute("SELECT revision, reason, created_at, document FROM revisions WHERE project_id=? ORDER BY revision DESC", (project_id,)).fetchall()
        result = []
        for row in rows:
            p = Project.model_validate_json(row["document"])
            result.append(RevisionSummary(revision=p.revision, reason=row["reason"], created_at=p.updated_at,
                                          readiness_score=p.analysis.readiness_score, ready=p.analysis.ready))
        return result

    def get_revision(self, project_id: str, revision: int) -> Project:
        with self.connection() as conn:
            row = conn.execute("SELECT document FROM revisions WHERE project_id=? AND revision=?", (project_id, revision)).fetchone()
        if row is None:
            raise ProjectNotFound(f"{project_id} revision {revision}")
        return Project.model_validate_json(row["document"])
