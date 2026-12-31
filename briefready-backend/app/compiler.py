"""Compile Mode: source-addressed diagnostics and user-approved edit previews.

Offsets are Unicode code-point indices (Python strings), end exclusive.
The service does not guess business decisions or claim independent verification.
"""
from __future__ import annotations

import hashlib
import re
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

from .engine import RequirementEngine, duplicate_key, split_requirements
from .models import Analysis, Issue, IssueKind, Requirement, Severity


class SourceSpan(BaseModel):
    start_offset: int
    end_offset: int
    start_line: int
    start_column: int
    end_line: int
    end_column: int
    text: str


class CompileRequirement(BaseModel):
    requirement: Requirement
    evidence: list[SourceSpan]


class SuggestedFix(BaseModel):
    action: Literal["edit_source", "add_decision", "choose_precedence", "remove_duplicate", "split_brief"]
    instruction: str
    question: str | None = None
    options: list[str] = Field(default_factory=list)
    allowed_operations: list[Literal["replace", "append"]]


class CompileDiagnostic(BaseModel):
    id: str
    code: str
    severity: Severity
    kind: IssueKind
    title: str
    message: str
    requirement_ids: list[str]
    evidence: list[SourceSpan]
    fix: SuggestedFix


class CompileSummary(BaseModel):
    errors: int
    warnings: int
    information: int
    requirements: int
    confirmed_requirements: int
    missing_decisions: int
    unresolved_requirements: int


class CompileReport(BaseModel):
    source_hash: str
    offset_encoding: Literal["unicode_codepoint"] = "unicode_codepoint"
    engine: Literal["rules", "llm"]
    notice: str | None = None
    readiness_score: int
    ready: bool
    summary: CompileSummary
    requirements: list[CompileRequirement]
    confirmed_requirement_ids: list[str]
    diagnostics: list[CompileDiagnostic]


class CompileInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    raw_brief: str = Field(min_length=5, max_length=20000)

    @field_validator("raw_brief")
    @classmethod
    def nonempty_brief(cls, value: str) -> str:
        if len(value.strip()) < 5:
            raise ValueError("Provide at least five non-whitespace characters.")
        # Preserve whitespace for correct editor offsets and source hash.
        return value


class FixInput(CompileInput):
    source_hash: str = Field(pattern=r"^[0-9a-f]{64}$")
    diagnostic_id: str = Field(min_length=1, max_length=100)
    operation: Literal["replace", "append"]
    span_index: int | None = Field(default=None, ge=0)
    replacement: str = Field(max_length=4000)


class FixPreview(BaseModel):
    raw_brief: str
    previous_source_hash: str
    edited_diagnostic_id: str
    target_status: Literal["still_detected", "not_detected_after_recompile"]
    removed_diagnostic_ids: list[str]
    added_diagnostic_ids: list[str]
    previous_readiness_score: int
    report: CompileReport
    note: str = "This preview does not save a project. A missing diagnostic is not independent proof that the requirement is correct."


class StaleSource(Exception):
    pass


class InvalidFix(Exception):
    pass


def source_hash(raw: str) -> str:
    return hashlib.sha256(raw.encode("utf-8")).hexdigest()


def make_span(raw: str, start: int, end: int) -> SourceSpan:
    return SourceSpan(start_offset=start, end_offset=end,
                      start_line=raw.count("\n", 0, start) + 1,
                      start_column=start - raw.rfind("\n", 0, start),
                      end_line=raw.count("\n", 0, end) + 1,
                      end_column=end - raw.rfind("\n", 0, end),
                      text=raw[start:end])


def all_spans(raw: str, excerpt: str) -> list[SourceSpan]:
    if not excerpt:
        return []
    return [make_span(raw, match.start(), match.end()) for match in re.finditer(re.escape(excerpt), raw)]


def unique_spans(spans: list[SourceSpan]) -> list[SourceSpan]:
    return sorted({(s.start_offset, s.end_offset): s for s in spans}.values(), key=lambda s: (s.start_offset, s.end_offset))


