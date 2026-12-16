-- What happens to people who saved a Nexoran when its creator unpublishes or deletes it, and when accounts are deleted.

reset role;
select tap.eq((select count(*) from public.saves where user_id = 'b2222222-2222-4222-8222-222222222222'), 1::bigint, 'before: bob has saved alice''s public Nexoran');
select tap.act_as('service_role');
select tap.lives($q$ select public.server_store_user_message('b2222222-2222-4222-8222-222222222222', 'c1000000-0000-4000-8000-000000000003', 'Still shared, so this works') $q$, 'while shared, the person who saved it can keep chatting');
select public.server_record_reply('b2222222-2222-4222-8222-222222222222', 'c1000000-0000-4000-8000-000000000003', 'Glad to help.', false);

-- ---- unpublish -------------------------------------------------------------------------
select tap.act_as('authenticated', 'a1111111-1111-4111-8111-111111111111');
select tap.lives($q$ select public.unpublish_assistant('a0000000-0000-4000-8000-000000000002') $q$, 'the owner can unpublish');
select tap.eq((select visibility from public.assistants where id = 'a0000000-0000-4000-8000-000000000002'), 'private', 'it is private again');
select tap.ok((select published_at from public.assistants where id = 'a0000000-0000-4000-8000-000000000002') is null, 'and has no publish time');

select tap.act_as('anon');
select tap.eq((select count(*) from public.public_listings), 0::bigint, 'it disappears from the community view at once');

select tap.act_as('authenticated', 'b2222222-2222-4222-8222-222222222222');
select tap.raises($q$ select public.save_listing('a0000000-0000-4000-8000-000000000002') $q$, 'NX004', 'an unpublished Nexoran cannot be saved again');
select tap.eq((select count(*) from public.saves), 1::bigint, 'bob''s save is kept');
select tap.ok((select count(*) from public.messages) >= 3, 'bob can still read his conversation');

select tap.act_as('service_role');
select tap.raises($q$ select public.server_store_user_message('b2222222-2222-4222-8222-222222222222', 'c1000000-0000-4000-8000-000000000003', 'Anyone there?') $q$, 'NX003', 'bob can no longer add to it: it is "no longer shared"');
select tap.raises($q$ select public.server_chat_context('b2222222-2222-4222-8222-222222222222', 'c1000000-0000-4000-8000-000000000003') $q$, 'NX003', 'and no model context is built for it');
select tap.lives($q$ select public.server_store_user_message('a1111111-1111-4111-8111-111111111111', 'c1000000-0000-4000-8000-000000000002', 'The owner can always chat with their own Nexoran') $q$, 'its owner can still chat with it');
select public.server_record_reply('a1111111-1111-4111-8111-111111111111', 'c1000000-0000-4000-8000-000000000002', 'Yes.', false);

-- ---- delete -----------------------------------------------------------------------------
select tap.act_as('authenticated', 'a1111111-1111-4111-8111-111111111111');
delete from public.assistants where id = 'a0000000-0000-4000-8000-000000000002';
reset role;
select tap.eq((select count(*) from public.conversations where owner_id = 'a1111111-1111-4111-8111-111111111111' and assistant_id = 'a0000000-0000-4000-8000-000000000002'), 0::bigint, 'deleting a Nexoran deletes its owner''s conversations with it');
select tap.eq((select count(*) from public.messages where conversation_id = 'c1000000-0000-4000-8000-000000000002'), 0::bigint, 'and their messages');
select tap.eq((select count(*) from public.reports where assistant_id = 'a0000000-0000-4000-8000-000000000002'), 0::bigint, 'and the reports about it');
select tap.eq((select count(*) from public.conversations where id = 'c1000000-0000-4000-8000-000000000003'), 1::bigint, 'bob''s own conversation is not the creator''s to delete');

select tap.act_as('service_role');
select tap.raises($q$ select public.server_store_user_message('b2222222-2222-4222-8222-222222222222', 'c1000000-0000-4000-8000-000000000003', 'Hello?') $q$, 'NX003', 'a deleted Nexoran reads as "no longer shared" to the person who saved it');

select tap.act_as('authenticated', 'b2222222-2222-4222-8222-222222222222');
select tap.ok((select count(*) from public.messages) >= 3, 'bob can still read what was said');
select public.unsave_listing('a0000000-0000-4000-8000-000000000002');
select tap.act_as('service_role');
select tap.raises($q$ select public.server_store_user_message('b2222222-2222-4222-8222-222222222222', 'c1000000-0000-4000-8000-000000000003', 'Hello?') $q$, 'NX004', 'once unsaved as well, the Nexoran is simply not found');

-- ---- usage ---------------------------------------------------------------------------------
select tap.act_as('authenticated', 'a1111111-1111-4111-8111-111111111111');
select tap.ok((select messages_24h from public.my_usage()) >= 6, 'usage counts messages and replies from the last day');
select tap.ok((select characters_24h from public.my_usage()) > 0, 'usage counts characters');
select tap.eq((select count(*) from public.usage_events), (select messages_24h::bigint from public.my_usage()), 'a person can read their own usage events, and they match the summary');

select tap.act_as('authenticated', 'b2222222-2222-4222-8222-222222222222');
select tap.eq((select count(*) from public.usage_events where user_id <> 'b2222222-2222-4222-8222-222222222222'), 0::bigint, 'and nobody else''s');

-- ---- timestamps -------------------------------------------------------------------------------
reset role;
create temp table before_touch as select updated_at from public.assistants where id = 'a0000000-0000-4000-8000-000000000001';
select pg_sleep(0.05);
update public.assistants set role = 'Patient chess coach' where id = 'a0000000-0000-4000-8000-000000000001';
select tap.ok((select updated_at from public.assistants where id = 'a0000000-0000-4000-8000-000000000001') > (select updated_at from before_touch), 'editing a Nexoran moves its updated time');

-- ---- deleting an account ------------------------------------------------------------------------
select tap.ok((select count(*) from public.assistants where owner_id = 'c3333333-3333-4333-8333-333333333333') > 0, 'before: carol has Nexorans, a conversation and usage');
delete from auth.users where id = 'c3333333-3333-4333-8333-333333333333';
select tap.eq((select count(*) from public.profiles where id = 'c3333333-3333-4333-8333-333333333333'), 0::bigint, 'deleting an account deletes the profile');
select tap.eq((select count(*) from public.assistants where owner_id = 'c3333333-3333-4333-8333-333333333333'), 0::bigint, 'and every Nexoran');
select tap.eq((select count(*) from public.conversations where owner_id = 'c3333333-3333-4333-8333-333333333333'), 0::bigint, 'and every conversation');
select tap.eq((select count(*) from public.messages where conversation_id = 'c1000000-0000-4000-8000-000000000005'), 0::bigint, 'and every message');
select tap.eq((select count(*) from public.usage_events where user_id = 'c3333333-3333-4333-8333-333333333333'), 0::bigint, 'and usage records');
select tap.eq((select count(*) from public.profiles), 2::bigint, 'other accounts are untouched');
select tap.eq((select count(*) from public.assistants where owner_id = 'a1111111-1111-4111-8111-111111111111'), 2::bigint, 'including alice''s remaining Nexorans');

delete from auth.users where id = 'a1111111-1111-4111-8111-111111111111';
select tap.eq((select count(*) from public.assistants where owner_id = 'a1111111-1111-4111-8111-111111111111'), 0::bigint, 'deleting alice removes her Nexorans too');
select tap.eq((select count(*) from public.conversations where id = 'c1000000-0000-4000-8000-000000000003'), 1::bigint, 'but not bob''s own conversation history');
