# BriefReady Authentication (v0.4)

## Architecture

This is custom authentication, not Supabase Auth. FastAPI issues JWTs and verifies bcrypt password hashes itself. Supabase provides the PostgreSQL account/session database. Existing BriefReady project snapshots stay in owner-scoped SQLite for now; their storage migration is separate.

```text
Signup → validate email/password → bcrypt (new random salt) → private Supabase users table
             ↓
        create session + SHA-256 refresh-token hash → signed access JWT + opaque refresh token

Login → normalize email → find user → bcrypt.checkpw → create a fresh session

Protected request → verify HS256 signature / issuer / audience / expiry / claims
                  → check Supabase session + active user → use authenticated owner ID
```

The server stores no plaintext passwords or refresh tokens. Passwords use bcrypt cost 12 by default. Passwords must have at least 12 characters and at most 72 UTF-8 bytes, and are not silently trimmed or truncated. Refresh tokens are generated with `secrets.token_urlsafe(48)`, and the database stores their SHA-256 hashes, not the original tokens. Access tokens are signed (not encrypted); no password or password hash is put in a JWT. Access expires in 15 minutes by default, and refresh sessions have an absolute 14-day expiry by default. Refresh rotates the token in an atomic database update and rejects an already rotated token. Logout revokes the session so its access and refresh tokens stop working for protected requests.

## Supabase setup

1. Create or select your Supabase project.
2. Open its **SQL Editor** and run the complete contents of `supabase/migrations/001_custom_auth.sql`.
   - Creates `briefready_private.users` and `briefready_private.sessions`.
   - Enables row-level security and revokes browser-facing roles' access.
   - This private schema is not intended for the public Data API. Do not add it to exposed schemas.
3. Use the dashboard **Connect** panel to obtain a backend PostgreSQL connection URI. Supabase's session pooler is an option for IPv4-only environments. Download the project's server root certificate from Database Settings. See https://supabase.com/docs/guides/database/connecting-to-postgres and https://supabase.com/docs/guides/database/psql.
4. The connection URI and root certificate path belong in the API server environment, never frontend code or public repositories. Create a `.env` file from `.env.example` and set:

```dotenv
BRIEFREADY_AUTH_MODE=required
BRIEFREADY_SUPABASE_DB_URL=postgresql://USER:PASSWORD@HOST:5432/postgres
BRIEFREADY_SUPABASE_SSL_ROOT_CERT=/absolute/path/to/prod-supabase.cer
BRIEFREADY_JWT_SECRET=GENERATE_A_PRIVATE_RANDOM_SECRET
BRIEFREADY_ACCESS_TOKEN_MINUTES=15
BRIEFREADY_REFRESH_TOKEN_DAYS=14
BRIEFREADY_BCRYPT_ROUNDS=12
```

Generate a private secret in your own terminal:

```bash
python -c 'import secrets; print(secrets.token_urlsafe(48))'
```

Use the generated value rather than the placeholder, and keep it private. The application requires a JWT secret of at least 32 UTF-8 bytes. The database client forces TLS certificate and hostname verification. Ensure URI passwords with reserved characters are properly percent-encoded. For production, prefer a dedicated least-privilege db login with membership in the `briefready_backend` role provisioned by optional `002_least_privilege_role.sql`; do not use a broadly privileged migration administrator as the long-term runtime user. The optional script intentionally does not create a login password or embed credentials. Python connects directly to Postgres, not through the anonymous/service-role API keys.

## Run

```bash
python -m pip install -r requirements.txt
python -m uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

The default is authenticated mode. Missing database configuration or JWT secrets fail closed with HTTP 503 on protected endpoints. `/health` reports configuration status but does not claim a live PostgreSQL health check. `BRIEFREADY_AUTH_MODE=dev` is strictly an explicit local legacy-demo mode, giving anonymous requests their own `legacy-dev` namespace. Never use it on a public server. Existing projects from earlier versions remain in the legacy namespace; they are not automatically assigned to a newly registered user.

## API reference

| Method | Path | Authentication | Purpose |
|---|---|---|---|
| POST | `/api/v1/auth/signup` | None | Create an account and session |
| POST | `/api/v1/auth/login` | None | Verify password and create a session |
| POST | `/api/v1/auth/refresh` | Refresh token | Rotate refresh token and issue new access JWT |
| GET | `/api/v1/auth/me` | Access JWT | Get current safe user profile |
| POST | `/api/v1/auth/logout` | Access JWT | Revoke the active session |

### Signup

```http
POST /api/v1/auth/signup
Content-Type: application/json
```

```json
{
  "display_name": "Akshat Singh",
  "email": "your-email@example.com",
  "password": "<your-own-strong-password>"
}
```

Returns `201` with `user`, `access_token`, `refresh_token`, `token_type: "bearer"`, and `expires_in`. Normalized email uniqueness is enforced in PostgreSQL, not just an application lookup. A duplicate returns 409. Public profile responses omit password hashes and session/refresh hashes. Signup immediately creates a session; emails are normalized but **not verified** in this prototype.

### Login

```json
{
  "email": "your-email@example.com",
  "password": "<your-password>"
}
```

The response shape is the same as signup. Invalid email/password combinations return a generic `401`. A bounded, in-process rate limiter restricts repeated login and signup requests. The limiter is not distributed across servers or processes.

### Use protected endpoints

In Swagger at `http://127.0.0.1:8000/docs`, click **Authorize** and paste the returned access token. In the frontend, send:

```http
Authorization: Bearer <access_token>
```

The existing Compile, Graph, Resolve, revisions, and brief APIs are protected. The server derives the owner from the validated JWT session, never from a client-provided user ID. An account cannot list or retrieve another account's project, revisions, or graph, or modify its brief; cross-owner project accesses return 404. SQLite ownership is checked on all project reads, writes, and history reads.

### Refresh and logout

`POST /api/v1/auth/refresh` accepts:

```json
{"refresh_token": "<current-refresh-token>"}
```

Replace **both** tokens with the returned values. The previous refresh token cannot be used again. A token used after absolute session expiry is rejected. `POST /api/v1/auth/logout` requires an access JWT and returns `204`. The current session becomes invalid immediately, including other access JWTs issued for that session. Other independently logged-in sessions remain signed in.

The API currently returns tokens in JSON for integration and local prototyping. For a production web frontend, use appropriate secure token handling, such as short-lived access tokens in memory and a secure HttpOnly refresh-cookie flow with CSRF protection. Do not put secrets in public URLs or log them. Secure-cookie support is not implemented yet.

## Verification and remaining work

Tests exercise the real bcrypt and PyJWT code using a test-only in-memory auth repository. They cover email normalization, salt/hash verification, duplicate signups, login, rate limiting, invalid/expired/tampered tokens, refresh rotation, logout, fail-closed configuration, and cross-account project isolation. The production Supabase database adapter and SQL migrations still need to be run against your actual Supabase project; no live credentials were provided. The optional least-privilege database role must be configured for production. Email verification, password reset, MFA, a distributed rate limiter, session cleanup scheduling, and secure browser refresh cookies are not implemented. Do not treat this as a fully production-hardened identity provider. Supabase Auth can be a better fit if you later want managed identity features.
