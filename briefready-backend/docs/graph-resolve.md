# BriefReady v0.3: Graph and Resolve modes

## Rule-first execution

No account or LLM key is required. `BRIEFREADY_ANALYSIS_MODE=rules` is the default. Even configured API credentials do not trigger a network call in this mode. To opt into semantic enhancement, set `BRIEFREADY_ANALYSIS_MODE=hybrid`, `BRIEFREADY_LLM_API_KEY`, and `BRIEFREADY_LLM_MODEL`. Hybrid results are validated against source evidence, merged with deterministic findings, and fall back to the rule engine when unavailable. Only Python-verified explicit edges become hard prerequisites; semantic suggestions and domain hints stay inferred.

## Graph Mode

The compiler produces requirement IDs, issue IDs and dependency pairs. A dependency edge points **from prerequisite to dependent**. This deliberately makes execution ordering and impact traversal straightforward. For reliable explicit relationships, provide labelled requirements:

```text
R1: Users must import data.
R2: Users must analyze the dataset after R1.
R3: Users must create a report after R2.
```

The parser also accepts `depends on`, `requires`, named references and `before` when the referenced statement can be identified unambiguously. A missing labelled reference or a duplicate label produces a blocking diagnostic rather than inventing a relationship. General feature heuristics produce **inferred** edges: they are useful for visual review, but never treated as hard prerequisites.

### Implementation

- Adjacency list: maps prerequisite requirement IDs to direct dependents.
- Reverse adjacency: identifies upstream prerequisites and blockers.
- Breadth-first traversal: calculates the transitive impact of a requirement change.
- Tarjan strongly connected components: finds exact circular dependency groups, including self-loops. Downstream requirements are not incorrectly called part of the cycle.
- Kahn topological layering: proposes implementation order on explicit dependencies; cycles and their descendants remain unscheduled.

All algorithms are implemented in ordinary Python, not an external graph API. Worst-case traversal is O(V+E); the prototype computes per-node impact, which can repeat traversal. Its configured requirement and dependency limits keep this bounded.

### API

`GET /api/v1/projects/{project_id}/graph`

The graph JSON supplies `nodes`, `edges`, `metrics`, `cycles`, `dependency_layers` and `unscheduled_requirement_ids`. For each requirement node, `layer` is zero-based; `blocked_by` lists upstream requirements with unresolved problems, `dependency_status` distinguishes `clear`, `needs_review`, `upstream_blocked` and `cycle`. Keep the node's own compiler `status` visible too. `dependency_layers` represents ordering constraints, not a guarantee that the requirements in that layer are implementation-ready.

`GET /api/v1/projects/{project_id}/graph/impact/{requirement_id}`

Lists direct and transitive prerequisites, direct dependents, impacted requirements, inferred-only impacted requirements, affected issues and upstream blockers. Use the selected requirement ID from the project or graph response. The downstream definite-impact list contains only explicit edges; inferred-only impacts are deliberately separate.

## Resolve Mode

A source compiler should not mark a problem fixed just because somebody typed an answer. Resolve therefore maintains a prioritized work queue and validates a human-approved source amendment before committing it.

- **Queue:** open compiler diagnostics, exact source excerpts, targeted questions, suggested permitted edits and explicit downstream impact.
- **Priority:** errors before warnings before informational cleanup; within a severity, issues with more downstream dependents come first.
- **Preview:** apply a user-specified replacement or append operation to a temporary source copy and recompile. Nothing is persisted.
- **Apply:** repeat validation against the current project revision; save the edited source, new analysis, decision and new revision only if the target diagnostic is no longer detected. If new problems are found, the new report exposes them. No hidden auto-resolution by an LLM takes place.
- **Record-only:** the existing `/resolve` route records an answer for discussion, but does not close the diagnostic. The queue still shows the issue with its recorded answer.

### API

`GET /api/v1/projects/{project_id}/resolve/queue`

Returns work counts and `items[]`, with question ID, severity, source evidence, affected requirements, downstream impact, recorded answer, suggested fix and `next_question_id`.

`POST /api/v1/projects/{project_id}/resolve/preview`

`POST /api/v1/projects/{project_id}/resolve/apply`

Both use the same payload. Copy `question_id` and `span_index` from the queue; choose a replacement based on the actual stakeholder decision.

```json
{
  "expected_revision": 1,
  "question_id": "<q-id-from-queue>",
  "answer": "The project allows uploads for authorized users.",
  "operation": "replace",
  "span_index": 1,
  "replacement": "Users may upload files."
}
```

For `append`, omit `span_index`. For example, append a missing labelled requirement or a confirmed payment decision. An unsuccessful apply returns 422 including the recompiled preview, with no saved change. A stale project revision returns 409. Preview is not an authorization token; apply re-evaluates the same edit on the current revision. If hybrid validation becomes unavailable for a hybrid-analyzed project, apply fails rather than declaring the semantic finding resolved by an unrelated fallback.

Successful apply returns the new `project`, `decision`, result `preview`, and updated `queue`. The project's revision increments and accepted decisions persist as an audit trail. This is meaningful progress: the source itself changes and gets analyzed again. A direct manual recompile with a wholly revised brief starts a new analysis; earlier decisions are still available in historical revisions. Recompiling unchanged source retains the recorded decisions.

## Demonstration workflow

1. Create a project with `POST /api/v1/projects`.
2. Inspect source diagnostics and the Graph view.
3. Open Resolve queue, choose a blocking issue and review source evidence.
4. Preview a user-approved edit. If the diagnostic remains, revise the edit.
5. Apply with the current revision; query Graph and Queue again.
6. Export `/brief` or `/brief.md` once no blocking issue is detected.

### Limits

The rule engine is lexical and pattern-based, not an exhaustive natural-language reasoning system. Explicit labels support the most reliable dependency mapping. Inferred dependencies require human review and do not block readiness. The score is a triage heuristic. A successful resolution means that the selected diagnostic is no longer detected after recompilation, not that correctness is independently proven. Live LLM calls remain unverified without real credentials. Older stored analyses may have historical answer-only status semantics; recompile their original brief to refresh validation. Projects retain owner-scoped SQLite persistence. Supabase-backed custom authentication is implemented, with production identity hardening still outstanding.
