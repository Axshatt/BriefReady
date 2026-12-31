# BriefReady frontend

A graphite-colored requirements workspace built with React, Vite, TypeScript, Zustand, Lucide, and React Flow. The landing page, Login, Signup, Compile, Graph, and Resolve layouts are adapted from the supplied Google Stitch export. Each workspace mode is connected to the real FastAPI service.

## Local development

1. Start FastAPI using the instructions in the root README.
2. Run `npm ci` and `npm run dev`.
3. Open http://127.0.0.1:5173.
4. Sign in with a configured Supabase account, or choose the local demo only when the backend is explicitly running in dev mode.
5. New project → load sample or enter a brief → Compile brief → Graph / Resolve → Export.

The source editor uses a lightweight, offline-friendly line-numbered textarea rather than a CDN-hosted editor. Diagnostics and evidence spans, graph edges, impact reports, and validated fixes come from existing API endpoints, with no mock analysis. Uncompiled source edits disable export and prevent switching to Graph / Resolve for that revision.

## Verification

`npm run build` runs the TypeScript compiler and Vite production build.

## Authentication

Access and refresh tokens live in memory. Refreshing the page requires a new sign-in. Credentials and private API keys must never be included in client-side environment variables. Development mode is a shared local namespace and is not a production authentication strategy.

## Design generation

The supplied Stitch ZIP contains six designs and a shared design system. The React implementation retains the graphite palette, pill-shaped inputs, centered auth card, mode-specific split panes, and Instrument Sans / Commissioner / Source Code Pro typography. Fonts are bundled locally via Fontsource rather than loaded from a CDN. Email/password forms use the existing custom authentication API. GitHub/Google OAuth and password reset are omitted because the backend does not currently implement them. The landing page labels the illustrative compiler preview as sample data and omits unsupported pricing and adoption claims. Compile, Graph, and Resolve use the real compiler, dependency graph, and server-side correction verification rather than the exported sample scripts.
