"""Derived Graph and exportable project brief views."""
from .models import Brief, Graph, Project
from .graph_engine import GraphService


def graph_for(project: Project) -> Graph:
    return GraphService(project).graph()


def brief_for(project: Project) -> Brief:
    a = project.analysis
    unresolved = [i for i in a.issues if i.status == "open"]
    lines = [f"# {project.title}", "", f"Revision: {project.revision}",
             f"Readiness: {a.readiness_score}/100 ({'No unresolved blocking issues detected' if a.ready else 'Needs clarification'})",
             "", "> Readiness is a triage assessment, not an independent verification of the requirements.", "", "## Requirements"]
    for r in a.requirements:
        lines.extend([f"- **{r.title}** ({r.kind}, {r.status})", f"  - Source: {r.source_text}"])
    if not a.requirements:
        lines.append("No concrete requirements were extracted.")
    lines.extend(["", "## Dependencies"])
    reqs = {r.id: r.title for r in a.requirements}
    for d in a.dependencies:
        lines.append(f"- {reqs[d.prerequisite_id]} → {reqs[d.dependent_id]} ({d.confidence}): {d.reason}")
    if not a.dependencies:
        lines.append("No dependencies identified.")
    lines.extend(["", "## Recorded decisions"])
    for d in a.decisions:
        lines.extend([f"- **{d.question}**", f"  - Answer: {d.answer}"])
    if not a.decisions:
        lines.append("No decisions recorded.")
    lines.extend(["", "## Open issues"])
    for i in unresolved:
        lines.append(f"- [{i.severity.upper()}] **{i.title}:** {i.description}")
    if not unresolved:
        lines.append("No open issues detected.")
    return Brief(project_id=project.id, revision=project.revision, title=project.title, ready=a.ready,
                 readiness_score=a.readiness_score, requirements=a.requirements, dependencies=a.dependencies,
                 decisions=a.decisions, unresolved_issues=unresolved, markdown="\n".join(lines)+"\n")
