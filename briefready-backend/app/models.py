from __future__ import annotations

from datetime import datetime
from enum import StrEnum
from typing import Literal
from pydantic import BaseModel, Field, ConfigDict, field_validator


class RequirementKind(StrEnum):
    FUNCTIONAL = "functional"
    NON_FUNCTIONAL = "non_functional"
    CONSTRAINT = "constraint"
    BUSINESS = "business"


class Severity(StrEnum):
    ERROR = "error"
    WARNING = "warning"
    INFO = "info"


class IssueKind(StrEnum):
    AMBIGUITY = "ambiguity"
    MISSING_DECISION = "missing_decision"
    CONFLICT = "conflict"
    DUPLICATE = "duplicate"
    DEPENDENCY = "dependency"
    COVERAGE = "coverage"


class Requirement(BaseModel):
    id: str
    title: str
    description: str
    kind: RequirementKind
    source_text: str
    status: Literal["confirmed", "needs_clarification", "blocked"] = "confirmed"
    decision_ids: list[str] = Field(default_factory=list)


class Issue(BaseModel):
    id: str
    title: str
    description: str
    severity: Severity
    kind: IssueKind
    requirement_ids: list[str] = Field(default_factory=list)
    status: Literal["open", "answered"] = "open"
    question_id: str | None = None


class Question(BaseModel):
    id: str
    issue_id: str
    prompt: str
    rationale: str
    options: list[str] = Field(default_factory=list)
    status: Literal["open", "answered"] = "open"
    answer: str | None = None


class Dependency(BaseModel):
    id: str
    prerequisite_id: str
    dependent_id: str
    reason: str
    confidence: Literal["explicit", "inferred"]


class Decision(BaseModel):
    id: str
    question_id: str
    issue_id: str
    question: str
    answer: str
    created_at: datetime
    requirement_ids: list[str] = Field(default_factory=list)
    action: Literal["record_only", "source_fix"] = "record_only"
    result: Literal["recorded", "not_detected_after_recompile"] = "recorded"
    previous_source_hash: str | None = None
    updated_source_hash: str | None = None


class Analysis(BaseModel):
    engine: Literal["rules", "llm"]
    notice: str | None = None
    requirements: list[Requirement] = Field(default_factory=list)
    issues: list[Issue] = Field(default_factory=list)
    questions: list[Question] = Field(default_factory=list)
    dependencies: list[Dependency] = Field(default_factory=list)
    decisions: list[Decision] = Field(default_factory=list)
    readiness_score: int = Field(ge=0, le=100)
    ready: bool


class ChatMessage(BaseModel):
    role: Literal["user", "assistant"]
    content: str
    created_at: datetime


class Project(BaseModel):
    id: str
    title: str
    raw_brief: str
    revision: int = Field(ge=1)
    created_at: datetime
    updated_at: datetime
    analysis: Analysis
    chat_messages: list[ChatMessage] = Field(default_factory=list)


class ProjectSummary(BaseModel):
    id: str
    title: str
    revision: int
    updated_at: datetime
    readiness_score: int
    ready: bool


class CleanInput(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True, extra="forbid")


class CreateProject(CleanInput):
    title: str = Field(min_length=1, max_length=120)
    raw_brief: str = Field(min_length=5, max_length=20000)


class UpdateProject(CleanInput):
    title: str = Field(min_length=1, max_length=120)


class CompileProject(CleanInput):
    raw_brief: str | None = Field(default=None, min_length=5, max_length=20000)
    expected_revision: int | None = Field(default=None, ge=1)


class ChatTurn(CleanInput):
    message: str = Field(min_length=1, max_length=4000)
    expected_revision: int = Field(ge=1)


class SubmitAnswer(CleanInput):
    question_id: str = Field(min_length=1, max_length=100)
    answer: str = Field(min_length=1, max_length=4000)
    expected_revision: int = Field(ge=1)


class GraphNode(BaseModel):
    id: str
    label: str
    type: Literal["requirement", "issue"]
    status: str
    kind: str
    description: str
    layer: int | None = None
    dependency_status: Literal["clear", "needs_review", "upstream_blocked", "cycle"] | None = None
    blocked_by: list[str] = Field(default_factory=list)
    upstream_count: int = 0
    downstream_count: int = 0


class GraphEdge(BaseModel):
    id: str
    source: str
    target: str
    type: Literal["dependency", "issue"]
    label: str
    confidence: Literal["explicit", "inferred"] | None = None


class GraphCycle(BaseModel):
    requirement_ids: list[str]
    dependency_ids: list[str]


class GraphMetrics(BaseModel):
    requirement_count: int
    issue_count: int
    explicit_dependency_count: int
    inferred_dependency_count: int
    cycle_count: int
    unscheduled_count: int
    upstream_blocked_count: int


class GraphImpact(BaseModel):
    project_id: str
    revision: int
    requirement_id: str
    direct_prerequisite_ids: list[str]
    prerequisite_ids: list[str]
    direct_dependent_ids: list[str]
    impacted_requirement_ids: list[str]
    inferred_only_impacted_ids: list[str]
    affected_issue_ids: list[str]
    blocked_by: list[str]


class Graph(BaseModel):
    project_id: str
    revision: int
    nodes: list[GraphNode]
    edges: list[GraphEdge]
    metrics: GraphMetrics
    cycles: list[GraphCycle]
    dependency_layers: list[list[str]]
    unscheduled_requirement_ids: list[str]


class RevisionSummary(BaseModel):
    revision: int
    reason: str
    created_at: datetime
    readiness_score: int
    ready: bool


class Brief(BaseModel):
    project_id: str
    revision: int
    title: str
    ready: bool
    readiness_score: int
    requirements: list[Requirement]
    dependencies: list[Dependency]
    decisions: list[Decision]
    unresolved_issues: list[Issue]
    markdown: str
