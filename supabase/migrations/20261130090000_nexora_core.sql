-- Nexora core schema.
--
-- Mirrors the browser demo backend (src/lib/demo/backend.ts) and the domain
-- model (src/lib/types.ts, src/lib/validation.ts). Read docs/DATABASE.md first.
--
-- Security model, in one paragraph:
--   * Row level security (RLS) is on for every table. A signed-in person can only
--     ever see their own rows. Nothing is readable by `anon`.
--   * The community sees Nexorans only through the `public_listings` view, which
--     lists a fixed set of safe columns. Instructions, rules, notes, knowledge
--     and the owner's id are not columns of that view.
--   * Anything that changes what is public (publish, unpublish), saves, reports
--     and everything that writes a chat message goes through SECURITY DEFINER
--     functions with explicit checks. Clients cannot write those columns or
--     tables directly (column level grants).
--   * Chat messages are written only by the server (service_role). A browser
--     cannot insert a message, so it cannot forge a reply from a Nexoran.
--
-- Custom error codes (SQLSTATE), mapped to the Backend error codes in
-- src/lib/backend.ts by server/:
--   NX001 limit          NX002 rate_limited    NX003 unavailable
--   NX004 not_found      NX005 invalid         NX006 forbidden
--   NX007 unauthenticated

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------

-- Trims ALL leading and trailing whitespace (btrim alone trims only spaces, so a
-- name or message made of line breaks would slip through). Same idea as the
-- browser's String.trim().
create function public.nx_trim(t text)
returns text
language sql
immutable
set search_path = ''
as $$
  select regexp_replace(coalesce(t, ''), '^\s+|\s+$', '', 'g');
$$;

create function public.nx_text_array_ok(items text[], max_items integer, max_len integer)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select items is not null
     and cardinality(items) <= max_items
     and not exists (
       select 1 from unnest(items) as x
       where x is null or char_length(public.nx_trim(x)) not between 1 and max_len
     );
$$;

create function public.nx_touch_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- Profiles
-- ---------------------------------------------------------------------------

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null check (char_length(public.nx_trim(display_name)) between 2 and 40),
  created_at timestamptz not null default now()
);

-- A profile is created with the account, from the name given at sign-up.
create function public.nx_handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  wanted text := public.nx_trim(coalesce(new.raw_user_meta_data ->> 'display_name', ''));
begin
  if char_length(wanted) not between 2 and 40 then
    wanted := left(public.nx_trim(split_part(coalesce(new.email, ''), '@', 1)), 40);
  end if;
  if char_length(wanted) < 2 then
    wanted := 'Nexora member';
  end if;
  insert into public.profiles (id, display_name) values (new.id, wanted);
  return new;
end;
$$;

create trigger nx_on_auth_user_created
  after insert on auth.users
  for each row execute function public.nx_handle_new_user();

-- ---------------------------------------------------------------------------
-- Nexorans
-- ---------------------------------------------------------------------------

