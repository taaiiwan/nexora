-- Conversations, messages, and the server-only chat functions.
-- At this point: alice owns a public Nexoran (a…02) that bob has saved; carol owns 50 and has no saves.

reset role;

-- ---- a browser may start a conversation only where it may chat ----------------------
select tap.act_as('authenticated', 'a1111111-1111-4111-8111-111111111111');
select tap.lives($q$ insert into public.conversations (assistant_id, owner_id) values ('a0000000-0000-4000-8000-000000000001', 'a1111111-1111-4111-8111-111111111111') $q$, 'a person can start a conversation with their own Nexoran');
select tap.lives($q$ insert into public.conversations (assistant_id, owner_id, title) values ('a0000000-0000-4000-8000-000000000002', 'a1111111-1111-4111-8111-111111111111', 'Alice tests her own') $q$, 'a person can chat with their own public Nexoran');

select tap.act_as('authenticated', 'b2222222-2222-4222-8222-222222222222');
select tap.lives($q$ insert into public.conversations (assistant_id, owner_id) values ('a0000000-0000-4000-8000-000000000002', 'b2222222-2222-4222-8222-222222222222') $q$, 'someone who saved a public Nexoran can chat with it');
select tap.raises($q$ insert into public.conversations (assistant_id, owner_id) values ('a0000000-0000-4000-8000-000000000001', 'b2222222-2222-4222-8222-222222222222') $q$, '42501', 'nobody can chat with someone else''s private Nexoran');
select tap.raises($q$ insert into public.conversations (assistant_id, owner_id) values ('a0000000-0000-4000-8000-000000000002', 'a1111111-1111-4111-8111-111111111111') $q$, '42501', 'a conversation cannot be created in someone else''s name');

select tap.act_as('authenticated', 'c3333333-3333-4333-8333-333333333333');
select tap.raises($q$ insert into public.conversations (assistant_id, owner_id) values ('a0000000-0000-4000-8000-000000000002', 'c3333333-3333-4333-8333-333333333333') $q$, '42501', 'chatting with a public Nexoran needs saving it first');
select tap.raises($q$ insert into public.conversations (assistant_id, owner_id) values (gen_random_uuid(), 'c3333333-3333-4333-8333-333333333333') $q$, '42501', 'a conversation with a Nexoran that does not exist is refused');

-- Fixed ids for the server-side tests.
reset role;
update public.conversations set id = 'c1000000-0000-4000-8000-000000000001' where owner_id = 'a1111111-1111-4111-8111-111111111111' and assistant_id = 'a0000000-0000-4000-8000-000000000001';
update public.conversations set id = 'c1000000-0000-4000-8000-000000000002' where owner_id = 'a1111111-1111-4111-8111-111111111111' and assistant_id = 'a0000000-0000-4000-8000-000000000002';
update public.conversations set id = 'c1000000-0000-4000-8000-000000000003' where owner_id = 'b2222222-2222-4222-8222-222222222222' and assistant_id = 'a0000000-0000-4000-8000-000000000002';
insert into public.conversations (id, assistant_id, owner_id) values ('c1000000-0000-4000-8000-000000000005', 'd0000000-0000-4000-8000-000000000001', 'c3333333-3333-4333-8333-333333333333');

-- ---- browsers cannot call the server functions ----------------------------------------
select tap.act_as('authenticated', 'a1111111-1111-4111-8111-111111111111');
select tap.raises($q$ select public.server_store_user_message('a1111111-1111-4111-8111-111111111111', 'c1000000-0000-4000-8000-000000000001', 'hello') $q$, '42501', 'a browser cannot store a message through the server function');
select tap.raises($q$ select public.server_record_reply('a1111111-1111-4111-8111-111111111111', 'c1000000-0000-4000-8000-000000000001', 'forged reply', false) $q$, '42501', 'a browser cannot record a reply');
select tap.raises($q$ select public.server_chat_context('a1111111-1111-4111-8111-111111111111', 'c1000000-0000-4000-8000-000000000001') $q$, '42501', 'a browser cannot read the chat context (it holds the private instructions)');

