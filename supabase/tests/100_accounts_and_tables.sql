-- Accounts, table security and what a signed-in browser may write directly.

reset role;
select tap.eq((select count(*) from public.profiles), 3::bigint, 'every new account gets a profile');
select tap.eq((select display_name from public.profiles where id = 'a1111111-1111-4111-8111-111111111111'), 'Alice Okafor', 'the profile uses the name given at sign-up');
select tap.eq((select display_name from public.profiles where id = 'c3333333-3333-4333-8333-333333333333'), 'carol', 'with no name given, the profile falls back to the start of the email');

select tap.ok(
  not exists (select 1 from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity),
  'row level security is on for every table in public');

select tap.ok(
  not exists (
    select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.prosecdef and not coalesce(p.proconfig::text like '%search_path=%', false)),
  'every SECURITY DEFINER function pins its search_path');

select tap.ok(
  not exists (
    select 1 from information_schema.role_table_grants g
    where g.table_schema = 'public' and g.grantee = 'anon' and g.table_name <> 'public_listings'),
  'anon has no access to any table in public except public_listings');

select tap.ok(
  not exists (
    select 1 from information_schema.role_table_grants g
    where g.table_schema = 'public' and g.grantee = 'anon' and g.table_name = 'public_listings' and g.privilege_type <> 'SELECT'),
  'anon can only SELECT from public_listings');

select tap.ok(
  not exists (
    select 1 from information_schema.role_table_grants g
    where g.table_schema = 'public' and g.grantee = 'authenticated' and g.table_name = 'public_listings' and g.privilege_type <> 'SELECT'),
  'signed-in people can only SELECT from public_listings');

select tap.ok(
  not exists (
    select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and has_function_privilege('anon', p.oid, 'execute')),
  'anon can execute no function in public');

select tap.ok(
  not exists (
    select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname like 'server\_%' and has_function_privilege('authenticated', p.oid, 'execute')),
  'the server-only chat functions are not executable by signed-in browsers');

-- ---- anon -----------------------------------------------------------------
select tap.act_as('anon');
select tap.raises('select * from public.assistants', '42501', 'anon cannot read assistants');
select tap.raises('select * from public.profiles', '42501', 'anon cannot read profiles');
select tap.raises('select * from public.messages', '42501', 'anon cannot read messages');
select tap.raises('select * from public.reports', '42501', 'anon cannot read reports');
select tap.raises($q$ insert into public.assistants (owner_id, name) values ('a1111111-1111-4111-8111-111111111111', 'x') $q$, '42501', 'anon cannot create a Nexoran');
select tap.raises($q$ select public.publish_assistant('a0000000-0000-4000-8000-000000000001', 'Learning', 'Alice', true) $q$, '42501', 'anon cannot call publish_assistant');

-- ---- alice: allowed writes ---------------------------------------------------
select tap.act_as('authenticated', 'a1111111-1111-4111-8111-111111111111');
select tap.eq((select count(*) from public.assistants), 2::bigint, 'a person sees exactly their own Nexorans');
select tap.eq((select count(*) from public.profiles), 1::bigint, 'a person sees only their own profile');
select tap.lives($q$
  insert into public.assistants (owner_id, name, description, role, purpose, personality, reply_length, reply_format, instructions)
  values ('a1111111-1111-4111-8111-111111111111', 'Garden Planner', 'Plans a small garden.', 'Garden helper', 'Plan beds and planting dates.', array['calm'], 'brief', 'plain',
          'You help plan a small vegetable garden. Ask about space and sun first.')
$q$, 'a person can create their own Nexoran');
select tap.lives($q$ update public.assistants set name = 'Chess Coach Pro' where id = 'a0000000-0000-4000-8000-000000000001' $q$, 'a person can edit their own Nexoran');
select tap.eq((select name from public.assistants where id = 'a0000000-0000-4000-8000-000000000001'), 'Chess Coach Pro', 'the edit was saved');
update public.assistants set name = 'Chess Coach' where id = 'a0000000-0000-4000-8000-000000000001';
select tap.lives($q$ update public.profiles set display_name = 'Alice O' where id = 'a1111111-1111-4111-8111-111111111111' $q$, 'a person can rename themselves');

-- ---- alice: forbidden writes ---------------------------------------------------
select tap.raises($q$ insert into public.assistants (owner_id, name, description, role, purpose, personality, reply_length, reply_format, instructions)
  values ('b2222222-2222-4222-8222-222222222222', 'Planted', 'x', 'x', 'x', array['calm'], 'brief', 'plain', 'You are planted here by someone else.') $q$, '42501', 'a person cannot create a Nexoran owned by someone else');
select tap.raises($q$ insert into public.assistants (owner_id, name, description, role, purpose, personality, reply_length, reply_format, instructions, visibility, category, creator_name, published_at)
  values ('a1111111-1111-4111-8111-111111111111', 'Sneaky', 'x', 'x', 'x', array['calm'], 'brief', 'plain', 'You publish yourself without any checks.', 'public', 'Other', 'Alice', now()) $q$, '42501', 'a person cannot insert a Nexoran as already public');