create table public.assistants (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles (id) on delete cascade,
  name text not null,
  description text not null,
  role text not null,
  purpose text not null,
  audience text not null default '',
  knowledge text not null default '',
  expertise text[] not null default '{}',
  personality text[] not null,
  reply_length text not null,
  reply_format text not null,
  style_notes text not null default '',
  capabilities text[] not null default '{}',
  dos text not null default '',
  donts text not null default '',
  -- Private. Never part of public_listings.
  instructions text not null,
  model_provider text not null default 'default',
  model_name text,
  visibility text not null default 'private',
  category text,
  creator_name text,
  published_at timestamptz,
  -- Built-in examples. Set by a migration or seed (service role), never by a client.
  is_sample boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint assistants_name_len check (char_length(public.nx_trim(name)) between 2 and 60),
  constraint assistants_description_len check (char_length(public.nx_trim(description)) between 1 and 240),
  constraint assistants_role_len check (char_length(public.nx_trim(role)) between 1 and 120),
  constraint assistants_purpose_len check (char_length(public.nx_trim(purpose)) between 1 and 400),
  constraint assistants_audience_len check (char_length(audience) <= 200),
  constraint assistants_knowledge_len check (char_length(knowledge) <= 600),
  constraint assistants_style_notes_len check (char_length(style_notes) <= 400),
  constraint assistants_dos_len check (char_length(dos) <= 600),
  constraint assistants_donts_len check (char_length(donts) <= 600),
  constraint assistants_instructions_len check (char_length(public.nx_trim(instructions)) between 20 and 4000),
  constraint assistants_expertise_ok check (public.nx_text_array_ok(expertise, 8, 32)),
  constraint assistants_personality_ok check (
    cardinality(personality) between 1 and 3
    and personality <@ array['friendly', 'professional', 'playful', 'direct', 'calm', 'encouraging', 'formal']::text[]
  ),
  constraint assistants_capabilities_ok check (
    capabilities <@ array['explain', 'summarise', 'brainstorm', 'draft', 'review', 'plan', 'coach', 'quiz', 'translate']::text[]
  ),
  constraint assistants_reply_length_ok check (reply_length in ('brief', 'balanced', 'detailed')),
  constraint assistants_reply_format_ok check (reply_format in ('plain', 'structured')),
  constraint assistants_model_provider_ok check (model_provider = 'default'),
  constraint assistants_visibility_ok check (visibility in ('private', 'public')),
  constraint assistants_category_ok check (
    category is null or category in ('Writing', 'Learning', 'Work', 'Coding', 'Creative', 'Planning', 'Lifestyle', 'Other')
  ),
  constraint assistants_creator_name_len check (creator_name is null or char_length(public.nx_trim(creator_name)) between 2 and 40),
  -- A Nexoran is public only with a category, a creator name and a publish time; private ones have no publish time.
  constraint assistants_public_complete check (
    visibility = 'private' or (category is not null and creator_name is not null and published_at is not null)
  ),
  constraint assistants_private_unpublished check (visibility = 'public' or published_at is null)
);

create index assistants_owner_idx on public.assistants (owner_id, created_at desc);
create index assistants_public_idx on public.assistants (category, published_at desc) where visibility = 'public';

create trigger nx_assistants_touch
  before update on public.assistants
  for each row execute function public.nx_touch_updated_at();

-- At most 50 Nexorans each (LIMITS.maxAssistants).
create function public.nx_enforce_assistant_limit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select count(*) from public.assistants where owner_id = new.owner_id) >= 50 then
    raise exception 'You have reached the limit of 50 Nexorans. Delete one to make room.' using errcode = 'NX001';
  end if;
  return new;
end;
$$;

create trigger nx_assistants_limit
  before insert on public.assistants
  for each row execute function public.nx_enforce_assistant_limit();

-- ---------------------------------------------------------------------------
-- Conversations and messages
-- ---------------------------------------------------------------------------

-- assistant_id deliberately has NO foreign key. A person who saved a community
-- Nexoran keeps their conversation history after its creator unpublishes or
-- deletes it (they can read it, not add to it). When an owner deletes their
-- own Nexoran, their own conversations are removed by the trigger below.
create table public.conversations (
  id uuid primary key default gen_random_uuid(),
  assistant_id uuid not null,
  owner_id uuid not null references public.profiles (id) on delete cascade,
  title text not null default 'New conversation' check (char_length(public.nx_trim(title)) between 1 and 80),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index conversations_owner_idx on public.conversations (owner_id, assistant_id, updated_at desc);

create trigger nx_conversations_touch
  before update on public.conversations
  for each row execute function public.nx_touch_updated_at();

create table public.messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  role text not null check (role in ('user', 'assistant')),
  content text not null,
  -- True when a development stand-in (not a model) wrote the reply. Always shown to people.
  demo boolean not null default false,
  created_at timestamptz not null default now(),
  constraint messages_content_len check (char_length(public.nx_trim(content)) >= 1 and char_length(content) <= 20000),
  constraint messages_user_len check (role <> 'user' or char_length(content) <= 4000),
  constraint messages_demo_only_replies check (not demo or role = 'assistant')
);