-- ---- the server stores a message -------------------------------------------------------
select tap.act_as('service_role');
select tap.raises($q$ select public.server_chat_context('a1111111-1111-4111-8111-111111111111', 'c1000000-0000-4000-8000-000000000001') $q$, 'NX005', 'with no message yet there is nothing to reply to');
select tap.raises($q$ select public.server_store_user_message('a1111111-1111-4111-8111-111111111111', 'c1000000-0000-4000-8000-000000000001', '   ') $q$, 'NX005', 'an empty message is refused');
select tap.raises($q$ select public.server_store_user_message('a1111111-1111-4111-8111-111111111111', 'c1000000-0000-4000-8000-000000000001', repeat('a', 4001)) $q$, 'NX005', 'a message over 4,000 characters is refused');
select tap.raises($q$ select public.server_store_user_message('b2222222-2222-4222-8222-222222222222', 'c1000000-0000-4000-8000-000000000001', 'Let me in') $q$, 'NX004', 'someone else''s conversation behaves exactly like a missing one');
select tap.raises($q$ select public.server_store_user_message('a1111111-1111-4111-8111-111111111111', gen_random_uuid(), 'Hello') $q$, 'NX004', 'an unknown conversation is "not found"');
select tap.eq((select count(*) from public.messages), 0::bigint, 'none of the refused messages were stored');

select tap.lives($q$ select public.server_store_user_message('a1111111-1111-4111-8111-111111111111', 'c1000000-0000-4000-8000-000000000001', E'\n  How do I stop losing my queen   so early?\nThanks') $q$, 'a valid message is stored');
select tap.eq((select title from public.conversations where id = 'c1000000-0000-4000-8000-000000000001'), 'How do I stop losing my queen so early?', 'the first message titles the conversation from its first non-empty line, with spaces tidied');
select tap.eq((select count(*) from public.messages where conversation_id = 'c1000000-0000-4000-8000-000000000001' and role = 'user'), 1::bigint, 'one user message is stored');
select tap.eq((select count(*) from public.usage_events where user_id = 'a1111111-1111-4111-8111-111111111111' and kind = 'message'), 1::bigint, 'the message counts towards usage');

-- ---- the model's context ----------------------------------------------------------------
select tap.ok((public.server_chat_context('a1111111-1111-4111-8111-111111111111', 'c1000000-0000-4000-8000-000000000001') -> 'config' ->> 'instructions') like '%SECRET-INSTRUCTIONS-MARKER%', 'the server gets the private instructions to build the prompt');
select tap.eq(public.server_chat_context('a1111111-1111-4111-8111-111111111111', 'c1000000-0000-4000-8000-000000000001') ->> 'message', E'How do I stop losing my queen   so early?\nThanks', 'the context carries the message to answer');
select tap.eq(jsonb_array_length(public.server_chat_context('a1111111-1111-4111-8111-111111111111', 'c1000000-0000-4000-8000-000000000001') -> 'history'), 0, 'with one message there is no earlier history');

-- ---- recording replies --------------------------------------------------------------------
select tap.raises($q$ select public.server_record_reply('a1111111-1111-4111-8111-111111111111', 'c1000000-0000-4000-8000-000000000001', '  ', true) $q$, 'NX005', 'an empty reply is refused');
select tap.lives($q$ select public.server_record_reply('a1111111-1111-4111-8111-111111111111', 'c1000000-0000-4000-8000-000000000001', 'This is a demo reply.', true) $q$, 'the server can record a reply');
select tap.eq((select demo from public.messages where conversation_id = 'c1000000-0000-4000-8000-000000000001' and role = 'assistant'), true, 'a template reply is flagged as a demo reply');
select tap.raises($q$ select public.server_record_reply('a1111111-1111-4111-8111-111111111111', 'c1000000-0000-4000-8000-000000000001', 'A second reply to the same message', false) $q$, 'NX005', 'a message cannot get two replies');
select tap.raises($q$ select public.server_chat_context('a1111111-1111-4111-8111-111111111111', 'c1000000-0000-4000-8000-000000000001') $q$, 'NX005', 'once answered there is nothing left to reply to');
select tap.raises($q$ select public.server_record_reply('b2222222-2222-4222-8222-222222222222', 'c1000000-0000-4000-8000-000000000001', 'Someone else answering', false) $q$, 'NX004', 'a reply cannot be recorded in someone else''s conversation');

