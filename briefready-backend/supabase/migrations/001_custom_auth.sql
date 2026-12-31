-- BriefReady custom authentication. Run once in Supabase SQL Editor.
-- Keep this schema private; never add it to exposed Data API schemas.
begin;
create schema if not exists briefready_private;
revoke all on schema briefready_private from public, anon, authenticated, service_role;

create table if not exists briefready_private.users (
    id uuid primary key,
    email text not null constraint briefready_users_email_unique unique,
    display_name text not null,
    password_hash text not null,
    is_active boolean not null default true,
    created_at timestamptz not null default now(),
    constraint briefready_users_email_normalized check (email = lower(email) and length(email) <= 254),
    constraint briefready_users_name_length check (length(display_name) between 1 and 100),
    constraint briefready_users_bcrypt_hash check (length(password_hash) = 60 and left(password_hash, 4) in ('$2b$', '$2a$'))
);

create table if not exists briefready_private.sessions (
    id uuid primary key,
    user_id uuid not null references briefready_private.users(id) on delete cascade,
    refresh_hash text not null unique,
    expires_at timestamptz not null,
    created_at timestamptz not null default now(),
    last_rotated_at timestamptz not null default now(),
    revoked_at timestamptz,
    constraint briefready_sessions_hash_format check (refresh_hash ~ '^[0-9a-f]{64}$'),
    constraint briefready_sessions_expiry check (expires_at > created_at)
);
create index if not exists briefready_sessions_user_idx on briefready_private.sessions(user_id);
create index if not exists briefready_sessions_expiry_idx on briefready_private.sessions(expires_at);

alter table briefready_private.users enable row level security;
alter table briefready_private.sessions enable row level security;
revoke all on all tables in schema briefready_private from public, anon, authenticated, service_role;
-- Custom API requests use a backend-only PostgreSQL connection. Do not expose
-- the database connection URL or credential to browser clients.
commit;