create index messages_thread_idx on public.messages (conversation_id, created_at);

create function public.nx_remove_owner_conversations()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.conversations where assistant_id = old.id and owner_id = old.owner_id;
  return old;
end;
$$;

create trigger nx_assistants_deleted
  after delete on public.assistants
  for each row execute function public.nx_remove_owner_conversations();

-- ---------------------------------------------------------------------------
-- Saves, reports, usage
-- ---------------------------------------------------------------------------

-- Also no foreign key on assistant_id: a save survives the Nexoran being
-- unpublished or deleted, and then reads as "no longer available".
create table public.saves (
  user_id uuid not null references public.profiles (id) on delete cascade,
  assistant_id uuid not null,
  saved_at timestamptz not null default now(),
  primary key (user_id, assistant_id)
);

create index saves_assistant_idx on public.saves (assistant_id);

create table public.reports (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  assistant_id uuid not null references public.assistants (id) on delete cascade,
  reason text not null check (reason in ('spam', 'harmful', 'impersonation', 'private-info', 'other')),
  details text not null default '' check (char_length(details) <= 500),
  created_at timestamptz not null default now()
);

create table public.usage_events (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  kind text not null check (kind in ('message', 'report')),
  chars integer not null default 0 check (chars >= 0),
  at timestamptz not null default now()
);

create index usage_events_idx on public.usage_events (user_id, kind, at desc);

-- ---------------------------------------------------------------------------
-- Row level security
-- ---------------------------------------------------------------------------

alter table public.profiles enable row level security;
alter table public.assistants enable row level security;
alter table public.conversations enable row level security;
alter table public.messages enable row level security;
alter table public.saves enable row level security;
alter table public.reports enable row level security;
alter table public.usage_events enable row level security;

create policy profiles_select_own on public.profiles for select to authenticated using (id = auth.uid());
create policy profiles_update_own on public.profiles for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

create policy assistants_select_own on public.assistants for select to authenticated using (owner_id = auth.uid());
create policy assistants_insert_own on public.assistants for insert to authenticated with check (owner_id = auth.uid());
create policy assistants_update_own on public.assistants for update to authenticated using (owner_id = auth.uid()) with check (owner_id = auth.uid());
create policy assistants_delete_own on public.assistants for delete to authenticated using (owner_id = auth.uid());

-- Whether the caller may start or continue a chat with a Nexoran: their own,
-- or a public one they saved. A security definer function, because someone who
-- saved a Nexoran cannot read its row.
create function public.can_chat_with(p_assistant_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.assistants a where a.id = p_assistant_id and a.owner_id = auth.uid())
      or exists (
        select 1
        from public.saves s
        join public.assistants a on a.id = s.assistant_id
        where s.user_id = auth.uid() and s.assistant_id = p_assistant_id
          and a.visibility = 'public' and a.category is not null
      );
$$;

create policy conversations_select_own on public.conversations for select to authenticated using (owner_id = auth.uid());
create policy conversations_insert_own on public.conversations for insert to authenticated
  with check (owner_id = auth.uid() and public.can_chat_with(assistant_id));
create policy conversations_update_own on public.conversations for update to authenticated using (owner_id = auth.uid()) with check (owner_id = auth.uid());
create policy conversations_delete_own on public.conversations for delete to authenticated using (owner_id = auth.uid());

-- Read only. There is deliberately no insert, update or delete policy for messages.
create policy messages_select_own on public.messages for select to authenticated
  using (exists (select 1 from public.conversations c where c.id = conversation_id and c.owner_id = auth.uid()));

create policy saves_select_own on public.saves for select to authenticated using (user_id = auth.uid());
create policy usage_select_own on public.usage_events for select to authenticated using (user_id = auth.uid());
-- reports: no policy at all. Only report_listing() writes them, and nobody but staff reads them.

-- ---------------------------------------------------------------------------
-- Privileges. Start from nothing, then grant exactly what the app needs.
-- ---------------------------------------------------------------------------