reset role;
select tap.raises($q$ insert into public.messages (conversation_id, role, content, demo) values ('c1000000-0000-4000-8000-000000000001', 'user', 'a user message that claims to be a demo reply', true) $q$, '23514', 'only a reply can be flagged as a demo reply');
select tap.act_as('service_role');

select tap.lives($q$ select public.server_store_user_message('a1111111-1111-4111-8111-111111111111', 'c1000000-0000-4000-8000-000000000001', 'And the second question?') $q$, 'a second message is stored');
select tap.eq(
  (select jsonb_agg(h ->> 'role') from jsonb_array_elements(public.server_chat_context('a1111111-1111-4111-8111-111111111111', 'c1000000-0000-4000-8000-000000000001') -> 'history') h),
  '["user", "assistant"]'::jsonb,
  'the history is the earlier turns, oldest first');
select tap.eq(public.server_chat_context('a1111111-1111-4111-8111-111111111111', 'c1000000-0000-4000-8000-000000000001') ->> 'message', 'And the second question?', 'the message to answer is the newest one');
select public.server_record_reply('a1111111-1111-4111-8111-111111111111', 'c1000000-0000-4000-8000-000000000001', 'Second answer.', false);

-- A long first line becomes a title of at most 80 characters.
reset role;
insert into public.conversations (id, assistant_id, owner_id) values ('c1000000-0000-4000-8000-000000000006', 'a0000000-0000-4000-8000-000000000001', 'a1111111-1111-4111-8111-111111111111');
select tap.act_as('service_role');
select public.server_store_user_message('a1111111-1111-4111-8111-111111111111', 'c1000000-0000-4000-8000-000000000006', repeat('word ', 40));
select tap.ok((select char_length(title) from public.conversations where id = 'c1000000-0000-4000-8000-000000000006') <= 80, 'a long first line gives a title of at most 80 characters');
select tap.ok((select title from public.conversations where id = 'c1000000-0000-4000-8000-000000000006') like '%…', 'a shortened title ends with an ellipsis');
select public.server_record_reply('a1111111-1111-4111-8111-111111111111', 'c1000000-0000-4000-8000-000000000006', 'Fine.', false);

-- A message of only line breaks is empty, not a message.
select tap.raises($q$ select public.server_store_user_message('a1111111-1111-4111-8111-111111111111', 'c1000000-0000-4000-8000-000000000002', E'\n\n \t\n') $q$, 'NX005', 'a message made only of line breaks and spaces is refused');

-- A title the person chose is kept.
reset role;
update public.conversations set title = 'My own title' where id = 'c1000000-0000-4000-8000-000000000003';
select tap.act_as('service_role');
select public.server_store_user_message('b2222222-2222-4222-8222-222222222222', 'c1000000-0000-4000-8000-000000000003', 'Hello from bob');
select tap.eq((select title from public.conversations where id = 'c1000000-0000-4000-8000-000000000003'), 'My own title', 'sending a message does not overwrite a title the person set');