# Stable diagnostic codes support a developer-facing Problems panel.
SPECIFIC_CODES = {
    "Unmeasurable criterion": "BR101",
    "Unspecified scope": "BR201",
    "Payment method unspecified": "BR202",
    "Missing feature scope": "BR203",
    "Partial brief coverage": "BR204",
    "Oversized requirement": "BR205",
    "Diagnostic coverage limit": "BR206",
    "Dependency coverage limit": "BR207",
    "Conflicting requirements": "BR301",
    "Incompatible numerical constraints": "BR302",
    "Conflicting checkout authentication policy": "BR303",
    "Duplicate requirement": "BR401",
    "Circular dependency": "BR501",
    "Missing dependency reference": "BR502",
    "Ambiguous dependency reference": "BR503",
    "Duplicate requirement reference": "BR504",
}
KIND_CODES = {
    IssueKind.AMBIGUITY: "BR100",
    IssueKind.MISSING_DECISION: "BR200",
    IssueKind.CONFLICT: "BR300",
    IssueKind.DUPLICATE: "BR400",
    IssueKind.DEPENDENCY: "BR500",
    IssueKind.COVERAGE: "BR600",
}


def diagnostic_fix(issue: Issue, analysis: Analysis, evidence: list[SourceSpan]) -> SuggestedFix:
    question = next((q for q in analysis.questions if q.id == issue.question_id), None)
    common = dict(question=question.prompt if question else None, options=question.options if question else [])
    replace = ["replace"] if evidence else []
    if issue.kind == IssueKind.COVERAGE:
        return SuggestedFix(action="split_brief", instruction="Split the brief or statement into smaller independently testable requirements, then run Compile again.", allowed_operations=replace, **common)
    if issue.kind == IssueKind.CONFLICT:
        return SuggestedFix(action="choose_precedence", instruction="Confirm which conflicting statement is intended. Rewrite or remove the other statement, then recompile.", allowed_operations=replace, **common)
    if issue.kind == IssueKind.DUPLICATE:
        return SuggestedFix(action="remove_duplicate", instruction="Compare the repeated statements and remove one only if they represent the same requirement.", allowed_operations=replace, **common)
    if issue.kind == IssueKind.DEPENDENCY:
        operations = replace + (["append"] if issue.title == "Missing dependency reference" else [])
        return SuggestedFix(action="edit_source", instruction="Clarify the prerequisite relationship in the affected source and recompile.", allowed_operations=operations, **common)
    if issue.kind == IssueKind.MISSING_DECISION:
        return SuggestedFix(action="add_decision", instruction="Provide the missing decision and add it to the brief, or replace the affected requirement with explicit wording.", allowed_operations=replace + ["append"], **common)
    return SuggestedFix(action="edit_source", instruction="Replace subjective wording with a measurable outcome, a threshold, or a specific acceptance test.", allowed_operations=replace, **common)


def build_report(raw: str, analysis: Analysis) -> CompileReport:
    requirements = [CompileRequirement(requirement=r, evidence=all_spans(raw, r.source_text)) for r in analysis.requirements]
    spans_by_id = {r.requirement.id: r.evidence for r in requirements}
    req_by_id = {r.id: r for r in analysis.requirements}
    diagnostics = []
    for issue in analysis.issues:
        if issue.status != "open":
            continue
        evidence = [s for rid in issue.requirement_ids for s in spans_by_id.get(rid, [])]
        if issue.kind == IssueKind.DUPLICATE:
            # Also highlight punctuation/case variations that normalize to the
            # duplicate source statement in deterministic analysis.
            keys = {duplicate_key(req_by_id[rid].source_text) for rid in issue.requirement_ids if rid in req_by_id}
            for chunk in split_requirements(raw):
                if duplicate_key(chunk) in keys:
                    evidence.extend(all_spans(raw, chunk))
        evidence = unique_spans(evidence)
        diagnostics.append(CompileDiagnostic(id=issue.id, code=SPECIFIC_CODES.get(issue.title, KIND_CODES[issue.kind]),
            severity=issue.severity, kind=issue.kind, title=issue.title, message=issue.description,
            requirement_ids=issue.requirement_ids, evidence=evidence, fix=diagnostic_fix(issue, analysis, evidence)))
    order = {Severity.ERROR: 0, Severity.WARNING: 1, Severity.INFO: 2}
    diagnostics.sort(key=lambda d: (order[d.severity], d.evidence[0].start_offset if d.evidence else -1, d.code))
    confirmed = [r.id for r in analysis.requirements if r.status == "confirmed"]
    summary = CompileSummary(errors=sum(d.severity == Severity.ERROR for d in diagnostics),
        warnings=sum(d.severity == Severity.WARNING for d in diagnostics),
        information=sum(d.severity == Severity.INFO for d in diagnostics),
        requirements=len(requirements), confirmed_requirements=len(confirmed),
        missing_decisions=sum(d.kind == IssueKind.MISSING_DECISION for d in diagnostics),
        unresolved_requirements=len(requirements) - len(confirmed))
    return CompileReport(source_hash=source_hash(raw), engine=analysis.engine, notice=analysis.notice,
        readiness_score=analysis.readiness_score, ready=analysis.ready, summary=summary,
        requirements=requirements, confirmed_requirement_ids=confirmed, diagnostics=diagnostics)