-- Supabase gives anon, authenticated and service_role every privilege on every
-- new object in `public` by default. Switch that off for the browser roles so a
-- table, view or function added later is closed until it is granted on purpose.
alter default privileges in schema public revoke all on tables from anon, authenticated;
alter default privileges in schema public revoke all on sequences from anon, authenticated;
alter default privileges in schema public revoke all on functions from anon, authenticated;

revoke all on all tables in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;
revoke all on all functions in schema public from public, anon, authenticated;

grant usage on schema public to anon, authenticated, service_role;

-- Check constraints run as the person writing the row, so they need this pure helper.
grant execute on function public.nx_text_array_ok(text[], integer, integer) to authenticated, service_role;
grant execute on function public.nx_trim(text) to authenticated, service_role;

grant select on public.profiles to authenticated;
grant update (display_name) on public.profiles to authenticated;

grant select on public.assistants to authenticated;
-- Clients may write the fields a person edits. They cannot write visibility,
-- category, creator_name, published_at or is_sample: publishing is a function.
grant insert (
  owner_id, name, description, role, purpose, audience, knowledge, expertise, personality,
  reply_length, reply_format, style_notes, capabilities, dos, donts, instructions, model_provider, model_name
) on public.assistants to authenticated;
grant update (
  name, description, role, purpose, audience, knowledge, expertise, personality,
  reply_length, reply_format, style_notes, capabilities, dos, donts, instructions, model_provider, model_name
) on public.assistants to authenticated;
grant delete on public.assistants to authenticated;

grant select, delete on public.conversations to authenticated;
grant insert (assistant_id, owner_id, title) on public.conversations to authenticated;
grant update (title) on public.conversations to authenticated;

grant select on public.messages to authenticated;
grant select on public.saves to authenticated;
grant select on public.usage_events to authenticated;

-- ---------------------------------------------------------------------------
-- The community view: the only way anyone else sees a Nexoran
-- ---------------------------------------------------------------------------

create view public.public_listings with (security_barrier = true) as
select
  a.id,
  a.name,
  a.description,
  a.role,
  a.purpose,
  a.category,
  a.expertise,
  a.personality,
  a.capabilities,
  a.creator_name,
  a.is_sample as sample,
  a.published_at,
  (select count(*) from public.saves s where s.assistant_id = a.id) as save_count
from public.assistants a
where a.visibility = 'public' and a.category is not null;

grant select on public.public_listings to anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Functions the browser may call (signed in only)
-- ---------------------------------------------------------------------------

create function public.nx_require_user()
returns uuid
language plpgsql
stable
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null then
    raise exception 'Please sign in to continue.' using errcode = 'NX007';
  end if;
  return uid;
end;
$$;