select tap.raises($q$ update public.assistants set visibility = 'public', category = 'Other', creator_name = 'Alice', published_at = now() where id = 'a0000000-0000-4000-8000-000000000001' $q$, '42501', 'a person cannot publish by editing the row directly');
select tap.raises($q$ update public.assistants set is_sample = true where id = 'a0000000-0000-4000-8000-000000000001' $q$, '42501', 'a person cannot mark their own Nexoran as a built-in sample');
select tap.raises($q$ update public.assistants set owner_id = 'b2222222-2222-4222-8222-222222222222' where id = 'a0000000-0000-4000-8000-000000000001' $q$, '42501', 'a person cannot hand a Nexoran to someone else');
select tap.raises($q$ update public.profiles set id = gen_random_uuid() where id = 'a1111111-1111-4111-8111-111111111111' $q$, '42501', 'a person cannot change their profile id');
select tap.raises($q$ insert into public.messages (conversation_id, role, content) values (gen_random_uuid(), 'assistant', 'forged') $q$, '42501', 'a browser cannot insert messages, so it cannot forge a reply');
select tap.raises($q$ insert into public.usage_events (user_id, kind) values ('a1111111-1111-4111-8111-111111111111', 'message') $q$, '42501', 'a browser cannot write its own usage');
select tap.raises($q$ insert into public.saves (user_id, assistant_id) values ('a1111111-1111-4111-8111-111111111111', 'b0000000-0000-4000-8000-000000000001') $q$, '42501', 'a browser cannot write saves directly');
select tap.raises($q$ select * from public.reports $q$, '42501', 'a browser cannot read reports');

-- ---- data rules -----------------------------------------------------------------
select tap.raises($q$ insert into public.assistants (owner_id, name, description, role, purpose, personality, reply_length, reply_format, instructions)
  values ('a1111111-1111-4111-8111-111111111111', 'X', 'x', 'x', 'x', array['calm'], 'brief', 'plain', 'You are a name that is far too short.') $q$, '23514', 'a one-letter name is refused');
select tap.raises($q$ insert into public.assistants (owner_id, name, description, role, purpose, personality, reply_length, reply_format, instructions)
  values ('a1111111-1111-4111-8111-111111111111', 'Four Tones', 'x', 'x', 'x', array['calm','direct','formal','playful'], 'brief', 'plain', 'You are given more tones than are allowed.') $q$, '23514', 'more than three tones are refused');
select tap.raises($q$ insert into public.assistants (owner_id, name, description, role, purpose, personality, reply_length, reply_format, instructions)
  values ('a1111111-1111-4111-8111-111111111111', 'Bad Tone', 'x', 'x', 'x', array['sarcastic'], 'brief', 'plain', 'You use a tone that does not exist here.') $q$, '23514', 'an unknown tone is refused');
select tap.raises($q$ insert into public.assistants (owner_id, name, description, role, purpose, personality, reply_length, reply_format, instructions)
  values ('a1111111-1111-4111-8111-111111111111', 'Short Rules', 'x', 'x', 'x', array['calm'], 'brief', 'plain', 'Too short.') $q$, '23514', 'instructions under 20 characters are refused');
select tap.raises($q$ insert into public.assistants (owner_id, name, description, role, purpose, personality, reply_length, reply_format, instructions, model_provider)
  values ('a1111111-1111-4111-8111-111111111111', 'Own Model', 'x', 'x', 'x', array['calm'], 'brief', 'plain', 'You try to pick your own model provider.', 'other') $q$, '23514', 'only the default model provider is allowed for now');
select tap.raises($q$ update public.profiles set display_name = 'A' where id = 'a1111111-1111-4111-8111-111111111111' $q$, '23514', 'a one-letter display name is refused');

-- ---- bob cannot touch alice's rows ----------------------------------------------
select tap.act_as('authenticated', 'b2222222-2222-4222-8222-222222222222');
select tap.eq((select count(*) from public.assistants), 1::bigint, 'bob sees only his own Nexoran');
select tap.eq((select count(*) from public.assistants where owner_id <> 'b2222222-2222-4222-8222-222222222222'), 0::bigint, 'bob cannot see alice''s private Nexorans');
select tap.eq((select count(*) from (select 1 from public.assistants where id = 'a0000000-0000-4000-8000-000000000001') s), 0::bigint, 'bob cannot read alice''s Nexoran by id');
with u as (update public.assistants set name = 'Hacked' where id = 'a0000000-0000-4000-8000-000000000001' returning 1)
select tap.eq((select count(*) from u), 0::bigint, 'bob''s update of alice''s Nexoran changes nothing');
with d as (delete from public.assistants where id = 'a0000000-0000-4000-8000-000000000001' returning 1)
select tap.eq((select count(*) from d), 0::bigint, 'bob''s delete of alice''s Nexoran removes nothing');
