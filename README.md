# BriefReady

A rule-first requirements analysis workspace. BriefReady compiles informal project briefs into source-linked diagnostics, maps explicit and inferred dependencies, and validates user-approved corrections before saving a new revision.

## Current status

- **Backend (v0.4):** FastAPI/Python, deterministic compiler, graph and resolution engines, SQLite revision history, and custom Supabase PostgreSQL authentication with bcrypt and JWT access tokens.
- **Frontend:** React/TypeScript/Vite foundation, typed API client and shared workspace state. Screens are still under development; the current frontend is not a complete runnable UI.
- Optional LLM analysis is disabled by default.

## Repository structure

```text
briefready-backend/    FastAPI service, SQL migrations, tests and documentation
briefready-frontend/   Frontend foundation and package configuration
```

## Run the backend locally

```bash
cd briefready-backend
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env
# Configure your private environment using the authentication guide.
python -m uvicorn app.main:app --reload
```

Open `http://127.0.0.1:8000/docs` for the API documentation. For strictly local, unauthenticated development only, opt in to `BRIEFREADY_AUTH_MODE=dev`.

See [backend setup](briefready-backend/README.md), [authentication setup](briefready-backend/docs/authentication.md), [Compile Mode](briefready-backend/docs/compile-mode.md), and [Graph and Resolve](briefready-backend/docs/graph-resolve.md).

Run the backend tests from `briefready-backend` with `python -m unittest discover -s tests -v`.

## Security

Do not commit `.env`, private API keys, signing secrets, database URLs, certificates, or local databases. The included `.env.example` files contain configuration placeholders only. Live Supabase credentials and a database migration are required before using authenticated mode.