create function public.publish_assistant(p_assistant_id uuid, p_category text, p_creator_name text, p_acknowledged boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := public.nx_require_user();
  creator text := public.nx_trim(coalesce(p_creator_name, ''));
begin
  if not exists (select 1 from public.assistants where id = p_assistant_id and owner_id = uid) then
    raise exception 'We couldn’t find that Nexoran. It may have been deleted.' using errcode = 'NX004';
  end if;
  if p_acknowledged is distinct from true then
    raise exception 'Tick the box to confirm you want this to be public.' using errcode = 'NX005';
  end if;
  if p_category is null or p_category not in ('Writing', 'Learning', 'Work', 'Coding', 'Creative', 'Planning', 'Lifestyle', 'Other') then
    raise exception 'Choose a category so people can find it.' using errcode = 'NX005';
  end if;
  if char_length(creator) not between 2 and 40 then
    raise exception 'The creator name must be 2–40 characters.' using errcode = 'NX005';
  end if;
  update public.assistants
     set visibility = 'public',
         category = p_category,
         creator_name = creator,
         published_at = coalesce(published_at, now())
   where id = p_assistant_id and owner_id = uid;
end;
$$;

create function public.unpublish_assistant(p_assistant_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := public.nx_require_user();
begin
  update public.assistants
     set visibility = 'private', published_at = null
   where id = p_assistant_id and owner_id = uid;
  if not found then
    raise exception 'We couldn’t find that Nexoran. It may have been deleted.' using errcode = 'NX004';
  end if;
end;
$$;

create function public.save_listing(p_assistant_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := public.nx_require_user();
  owner uuid;
begin
  select a.owner_id into owner
    from public.assistants a
   where a.id = p_assistant_id and a.visibility = 'public' and a.category is not null;
  if owner is null then
    raise exception 'We couldn’t find that Nexoran. It may no longer be shared.' using errcode = 'NX004';
  end if;
  if owner = uid then
    raise exception 'This is your own Nexoran, so there is nothing to save.' using errcode = 'NX006';
  end if;
  insert into public.saves (user_id, assistant_id) values (uid, p_assistant_id) on conflict do nothing;
end;
$$;

create function public.unsave_listing(p_assistant_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := public.nx_require_user();
begin
  delete from public.saves where user_id = uid and assistant_id = p_assistant_id;
end;
$$;

create function public.report_listing(p_assistant_id uuid, p_reason text, p_details text default '')
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := public.nx_require_user();
  owner uuid;
  details text := public.nx_trim(coalesce(p_details, ''));
begin
  select a.owner_id into owner
    from public.assistants a
   where a.id = p_assistant_id and a.visibility = 'public' and a.category is not null;
  if owner is null then
    raise exception 'We couldn’t find that Nexoran. It may no longer be shared.' using errcode = 'NX004';
  end if;
  if owner = uid then
    raise exception 'You can’t report your own Nexoran.' using errcode = 'NX006';
  end if;
  if p_reason is null or p_reason not in ('spam', 'harmful', 'impersonation', 'private-info', 'other') then
    raise exception 'Choose a reason.' using errcode = 'NX005';
  end if;
  if char_length(details) > 500 then
    raise exception 'Keep the details under 500 characters.' using errcode = 'NX005';
  end if;
  if (select count(*) from public.usage_events e where e.user_id = uid and e.kind = 'report' and e.at > now() - interval '1 hour') >= 5 then
    raise exception 'You’ve sent several reports in the last hour. Please try again later.' using errcode = 'NX002', hint = '3600';
  end if;
  insert into public.reports (user_id, assistant_id, reason, details) values (uid, p_assistant_id, p_reason, details);
  insert into public.usage_events (user_id, kind, chars) values (uid, 'report', 0);
end;
$$;

create function public.my_usage()
returns table (assistants integer, max_assistants integer, messages_24h integer, characters_24h bigint)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  uid uuid := public.nx_require_user();
begin
  return query
    select
      (select count(*)::integer from public.assistants a where a.owner_id = uid),
      50,
      (select count(*)::integer from public.usage_events e where e.user_id = uid and e.kind = 'message' and e.at >= now() - interval '24 hours'),
      (select coalesce(sum(e.chars), 0)::bigint from public.usage_events e where e.user_id = uid and e.kind = 'message' and e.at >= now() - interval '24 hours');
end;
$$;

revoke all on function public.can_chat_with(uuid) from public, anon;
grant execute on function public.can_chat_with(uuid) to authenticated;
grant execute on function public.publish_assistant(uuid, text, text, boolean) to authenticated;
grant execute on function public.unpublish_assistant(uuid) to authenticated;
grant execute on function public.save_listing(uuid) to authenticated;
grant execute on function public.unsave_listing(uuid) to authenticated;
grant execute on function public.report_listing(uuid, text, text) to authenticated;
grant execute on function public.my_usage() to authenticated;
-- nx_require_user() is called by the functions above. It runs with the caller's
-- rights, so the caller needs execute on it.
grant execute on function public.nx_require_user() to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Functions only the server may call (service_role)
--
-- The chat server (server/) verifies the person's session token, then passes
-- the verified user id. These functions do every ownership, availability,
-- validation and rate-limit check, so the rules live in one tested place.
-- ---------------------------------------------------------------------------

-- The conversation, if it belongs to this person. NX004 for anyone else's or a missing one.
create function public.nx_conversation_for(p_user_id uuid, p_conversation_id uuid)
returns public.conversations
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  c public.conversations;
begin
  select * into c from public.conversations where id = p_conversation_id and owner_id = p_user_id;
  if not found then
    raise exception 'We couldn’t find that conversation. It may have been deleted.' using errcode = 'NX004';
  end if;
  return c;
end;
$$;

-- The Nexoran a conversation is with, if the person may still write to it.
-- NX004: no longer reachable at all. NX003: a saved one that is not shared any more.
create function public.nx_writable_assistant(p_user_id uuid, p_assistant_id uuid)
returns public.assistants
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  a public.assistants;
begin
  select * into a from public.assistants where id = p_assistant_id and owner_id = p_user_id;
  if found then
    return a;
  end if;
  if not exists (select 1 from public.saves s where s.user_id = p_user_id and s.assistant_id = p_assistant_id) then
    raise exception 'We couldn’t find that Nexoran. It may have been deleted.' using errcode = 'NX004';
  end if;
  select * into a from public.assistants where id = p_assistant_id and visibility = 'public' and category is not null;
  if not found then
    raise exception 'This Nexoran is no longer shared by its creator, so you can read the conversation but not add to it.' using errcode = 'NX003';
  end if;
  return a;
end;
$$;

-- Stores the person's message. Order of checks: validation, ownership and
-- availability, then the rate limit (20 messages and replies a minute). A
-- refused message is not stored. The first message also titles the conversation.
create function public.server_store_user_message(p_user_id uuid, p_conversation_id uuid, p_content text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  c public.conversations;
  text_in text := public.nx_trim(coalesce(p_content, ''));
  recent timestamptz[];
  first_line text;
  new_id uuid;
begin
  if text_in = '' then
    raise exception 'Write a message first.' using errcode = 'NX005';
  end if;
  if char_length(text_in) > 4000 then
    raise exception 'That message is too long. The limit is 4,000 characters.' using errcode = 'NX005';
  end if;
  c := public.nx_conversation_for(p_user_id, p_conversation_id);
  perform public.nx_writable_assistant(p_user_id, c.assistant_id);

  -- Serialise this person's sends so two at once cannot both slip under the limit.
  perform pg_advisory_xact_lock(hashtextextended(p_user_id::text, 0));
  select array_agg(e.at order by e.at) into recent
    from public.usage_events e
   where e.user_id = p_user_id and e.kind = 'message' and e.at > now() - interval '60 seconds';
  if coalesce(cardinality(recent), 0) >= 20 then
    raise exception 'You’re sending messages quickly. Try again in % seconds.',
      greatest(1, ceil(extract(epoch from (recent[1] + interval '60 seconds' - now()))))::integer
      using errcode = 'NX002', hint = greatest(1, ceil(extract(epoch from (recent[1] + interval '60 seconds' - now()))))::integer::text;
  end if;

  if not exists (select 1 from public.messages m where m.conversation_id = c.id) and c.title = 'New conversation' then
    select public.nx_trim(regexp_replace(l, '\s+', ' ', 'g')) into first_line
      from unnest(regexp_split_to_array(text_in, E'\r?\n')) as l
     where public.nx_trim(l) <> ''
     limit 1;
    update public.conversations
       set title = case when char_length(first_line) > 80 then public.nx_trim(left(first_line, 79)) || '…' else first_line end
     where id = c.id;
  end if;

  insert into public.messages (conversation_id, role, content) values (c.id, 'user', text_in) returning id into new_id;
  update public.conversations set updated_at = now() where id = c.id;
  insert into public.usage_events (user_id, kind, chars) values (p_user_id, 'message', char_length(text_in));
  return new_id;
end;
$$;

-- What the model needs for the reply to the conversation's last message: the
-- Nexoran's configuration (never sent to a browser), the earlier turns, and
-- the message. NX005 if the last message is not the person's.
create function public.server_chat_context(p_user_id uuid, p_conversation_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  c public.conversations;
  a public.assistants;
  last_msg public.messages;
  history jsonb;
begin
  c := public.nx_conversation_for(p_user_id, p_conversation_id);
  a := public.nx_writable_assistant(p_user_id, c.assistant_id);
  select * into last_msg from public.messages m where m.conversation_id = c.id order by m.created_at desc, m.id desc limit 1;
  if last_msg.id is null or last_msg.role <> 'user' then
    raise exception 'There is nothing to reply to.' using errcode = 'NX005';
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('role', m.role, 'content', m.content) order by m.created_at, m.id), '[]'::jsonb)
    into history
    from public.messages m
   where m.conversation_id = c.id and m.id <> last_msg.id;
  return jsonb_build_object(
    'config', jsonb_build_object(
      'name', a.name, 'role', a.role, 'purpose', a.purpose, 'audience', a.audience, 'knowledge', a.knowledge,
      'expertise', to_jsonb(a.expertise), 'personality', to_jsonb(a.personality),
      'replyLength', a.reply_length, 'replyFormat', a.reply_format, 'styleNotes', a.style_notes,
      'capabilities', to_jsonb(a.capabilities), 'dos', a.dos, 'donts', a.donts, 'instructions', a.instructions
    ),
    'history', history,
    'message', last_msg.content
  );
end;
$$;

-- Stores the Nexoran's reply. Only the server can call this, so a reply always
-- comes from the server's provider call. `demo` marks template stand-ins.
create function public.server_record_reply(p_user_id uuid, p_conversation_id uuid, p_content text, p_demo boolean default false)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  c public.conversations;
  last_role text;
  new_id uuid;
begin
  if public.nx_trim(coalesce(p_content, '')) = '' then
    raise exception 'The reply was empty.' using errcode = 'NX005';
  end if;
  c := public.nx_conversation_for(p_user_id, p_conversation_id);
  select m.role into last_role from public.messages m where m.conversation_id = c.id order by m.created_at desc, m.id desc limit 1;
  if last_role is distinct from 'user' then
    raise exception 'There is nothing to reply to.' using errcode = 'NX005';
  end if;
  insert into public.messages (conversation_id, role, content, demo) values (c.id, 'assistant', p_content, coalesce(p_demo, false)) returning id into new_id;
  update public.conversations set updated_at = now() where id = c.id;
  insert into public.usage_events (user_id, kind, chars) values (p_user_id, 'message', char_length(p_content));
  return new_id;
end;
$$;

revoke all on function public.nx_conversation_for(uuid, uuid) from public, anon, authenticated;
revoke all on function public.nx_writable_assistant(uuid, uuid) from public, anon, authenticated;
revoke all on function public.server_store_user_message(uuid, uuid, text) from public, anon, authenticated;
revoke all on function public.server_chat_context(uuid, uuid) from public, anon, authenticated;
revoke all on function public.server_record_reply(uuid, uuid, text, boolean) from public, anon, authenticated;
grant execute on function public.nx_conversation_for(uuid, uuid) to service_role;
grant execute on function public.nx_writable_assistant(uuid, uuid) to service_role;
grant execute on function public.server_store_user_message(uuid, uuid, text) to service_role;
grant execute on function public.server_chat_context(uuid, uuid) to service_role;
grant execute on function public.server_record_reply(uuid, uuid, text, boolean) to service_role;

-- service_role (the server) reads and writes everything it needs through the
-- functions above, and manages accounts. It bypasses RLS in Supabase.
grant select, insert, update, delete on all tables in schema public to service_role;

-- PostgreSQL lets everyone (PUBLIC) execute a new function unless told otherwise,
-- and a schema default cannot take that away. So close it here, last, for every
-- function above. What the browser may call was granted to `authenticated` and
-- what only the server may call to `service_role`, earlier in this file.
revoke all on all functions in schema public from public, anon;
