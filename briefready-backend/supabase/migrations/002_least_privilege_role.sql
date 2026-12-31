-- Optional production hardening: run as the database migration owner.
-- Creates a separate role with NOLOGIN until you provision login credentials
-- outside source control. Grant this role to a dedicated connection user.
begin;
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'briefready_backend') then
    create role briefready_backend nologin;
  end if;
end $$;
grant usage on schema briefready_private to briefready_backend;
grant select, insert, update on briefready_private.users, briefready_private.sessions to briefready_backend;
drop policy if exists briefready_backend_users on briefready_private.users;
create policy briefready_backend_users on briefready_private.users
  for all to briefready_backend using (true) with check (true);
drop policy if exists briefready_backend_sessions on briefready_private.sessions;
create policy briefready_backend_sessions on briefready_private.sessions
  for all to briefready_backend using (true) with check (true);
commit;
