-- TEST SUPPORT ONLY. Not part of the product and never deployed.
--
-- A real Supabase project already has the `auth` schema, the roles below and
-- default privileges for them. This file recreates just enough of that on a
-- throwaway PostgreSQL so the real migration can be applied and tested.

create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;

create schema auth;
create table auth.users (
  id uuid primary key default gen_random_uuid(),
  email text,
  raw_user_meta_data jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

-- Same contract as Supabase: the verified user id comes from the request's JWT claims.
create function auth.uid() returns uuid
language sql stable
as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;

grant usage on schema auth to anon, authenticated, service_role;
grant execute on function auth.uid() to anon, authenticated, service_role;

-- Supabase hands the three API roles full access to every new object in `public`.
-- Reproduced so the migration is tested against the realistic starting point.
alter default privileges for role postgres in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges for role postgres in schema public grant all on sequences to anon, authenticated, service_role;
alter default privileges for role postgres in schema public grant all on functions to anon, authenticated, service_role;

-- A tiny test harness (results are read by scripts/test-db.cjs).
create schema tap;
create table tap.results (n serial primary key, ok boolean not null, name text not null, detail text);
grant usage on schema tap to public;
grant insert on tap.results to public;
grant usage on sequence tap.results_n_seq to public;

create function tap.ok(cond boolean, name text) returns void
language plpgsql as $$
begin
  insert into tap.results (ok, name, detail) values (coalesce(cond, false), name, case when cond is null then 'condition was NULL' end);
end $$;

create function tap.eq(got anycompatible, want anycompatible, name text) returns void
language plpgsql as $$
begin
  insert into tap.results (ok, name, detail)
  values (got is not distinct from want, name, case when got is distinct from want then format('got %s, wanted %s', got, want) end);
end $$;

-- Runs a statement as the current role and expects it to fail with a SQLSTATE.
create function tap.raises(stmt text, state text, name text) returns void
language plpgsql as $$
declare
  got text;
  msg text;
begin
  begin
    execute stmt;
    insert into tap.results (ok, name, detail) values (false, name, 'expected SQLSTATE ' || state || ' but it succeeded');
    return;
  exception when others then
    get stacked diagnostics got = returned_sqlstate, msg = message_text;
  end;
  insert into tap.results (ok, name, detail)
  values (got = state, name, case when got <> state then format('expected %s, got %s: %s', state, got, msg) end);
end $$;

-- Runs a statement and expects it to succeed.
create function tap.lives(stmt text, name text) returns void
language plpgsql as $$
declare
  got text;
  msg text;
begin
  begin
    execute stmt;
  exception when others then
    get stacked diagnostics got = returned_sqlstate, msg = message_text;
    insert into tap.results (ok, name, detail) values (false, name, format('failed with %s: %s', got, msg));
    return;
  end;
  insert into tap.results (ok, name) values (true, name);
end $$;

-- Acts as an API role, with a verified user id in the request claims (or none).
create function tap.act_as(api_role text, uid uuid default null) returns void
language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', coalesce(uid::text, ''), false);
  perform set_config('role', api_role, false);
end $$;
