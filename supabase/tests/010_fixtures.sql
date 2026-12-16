-- Three people and a few Nexorans, created the way a signed-up account would be.
-- alice  a1111111-1111-4111-8111-111111111111   creates and publishes
-- bob    b2222222-2222-4222-8222-222222222222   saves and chats
-- carol  c3333333-3333-4333-8333-333333333333   a bystander with no saves

insert into auth.users (id, email, raw_user_meta_data) values
  ('a1111111-1111-4111-8111-111111111111', 'alice@example.com', '{"display_name": "Alice Okafor"}'),
  ('b2222222-2222-4222-8222-222222222222', 'bob@example.com', '{"display_name": "Bob Lindqvist"}'),
  ('c3333333-3333-4333-8333-333333333333', 'carol@example.com', '{}');

-- A valid Nexoran row, for fixtures that bypass the client path.
create function tap.mk_assistant(p_id uuid, p_owner uuid, p_name text) returns void
language sql as $$
  insert into public.assistants (id, owner_id, name, description, role, purpose, personality, reply_length, reply_format, instructions, expertise)
  values (p_id, p_owner, p_name, 'A patient helper for beginners.', 'Patient tutor', 'Help people learn step by step.', array['friendly'], 'balanced', 'plain',
          'You are ' || p_name || '. Explain clearly and check understanding. SECRET-INSTRUCTIONS-MARKER', array['basics']);
$$;

select tap.mk_assistant('a0000000-0000-4000-8000-000000000001', 'a1111111-1111-4111-8111-111111111111', 'Chess Coach');
select tap.mk_assistant('a0000000-0000-4000-8000-000000000002', 'a1111111-1111-4111-8111-111111111111', 'Study Buddy');
select tap.mk_assistant('b0000000-0000-4000-8000-000000000001', 'b2222222-2222-4222-8222-222222222222', 'Bob Notes');

-- Things the secret marker must never leak into.
update public.assistants
   set knowledge = 'PRIVATE-KNOWLEDGE', dos = 'PRIVATE-DOS', donts = 'PRIVATE-DONTS', style_notes = 'PRIVATE-STYLE', audience = 'Beginners'
 where id = 'a0000000-0000-4000-8000-000000000002';