-- ---- reading messages: only your own ------------------------------------------------------
select tap.act_as('authenticated', 'a1111111-1111-4111-8111-111111111111');
select tap.eq((select count(*) from public.messages), 6::bigint, 'alice sees her own messages and none of bob''s');
select tap.act_as('authenticated', 'b2222222-2222-4222-8222-222222222222');
select tap.eq((select count(*) from public.messages), 1::bigint, 'bob sees his own message and none of alice''s');
select tap.act_as('authenticated', 'c3333333-3333-4333-8333-333333333333');
select tap.eq((select count(*) from public.messages), 0::bigint, 'carol sees no one''s messages');
select tap.eq((select count(*) from public.conversations), 1::bigint, 'carol sees only her own conversation');
select tap.raises($q$ update public.messages set content = 'edited' $q$, '42501', 'a browser cannot edit messages');
select tap.raises($q$ delete from public.messages $q$, '42501', 'a browser cannot delete messages directly');

-- ---- renaming and deleting your own conversations ----------------------------------------------
select tap.act_as('authenticated', 'a1111111-1111-4111-8111-111111111111');
select tap.lives($q$ update public.conversations set title = 'Queen safety' where id = 'c1000000-0000-4000-8000-000000000001' $q$, 'a person can rename their conversation');
select tap.raises($q$ update public.conversations set title = '   ' where id = 'c1000000-0000-4000-8000-000000000001' $q$, '23514', 'a blank conversation title is refused');
select tap.raises($q$ update public.conversations set owner_id = 'b2222222-2222-4222-8222-222222222222' where id = 'c1000000-0000-4000-8000-000000000001' $q$, '42501', 'a conversation cannot be handed to someone else');

select tap.act_as('authenticated', 'b2222222-2222-4222-8222-222222222222');
with d as (delete from public.conversations where id = 'c1000000-0000-4000-8000-000000000001' returning 1)
select tap.eq((select count(*) from d), 0::bigint, 'bob cannot delete alice''s conversation');
with u as (update public.conversations set title = 'Hijacked' where id = 'c1000000-0000-4000-8000-000000000001' returning 1)
select tap.eq((select count(*) from u), 0::bigint, 'bob cannot rename alice''s conversation');

select tap.act_as('authenticated', 'a1111111-1111-4111-8111-111111111111');
delete from public.conversations where id = 'c1000000-0000-4000-8000-000000000001';
reset role;
select tap.eq((select count(*) from public.messages where conversation_id = 'c1000000-0000-4000-8000-000000000001'), 0::bigint, 'deleting a conversation deletes its messages');

-- ---- the rate limit -------------------------------------------------------------------------------
-- carol: 25 events, all older than a minute, do not count.
insert into public.usage_events (user_id, kind, chars, at) select 'c3333333-3333-4333-8333-333333333333', 'message', 5, now() - interval '2 minutes' from generate_series(1, 25);
select tap.act_as('service_role');
select tap.lives($q$ select public.server_store_user_message('c3333333-3333-4333-8333-333333333333', 'c1000000-0000-4000-8000-000000000005', 'Old events do not count') $q$, 'messages older than a minute do not count towards the limit');
reset role;
insert into public.usage_events (user_id, kind, chars) select 'c3333333-3333-4333-8333-333333333333', 'message', 5 from generate_series(1, 20);
select tap.act_as('service_role');
select tap.raises($q$ select public.server_store_user_message('c3333333-3333-4333-8333-333333333333', 'c1000000-0000-4000-8000-000000000005', 'One too many') $q$, 'NX002', 'twenty events in a minute block the next message');
select tap.eq((select count(*) from public.messages where conversation_id = 'c1000000-0000-4000-8000-000000000005' and content = 'One too many'), 0::bigint, 'the refused message was not stored');
do $$
declare msg text; hint text;
begin
  begin
    perform public.server_store_user_message('c3333333-3333-4333-8333-333333333333', 'c1000000-0000-4000-8000-000000000005', 'Again');
  exception when sqlstate 'NX002' then
    get stacked diagnostics msg = message_text, hint = pg_exception_hint;
  end;
  perform tap.ok(msg like '%seconds%' and hint ~ '^[0-9]+$' and hint::int between 1 and 60, 'the refusal says how many seconds to wait, and carries them as the hint');
end $$;
