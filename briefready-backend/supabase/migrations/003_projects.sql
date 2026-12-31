-- BriefReady project & revision storage in Supabase PostgreSQL.
-- Run once in Supabase SQL Editor after 001_custom_auth.sql.
-- Keep this schema private; never add it to exposed Data API schemas.
begin;

create schema if not exists briefready_private;
revoke all on schema briefready_private from public, anon, authenticated, service_role;

create table if not exists briefready_private.projects (
    id text primary key,
    title text not null,
    revision integer not null,
    updated_at timestamptz not null,
    document text not null,
    owner_id text not null
);

create table if not exists briefready_private.revisions (
    project_id text not null references briefready_private.projects(id) on delete cascade,
    revision integer not null,
    reason text not null,
    created_at timestamptz not null,
    document text not null,
    primary key (project_id, revision)
);

create index if not exists projects_owner_updated_idx
    on briefready_private.projects (owner_id, updated_at desc);

alter table briefready_private.projects enable row level security;
alter table briefready_private.revisions enable row level security;
revoke all on briefready_private.projects, briefready_private.revisions
    from public, anon, authenticated, service_role;

-- If the optional briefready_backend role from 002_least_privilege_role.sql exists,
-- grant it access to projects and revisions.
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'briefready_backend') then
    grant select, insert, update, delete
      on briefready_private.projects, briefready_private.revisions
      to briefready_backend;

    drop policy if exists briefready_backend_projects on briefready_private.projects;
    create policy briefready_backend_projects on briefready_private.projects
      for all to briefready_backend using (true) with check (true);

    drop policy if exists briefready_backend_revisions on briefready_private.revisions;
    create policy briefready_backend_revisions on briefready_private.revisions
      for all to briefready_backend using (true) with check (true);
  end if;
end $$;

commit;
