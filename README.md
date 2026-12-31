# BriefReady

A rule-first requirements analysis workspace. BriefReady compiles informal project briefs into source-linked diagnostics, maps explicit and inferred dependencies, and validates user-approved corrections before saving a new revision.

## Current status

- **Backend (v0.4):** FastAPI/Python, deterministic compiler, graph and resolution engines, SQLite revision history, and custom Supabase PostgreSQL authentication with bcrypt and JWT access tokens.
- **Frontend:** React/TypeScript/Vite workspace with Compile, Graph, Resolve, sign-in/sign-up, project navigation, revision history, and Markdown export. All analysis results are fetched from the FastAPI service. The landing page, auth screens, and all three mode layouts use the supplied Google Stitch design export and shared graphite design system.
- Optional LLM analysis is disabled by default.

## Repository structure

```text
briefready-backend/    FastAPI service, SQL migrations, tests and documentation
briefready-frontend/   React frontend and package configuration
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

## Run the frontend locally

In a second terminal:

```bash
cd briefready-frontend
npm ci
npm run dev
```

Open `http://127.0.0.1:5173`. The Vite development server proxies API requests to `http://127.0.0.1:8000` by default.

For a strictly local demo without Supabase, start the backend with:

```bash
BRIEFREADY_AUTH_MODE=dev python -m uvicorn app.main:app --host 127.0.0.1 --port 8000
```

Select **Continue to local workspace** on the sign-in screen. Use **Load sample**, then **Compile brief**. Graph visualizes actual dependencies, while Resolve supports recording decisions, previewing exact edits, and validating fixes. Authenticated sessions remain in memory; refreshing the page requires signing in again.

Run `npm run build` in the frontend directory to type-check and produce a production bundle. For production, configure `VITE_API_URL` or an equivalent same-origin reverse proxy, set the backend CORS origins appropriately, and keep authenticated mode required.

## Security

Do not commit `.env`, private API keys, signing secrets, database URLs, certificates, or local databases. The included `.env.example` files contain configuration placeholders only. Live Supabase credentials and a database migration are required before using authenticated mode.
