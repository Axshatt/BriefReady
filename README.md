<div align="center">
  <img src="briefready-frontend/public/favicon-large.png" alt="BriefReady icon" width="76" />
  <h1>BriefReady</h1>
  <p><strong>Every brief. Compiled before code.</strong></p>
  <p>Find gaps, map dependencies, and validate fixes before development begins.</p>
  <p><a href="#quick-start">Quick start</a> · <a href="#the-workflow">The workflow</a> · <a href="#documentation">Documentation</a></p>
</div>

![BriefReady landing page](docs/images/briefready-landing.png)

> The landing page screenshot includes an illustrative workspace preview. Analysis in the app comes from the FastAPI service.

## What BriefReady does

| Mode | Purpose |
| --- | --- |
| **Compile** | Turn a plain-language brief into requirements, source-linked errors and warnings, and a readiness score. |
| **Graph** | Explore explicit and inferred dependencies, cycles, blockers, and downstream impact. |
| **Resolve** | Review questions, record decisions, preview source edits, and validate fixes before saving. |

Projects have revision history and Markdown export. The Python rules engine works without an AI key; optional hybrid analysis adds LLM review alongside deterministic checks.

## Quick start

You need **Python 3.11+** and **Node.js with npm**. Use two terminals.

### Backend

```bash
cd briefready-backend
python3 -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.txt
cp .env.example .env
BRIEFREADY_AUTH_MODE=dev python -m uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

This starts a local shared demo workspace. For account-based access, follow the [authentication setup](briefready-backend/docs/authentication.md) and use the default required mode.

### Frontend

```bash
cd briefready-frontend
npm ci
npm run dev
```

Open **[http://127.0.0.1:5173](http://127.0.0.1:5173)**. The local frontend uses the deployed backend for login, signup, and project data by default. Sign in or create an account to continue.

### Try it

Create a project or draft, enter a short brief, and run **Compile**. Use **Graph** to inspect dependencies and **Resolve** to work through findings. Export the brief or revisit a previous revision when you are done.

## The workflow

```text
Plain-language brief
        │
        ▼
     Compile ──► Requirements + source-linked diagnostics
        │
        ├──────► Graph: dependencies, cycles, impact
        │
        └──────► Resolve: decisions, preview, validated edits
                            │
                            ▼
                    Saved revision + Markdown export
```

The rules engine checks for vague criteria, missing decisions, duplicate statements, direct conflicts, and dependency cycles. The readiness score helps triage findings; it does not prove that a specification is complete. Recording an answer is distinct from fixing source text. Validated source edits are rechecked before they are saved.

## How it is built

| Layer | Stack |
| --- | --- |
| Frontend | React, TypeScript, Vite, Zustand, React Flow |
| API and analysis | FastAPI, Python rules engine, optional hybrid LLM analysis |
| Project storage | SQLite with revision history |
| Account storage | Supabase PostgreSQL for authenticated deployments |

The frontend fetches diagnostics, graphs, impact reports, and fix validation from the API. In local development, Vite proxies `/api` and `/health` to FastAPI at `127.0.0.1:8000`.

## Repository map

```text
briefready-frontend/   React application and workspace
briefready-backend/    FastAPI service, analysis engines, migrations, tests
docs/images/           README screenshot
```

## Verify the project

```bash
# From briefready-frontend
npm run build

# From briefready-backend
python -m unittest discover -s tests -v
```

The frontend command type-checks and builds the production bundle. The backend tests do not require a live AI provider.

## Documentation

- [Frontend setup](briefready-frontend/README.md)
- [Backend setup and API reference](briefready-backend/README.md)
- [Authentication and Supabase setup](briefready-backend/docs/authentication.md)
- [Compiler diagnostics and fix previews](briefready-backend/docs/compile-mode.md)
- [Graph and Resolve workflows](briefready-backend/docs/graph-resolve.md)

## Deployment notes

Authentication is required by default. Keep JWT secrets, database credentials, and LLM keys in the backend environment. Never commit a populated `.env` file or put secrets in frontend variables. For separate frontend and API deployments, set `VITE_API_URL` and the backend CORS origins. Optional hybrid mode sends submitted brief text to the configured model provider; the default rules mode makes no LLM request.
