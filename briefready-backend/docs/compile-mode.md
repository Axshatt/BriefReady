# Compile Mode API

Compile Mode is the first working BriefReady workflow. Think of a developer's Problems panel, but for project specifications: the backend identifies potential specification defects, returns precise source locations, proposes what needs clarification, and recompiles after a human specifies a change.

## Pipeline

1. Parse statements from the raw brief and preserve their source excerpts.
2. Extract typed requirements (functional, non-functional, constraints, business goals).
3. Apply deterministic diagnostics for exact contradictions, contradictory numeric bounds, duplicates, vague criteria, missing decisions, and incomplete coverage.
4. If an LLM is configured, also run semantic analysis and merge its results with deterministic findings.
5. Build a source-linked Problems report with severity, diagnostic code, affected requirements, evidence spans, and permitted fix operations.
6. On a user-approved edit, check the source hash and selected diagnostic evidence, apply the edit to a preview, then recompile the new source.

## 1. Compile a brief

`POST /api/v1/compile`

```json
{
  "raw_brief": "Users must upload files.\nUsers must not upload files.\nThe search experience must be fast."
}
```

The response contains:

- `source_hash`: SHA-256 of the exact input, for optimistic edit checking.
- `engine`: `rules` or `llm` (when semantic analysis ran successfully alongside the rules).
- `summary`: error, warning, informational, requirement, confirmed-requirement, missing-decision and unresolved-requirement counts.
- `requirements`: typed requirements with source evidence.
- `confirmed_requirement_ids`: requirements without detected blocking issues. This label does not mean independently verified or approved by a stakeholder.
- `diagnostics`: open issues ordered by severity and source location. Each has a stable code, diagnostic ID, explanation, affected requirement IDs, exact source spans and fix guidance.
- `readiness_score` and `ready`: transparent heuristic based on currently detected errors and warnings, not a guarantee of specification quality.

### Source editor contract

`evidence` supplies `start_offset`, `end_offset`, `start_line`, `start_column`, `end_line`, `end_column`, and `text`.

Offsets are zero-based Unicode code-point indices (`end_offset` is exclusive); lines and columns are one-based. JavaScript strings and Monaco often use UTF-16 positions, so convert code-point offsets before using string `slice` or editor APIs when the brief contains emoji or characters outside the BMP. Do not trim or otherwise transform the raw string between Compile and Fix.

### Diagnostic codes

| Code | Meaning | Default severity in rule mode |
|---|---|---|
| BR101 | Subjective or unmeasurable criterion | Warning |
| BR201 | Unspecified scope / placeholder | Warning |
| BR202 | Payment method unspecified | Warning |
| BR203 | No concrete feature scope detected | Error |
| BR204 | Partial brief coverage | Error |
| BR205 | Oversized statement | Error |
| BR206 | Diagnostic/result coverage limit | Error |
| BR207 | Dependency coverage limit | Error |
| BR301 | Conflicting must/must-not statements for the same actor | Error |
| BR302 | Incompatible numeric bounds for the same measure and compatible units | Error |
| BR303 | Conflicting checkout authentication policy | Error |
| BR401 | Duplicate requirement | Info |
| BR501 | Circular explicit dependency | Error |
| BR502 | Missing dependency reference | Error |
| BR503 | Ambiguous dependency reference | Error |
| BR504 | Duplicate requirement reference | Error |

Semantic findings with other titles use the category-level codes BR100, BR200, BR300, BR400, BR500, or BR600. Rules are deliberately limited, and absence of a finding does not prove absence of a defect.

## 2. Preview a fix and recompile

`POST /api/v1/compile/fix`

Use the `source_hash` from the latest report, the selected diagnostic ID, and the exact raw brief. The next request replaces the second span of a conflict with user-approved wording:

```json
{
  "raw_brief": "Users must upload files.\nUsers must not upload files.\nThe search experience must be fast.",
  "source_hash": "<copy from compile result>",
  "diagnostic_id": "<copy BR301 diagnostic id>",
  "operation": "replace",
  "span_index": 1,
  "replacement": "Users may upload files."
}
```

For a missing decision, use `operation: "append"` and omit `span_index`. Include user-supplied wording, such as "Use mock payments during the prototype." Use only operations listed under the diagnostic's `fix.allowed_operations`.

The response returns the revised `raw_brief`, `report`, `target_status`, and diagnostic ID deltas. `not_detected_after_recompile` means the selected finding is no longer detected in the revised local area; it is not independent verification. `still_detected` means it remains detectable, even if its ID has changed. For a 409, compile the latest source again. For a 422, inspect the selected edit and allowed operations.

Neither dedicated endpoint saves a project. Persist a chosen preview with `POST /api/v1/projects/{id}/compile`, passing the returned `raw_brief` plus the expected project revision. This avoids silently changing a project's source before the user accepts the edit.

## 3. Existing project diagnostics

`GET /api/v1/projects/{id}/diagnostics`

Returns the same report shape for the stored project's latest analysis without making an additional LLM call.

## Quick local demo

```bash
BRIEFREADY_AUTH_MODE=dev python -m uvicorn app.main:app --reload
```

For this strictly local anonymous demo, use explicit dev mode. In configured authentication mode, authorize Swagger using an access JWT. Open `http://127.0.0.1:8000/docs`, expand Compile, and run the sample above. Or run `python examples/compile_demo.py` with the server running.

## Current limitations

- No LLM key is needed for deterministic mode. Live AI calls still need a configured provider and have not been verified with real credentials. Semantic output is validated, but may vary across runs. A fix preview may request recompilation if the model no longer returns the same diagnostic ID.
- Rule-based analysis is lexical, not a complete natural-language theorem prover. Compound statements, complex contradictions, different phrasing of actor names, and unit conversions may require semantic or human assessment.
- Metric-specific heuristics reduce false-positive ambiguity warnings, but do not prove an acceptance criterion fully captures stakeholder intent.
- Limits: 20,000 input characters, 80 statement candidates and 120 diagnostics; long/partial inputs receive coverage errors. Graph and Resolve now use the shared graph and validated resolution engines; see `graph-resolve.md`.
- API requests now require JWT authentication by default. See `authentication.md` for Supabase configuration and remaining security limitations.