class CompileService:
    def __init__(self, engine: RequirementEngine):
        self.engine = engine

    async def compile(self, raw: str) -> CompileReport:
        return build_report(raw, await self.engine.compile(raw))

    async def fix(self, body: FixInput, before_report: CompileReport | None = None) -> FixPreview:
        preview, _ = await self.fix_with_analysis(body, before_report)
        return preview

    async def fix_with_analysis(self, body: FixInput, before_report: CompileReport | None = None) -> tuple[FixPreview, Analysis]:
        raw = body.raw_brief
        if source_hash(raw) != body.source_hash:
            raise StaleSource("The brief has changed. Compile the current source before applying a fix.")
        before = before_report or await self.compile(raw)
        if before.source_hash != body.source_hash:
            raise StaleSource("The report no longer matches the source.")
        target = next((d for d in before.diagnostics if d.id == body.diagnostic_id), None)
        if target is None:
            raise StaleSource("This diagnostic is no longer present. Compile the current source again.")
        if body.operation not in target.fix.allowed_operations:
            raise InvalidFix("This operation is not supported for the selected diagnostic.")
        if body.operation == "replace":
            if body.span_index is None or body.span_index >= len(target.evidence):
                raise InvalidFix("Choose a valid diagnostic evidence span to replace.")
            span = target.evidence[body.span_index]
            replacement = body.replacement
            if replacement == span.text:
                raise InvalidFix("The replacement must change the source.")
            revised = raw[:span.start_offset] + replacement + raw[span.end_offset:]
            start, end = span.start_offset, span.start_offset + len(replacement)
            shift = len(replacement) - len(span.text)
            # Compare the recompiled diagnostic to the new edit and other
            # evidence locations, adjusted for offset changes.
            regions = [(start, end)]
            for prior in target.evidence:
                if prior.end_offset <= span.start_offset:
                    regions.append((prior.start_offset, prior.end_offset))
                elif prior.start_offset >= span.end_offset:
                    regions.append((prior.start_offset + shift, prior.end_offset + shift))
        else:
            if body.span_index is not None or not body.replacement.strip():
                raise InvalidFix("Append requires non-empty decision text and no evidence span index.")
            revised = raw + ("" if raw.endswith("\n") else "\n") + body.replacement.strip()
            regions = [(len(raw), len(revised))] + [(s.start_offset, s.end_offset) for s in target.evidence]
        if not 5 <= len(revised.strip()) or len(revised) > 20000:
            raise InvalidFix("The revised brief must contain between 5 and 20,000 characters.")
        after_analysis = await self.engine.compile(revised)
        after = build_report(revised, after_analysis)
        before_ids = {d.id for d in before.diagnostics}
        after_ids = {d.id for d in after.diagnostics}
        def related(d: CompileDiagnostic) -> bool:
            if d.id == target.id:
                return True
            if d.code != target.code:
                return False
            if not target.evidence or not d.evidence:
                return True
            return any(x.start_offset < b and a < x.end_offset for x in d.evidence for a, b in regions)
        return FixPreview(raw_brief=revised, previous_source_hash=before.source_hash,
            edited_diagnostic_id=target.id, target_status="still_detected" if any(related(d) for d in after.diagnostics) else "not_detected_after_recompile",
            removed_diagnostic_ids=sorted(before_ids - after_ids), added_diagnostic_ids=sorted(after_ids - before_ids),
            previous_readiness_score=before.readiness_score, report=after), after_analysis
