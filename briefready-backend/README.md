# BriefReady Backend (v0.2)

Python + FastAPI prototype for Round 2. It transforms an informal project brief into a traceable requirement model, a dependency graph, open clarification questions, and a versioned project brief.

## Run locally

Requires Python 3.11 or newer.

```bash
python -m venv .venv
source .venv/bin/activate       # Windows: .venv\\Scripts\\activate
python -m pip install -r requirements.txt
cp .env.example .env          # Windows: copy .env.example .env
python -m uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

Open **http://127.0.0.1:8000/docs** for interactive Swagger API documentation.

SQLite creates `data/briefready.db` automatically. Keep the server bound to localhost while developing: the prototype does not implement authentication, multi-tenant isolation, rate limits, or production database migration yet.

## Compile Mode (first prototype workflow)

Use `POST /api/v1/compile` without creating a project. It returns compiler-style errors, warnings, confirmed requirements, missing decisions, exact source evidence and suggested fix operations. Use `POST /api/v1/compile/fix` with an explicit user-approved edit to preview the corrected brief and run validation again. The preview is not automatically persisted.

Full contract, diagnostic codes and examples: [Compile Mode documentation](docs/compile-mode.md).

## How it works

```text
Raw brief
    │
    ▼
Compile → requirements + evidence + issues + clarification questions
    │
    ├── Graph → nodes and prerequisite-to-dependent edges
    │
    ├── Resolve → record decisions and recalculate triage readiness
    │
    └── Export → structured brief and Markdown
                ↓
          SQLite revision history
```

The rule-based engine runs without an API key. It detects common vague criteria, missing scope or payment decisions, duplicate statements, exact must/must-not conflicts, and explicit dependency cycles. Inferred dependencies are separately labelled. The `source_text` field preserves original wording.

The optional LLM engine adds semantic analysis alongside deterministic checks and uses an OpenAI-compatible chat-completions HTTP endpoint with a strict validated JSON format. To enable it, configure both `BRIEFREADY_LLM_API_KEY` and `BRIEFREADY_LLM_MODEL` in `.env`. You may set `BRIEFREADY_LLM_BASE_URL` to a compatible provider endpoint. Invalid or unavailable AI responses fall back to deterministic analysis; check the returned `analysis.engine` and `analysis.notice`. Enabling this mode sends the raw submitted brief to your configured provider. Use only data that you are authorized to send there. Keep `.env` private.

**Limitations:** Semantic analysis is limited without an LLM. The live LLM provider has not been verified without credentials. The readiness score is a transparent triage heuristic, not proof that a project is specification-complete. A human answer records a decision; it does not independently verify the answer. Conflict and dependency-cycle issues stay open until the brief itself is revised. Updated source text starts a new analysis and retains older decisions in revision history rather than silently applying them to changed scope. The rules engine processes up to 80 requirement statements from briefs of up to 20,000 characters; incomplete analysis is explicitly diagnosed.

## API reference

All project routes use `/api/v1/projects`. Responses include a current `revision`. Pass that revision back when resolving a question to prevent overwriting concurrent changes.

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/health` | Availability and configured analysis mode |
| POST | `/api/v1/compile` | Compile raw text into source-linked diagnostics without saving |
| POST | `/api/v1/compile/fix` | Preview an approved source edit and recompile |
| GET | `/api/v1/projects/{id}/diagnostics` | Compiler report for the current saved analysis |
| POST | `/api/v1/projects` | Create and automatically compile a project |
| GET | `/api/v1/projects` | List project summaries; supports `limit` and `offset` |
| GET | `/api/v1/projects/{id}` | Current project and analysis |
| POST | `/api/v1/projects/{id}/compile` | Recompile existing or revised raw brief |
| GET | `/api/v1/projects/{id}/graph` | Graph nodes and edges for the frontend |
| GET | `/api/v1/projects/{id}/questions` | Open clarification questions; `include_answered=true` includes recorded answers |
| POST | `/api/v1/projects/{id}/resolve` | Record a decision for one question |
| GET | `/api/v1/projects/{id}/brief` | Structured project brief |
| GET | `/api/v1/projects/{id}/brief.md` | Markdown export |
| GET | `/api/v1/projects/{id}/history` | Version summaries |
| GET | `/api/v1/projects/{id}/history/{revision}` | Previous project snapshot |

### Demo request

```bash
curl -X POST http://127.0.0.1:8000/api/v1/projects \
  -H 'Content-Type: application/json' \
  -d '{"title":"Online Store","raw_brief":"Build an online store. Users must browse products. Users must add products to the cart. Users must checkout. Payments should be secure. The site must be fast."}'
```

Take the returned `id` and a question's `id` from `analysis.questions`. Then call `POST /api/v1/projects/{id}/resolve`:

```json
{
  "question_id": "<question-id>",
  "answer": "The product catalog must load in under 2 seconds on a typical 4G connection.",
  "expected_revision": 1
}
```

### Frontend contract

- **Compile:** render `analysis.requirements`, `analysis.issues`, `analysis.readiness_score`, and `analysis.ready`. The score subtracts 25 for each open error and 10 for each open warning, with a floor of zero.
- **Graph:** use `nodes[].id` as node IDs, and `edges[].source` / `edges[].target` as references. Dependency arrows run from prerequisite to dependent. Issue edges connect issue nodes to affected requirements. Distinguish inferred from explicit dependencies.
- **Resolve:** show open `analysis.questions`, post one answer, then replace frontend state with the returned project and latest revision. A 409 response means refresh the project. Structural conflicts need an edited source brief, not only an answer.

## Project structure

```text
app/
  main.py          # FastAPI endpoints and lifecycle
  config.py        # Environment settings
  models.py        # Typed API models
  engine.py        # Rule/LLM analysis engines, validation, resolution
  compiler.py      # Source diagnostics, fix previews, recompile reports
  repository.py    # SQLite persistence and version history
  views.py         # Graph and brief views
tests/
  test_api.py      # API integration tests
  test_compile.py  # Compile and fix workflow tests
docs/compile-mode.md
examples/compile_demo.py
.env.example
requirements.txt
```

## Tests

Run `python -m unittest discover -s tests -v`.

Tests cover creation, requirements and source grounding, graph edge references, answering, stale revision protection, recompilation, export, history, validation, persistence, conflict detection, explicit cycle detection, and LLM fallback. No API key or real network call is needed.
