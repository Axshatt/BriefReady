"""Resolve Mode: prioritized work queue and validated, revisioned source fixes."""
from __future__ import annotations
from datetime import datetime, timezone
from typing import Literal
from pydantic import BaseModel, Field

from .compiler import (CompileService, FixInput, FixPreview, SourceSpan, SuggestedFix,
    InvalidFix, build_report)
from .engine import norm, stable_id
from .graph_engine import GraphService
from .models import CleanInput, Decision, Project, Severity


class ResolveItem(BaseModel):
    issue_id: str
    question_id: str
    diagnostic_id: str
    code: str
    severity: Severity
    title: str
    question: str
    rationale: str
    evidence: list[SourceSpan]
    suggested_fix: SuggestedFix
    affected_requirement_ids: list[str]
    downstream_requirement_ids: list[str]
    recorded_answer: str | None = None
    priority: Literal["blocker", "clarification", "cleanup"]


class ResolveQueue(BaseModel):
    project_id: str
    revision: int
    readiness_score: int
    ready: bool
    open_count: int
    blocker_count: int
    clarification_count: int
    cleanup_count: int
    recorded_decision_count: int
    validated_fix_count: int
    next_question_id: str | None
    items: list[ResolveItem]


class ResolveEdit(CleanInput):
    expected_revision: int = Field(ge=1)
    question_id: str = Field(min_length=1,max_length=100)
    answer: str = Field(min_length=1,max_length=4000)
    operation: Literal["replace", "append"]
    span_index: int | None = Field(default=None,ge=0)
    replacement: str = Field(max_length=4000)


class ResolveResult(BaseModel):
    project: Project
    decision: Decision
    preview: FixPreview
    queue: ResolveQueue


class ResolveQuestionNotFound(Exception):
    pass


class UnresolvedFix(Exception):
    def __init__(self, message: str, preview: FixPreview):
        super().__init__(message)
        self.preview=preview


def queue_for(project: Project) -> ResolveQueue:
    report=build_report(project.raw_brief,project.analysis)
    questions={q.issue_id:q for q in project.analysis.questions}
    graph=GraphService(project)
    items=[]
    for diagnostic in report.diagnostics:
        q=questions.get(diagnostic.id)
        if q is None:
            continue
        downstream=set()
        for rid in diagnostic.requirement_ids:
            if rid in graph.requirements:
                downstream.update(graph.impact(rid).impacted_requirement_ids)
        downstream.difference_update(diagnostic.requirement_ids)
        priority='blocker' if diagnostic.severity==Severity.ERROR else 'clarification' if diagnostic.severity==Severity.WARNING else 'cleanup'
        items.append(ResolveItem(issue_id=diagnostic.id,question_id=q.id,diagnostic_id=diagnostic.id,code=diagnostic.code,
            severity=diagnostic.severity,title=diagnostic.title,question=q.prompt,rationale=q.rationale,evidence=diagnostic.evidence,
            suggested_fix=diagnostic.fix,affected_requirement_ids=diagnostic.requirement_ids,
            downstream_requirement_ids=graph.ordered(downstream),recorded_answer=q.answer,priority=priority))
    order={'blocker':0,'clarification':1,'cleanup':2}
    # Resolve hard blockers first. Within a severity, prioritize changes that
    # impact more explicit downstream requirements.
    items.sort(key=lambda item:(order[item.priority],-len(item.downstream_requirement_ids),item.evidence[0].start_offset if item.evidence else -1,item.code))
    return ResolveQueue(project_id=project.id,revision=project.revision,readiness_score=project.analysis.readiness_score,
        ready=project.analysis.ready,open_count=len(items),blocker_count=sum(i.priority=='blocker' for i in items),
        clarification_count=sum(i.priority=='clarification' for i in items),cleanup_count=sum(i.priority=='cleanup' for i in items),
        recorded_decision_count=len(project.analysis.decisions),validated_fix_count=sum(d.action=='source_fix' for d in project.analysis.decisions),
        next_question_id=items[0].question_id if items else None,items=items)


class ResolveService:
    def __init__(self, compiler: CompileService):
        self.compiler=compiler

    async def _evaluate(self, project: Project, body: ResolveEdit):
        question=next((q for q in project.analysis.questions if q.id==body.question_id),None)
        if question is None:
            raise ResolveQuestionNotFound(body.question_id)
        issue=next((i for i in project.analysis.issues if i.id==question.issue_id and i.status=='open'),None)
        if issue is None:
            raise ResolveQuestionNotFound(body.question_id)
        if norm(body.answer) in {'idk',"i don't know",'unknown','tbd','undecided','later'}:
            raise InvalidFix('Provide a concrete decision, or leave the question open.')
        report=build_report(project.raw_brief,project.analysis)
        fix=FixInput(raw_brief=project.raw_brief,source_hash=report.source_hash,diagnostic_id=issue.id,
            operation=body.operation,span_index=body.span_index,replacement=body.replacement)
        preview,analysis=await self.compiler.fix_with_analysis(fix,report)
        return issue,question,report,preview,analysis

    async def preview(self, project: Project, body: ResolveEdit) -> FixPreview:
        _,_,_,preview,_=await self._evaluate(project,body)
        return preview

    async def apply(self, project: Project, body: ResolveEdit) -> ResolveResult:
        issue,question,before,preview,analysis=await self._evaluate(project,body)
        if project.analysis.engine=='llm' and analysis.engine!='llm':
            raise UnresolvedFix('Semantic revalidation was unavailable. No change was saved; recompile or retry with the intended analysis mode.',preview)
        if preview.target_status=='still_detected':
            raise UnresolvedFix('The selected diagnostic is still detected after recompiling. No change was saved.',preview)
        # Preserve accepted decisions as a revisioned audit trail. Decisions do not
        # suppress diagnostics; the revised source is the compiler's evidence.
        affected={r.id for r in analysis.requirements if r.id in issue.requirement_ids}
        selected=next(d for d in before.diagnostics if d.id==issue.id)
        if body.operation=='replace':
            span=selected.evidence[body.span_index]
            start,end=span.start_offset,span.start_offset+len(body.replacement)
        else:
            start,end=len(project.raw_brief),len(preview.raw_brief)
        for row in preview.report.requirements:
            if any(s.start_offset<end and start<s.end_offset for s in row.evidence):
                affected.add(row.requirement.id)
        decision=Decision(id=stable_id('decision',question.id,preview.report.source_hash,norm(body.answer)),question_id=question.id,
            issue_id=issue.id,question=question.prompt,answer=body.answer,created_at=datetime.now(timezone.utc),
            requirement_ids=[r.id for r in analysis.requirements if r.id in affected],action='source_fix',
            result='not_detected_after_recompile',previous_source_hash=before.source_hash,updated_source_hash=preview.report.source_hash)
        analysis.decisions=list(project.analysis.decisions)+[decision]
        for req in analysis.requirements:
            req.decision_ids=list(dict.fromkeys(d.id for d in analysis.decisions if req.id in d.requirement_ids))
        updated=project.model_copy(update={'raw_brief':preview.raw_brief,'analysis':analysis,'revision':project.revision+1,
            'updated_at':datetime.now(timezone.utc)})
        return ResolveResult(project=updated,decision=decision,preview=preview,queue=queue_for(updated))
