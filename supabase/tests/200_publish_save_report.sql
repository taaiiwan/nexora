-- Publishing, the public view, saving, reporting and limits.

reset role;
select tap.act_as('authenticated', 'a1111111-1111-4111-8111-111111111111');

-- ---- publish: every rule, then success --------------------------------------
select tap.raises($q$ select public.publish_assistant('a0000000-0000-4000-8000-000000000002', 'Learning', 'Alice Okafor', false) $q$, 'NX005', 'publishing needs the acknowledgement box ticked');
select tap.raises($q$ select public.publish_assistant('a0000000-0000-4000-8000-000000000002', null, 'Alice Okafor', true) $q$, 'NX005', 'publishing needs a category');
select tap.raises($q$ select public.publish_assistant('a0000000-0000-4000-8000-000000000002', 'Astrology', 'Alice Okafor', true) $q$, 'NX005', 'publishing refuses a category that is not on the list');
select tap.raises($q$ select public.publish_assistant('a0000000-0000-4000-8000-000000000002', 'Learning', 'A', true) $q$, 'NX005', 'publishing needs a creator name of at least two characters');
select tap.raises($q$ select public.publish_assistant('a0000000-0000-4000-8000-000000000002', 'Learning', repeat('x', 41), true) $q$, 'NX005', 'publishing refuses a creator name over 40 characters');
select tap.raises($q$ select public.publish_assistant(gen_random_uuid(), 'Learning', 'Alice Okafor', true) $q$, 'NX004', 'publishing an unknown Nexoran is "not found"');

select tap.act_as('authenticated', 'b2222222-2222-4222-8222-222222222222');
select tap.raises($q$ select public.publish_assistant('a0000000-0000-4000-8000-000000000002', 'Learning', 'Bob', true) $q$, 'NX004', 'someone else''s Nexoran cannot be published: it looks like it does not exist');
select tap.raises($q$ select public.unpublish_assistant('a0000000-0000-4000-8000-000000000002') $q$, 'NX004', 'someone else''s Nexoran cannot be unpublished');

select tap.act_as('anon');
select tap.eq((select count(*) from public.public_listings), 0::bigint, 'before anything is published, the community sees nothing');

select tap.act_as('authenticated', 'a1111111-1111-4111-8111-111111111111');
select tap.lives($q$ select public.publish_assistant('a0000000-0000-4000-8000-000000000002', 'Learning', '  Alice Okafor  ', true) $q$, 'the owner can publish with a category and a creator name');
select tap.eq((select visibility from public.assistants where id = 'a0000000-0000-4000-8000-000000000002'), 'public', 'it is now public');
select tap.eq((select creator_name from public.assistants where id = 'a0000000-0000-4000-8000-000000000002'), 'Alice Okafor', 'the creator name is trimmed');
select tap.ok((select published_at from public.assistants where id = 'a0000000-0000-4000-8000-000000000002') is not null, 'it has a publish time');

reset role;
create temp table first_pub as select published_at from public.assistants where id = 'a0000000-0000-4000-8000-000000000002';
select tap.act_as('authenticated', 'a1111111-1111-4111-8111-111111111111');
select public.publish_assistant('a0000000-0000-4000-8000-000000000002', 'Writing', 'Alice Okafor', true);
reset role;
select tap.ok((select published_at from public.assistants where id = 'a0000000-0000-4000-8000-000000000002') = (select published_at from first_pub), 'publishing again keeps the original publish time');
select tap.eq((select category from public.assistants where id = 'a0000000-0000-4000-8000-000000000002'), 'Writing', 'publishing again can change the category');
select tap.act_as('authenticated', 'a1111111-1111-4111-8111-111111111111');
select public.publish_assistant('a0000000-0000-4000-8000-000000000002', 'Learning', 'Alice Okafor', true);

-- ---- the public view shows only safe columns ------------------------------------
select tap.act_as('anon');
select tap.eq((select count(*) from public.public_listings), 1::bigint, 'the community sees exactly the one published Nexoran');
select tap.eq((select count(*) from public.public_listings where name = 'Chess Coach'), 0::bigint, 'private Nexorans are not listed');
select tap.eq((select creator_name from public.public_listings), 'Alice Okafor', 'the listing carries the creator name');

reset role;
select tap.ok(
  not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'public_listings'
      and column_name in ('instructions', 'knowledge', 'dos', 'donts', 'style_notes', 'audience', 'owner_id', 'model_name', 'model_provider', 'visibility')),
  'public_listings has no column for instructions, knowledge, rules, style notes, audience, owner or model');
select tap.act_as('anon');
select tap.ok(
  (select bool_and(to_jsonb(l)::text !~ 'SECRET-INSTRUCTIONS-MARKER|PRIVATE-KNOWLEDGE|PRIVATE-DOS|PRIVATE-DONTS|PRIVATE-STYLE') from public.public_listings l),
  'no private text appears anywhere in a listing row');
select tap.raises($q$ update public.public_listings set name = 'Defaced' $q$, '42501', 'anon cannot write through the public view');
select tap.raises($q$ delete from public.public_listings $q$, '42501', 'anon cannot delete through the public view');
select tap.raises($q$ select instructions from public.public_listings $q$, '42703', 'the view has no instructions column to ask for');

select tap.act_as('authenticated', 'c3333333-3333-4333-8333-333333333333');
select tap.eq((select count(*) from public.public_listings), 1::bigint, 'signed-in people see the same public listings');
select tap.raises($q$ update public.public_listings set name = 'Defaced' $q$, '42501', 'signed-in people cannot write through the public view either');

-- Editing a public Nexoran keeps it public.
select tap.act_as('authenticated', 'a1111111-1111-4111-8111-111111111111');
update public.assistants set role = 'Calm study coach' where id = 'a0000000-0000-4000-8000-000000000002';
select tap.eq((select role from public.public_listings where id = 'a0000000-0000-4000-8000-000000000002'), 'Calm study coach', 'editing a public Nexoran updates its listing straight away');

-- ---- save ------------------------------------------------------------------------
select tap.raises($q$ select public.save_listing('a0000000-0000-4000-8000-000000000002') $q$, 'NX006', 'you cannot save your own Nexoran');

select tap.act_as('authenticated', 'b2222222-2222-4222-8222-222222222222');
select tap.raises($q$ select public.save_listing('a0000000-0000-4000-8000-000000000001') $q$, 'NX004', 'a private Nexoran cannot be saved: it looks like it does not exist');
select tap.raises($q$ select public.save_listing(gen_random_uuid()) $q$, 'NX004', 'saving an unknown Nexoran is "not found"');
select tap.lives($q$ select public.save_listing('a0000000-0000-4000-8000-000000000002') $q$, 'a public Nexoran can be saved');
select tap.lives($q$ select public.save_listing('a0000000-0000-4000-8000-000000000002') $q$, 'saving twice is harmless');
select tap.eq((select count(*) from public.saves), 1::bigint, 'there is still one save');
select tap.eq((select save_count from public.public_listings where id = 'a0000000-0000-4000-8000-000000000002'), 1::bigint, 'the listing shows a real save count');
select tap.eq((select count(*) from public.assistants where id = 'a0000000-0000-4000-8000-000000000002'), 0::bigint, 'saving does not give read access to the Nexoran row itself');

select tap.act_as('authenticated', 'c3333333-3333-4333-8333-333333333333');
select tap.eq((select count(*) from public.saves), 0::bigint, 'other people cannot see bob''s saves');

select tap.act_as('authenticated', 'b2222222-2222-4222-8222-222222222222');
select public.unsave_listing('a0000000-0000-4000-8000-000000000002');
select tap.eq((select count(*) from public.saves), 0::bigint, 'unsaving removes the save');
select tap.lives($q$ select public.unsave_listing('a0000000-0000-4000-8000-000000000002') $q$, 'unsaving something not saved is harmless');
select public.save_listing('a0000000-0000-4000-8000-000000000002');

-- ---- report ----------------------------------------------------------------------
select tap.raises($q$ select public.report_listing('a0000000-0000-4000-8000-000000000002', 'because', '') $q$, 'NX005', 'a report needs one of the listed reasons');
select tap.raises($q$ select public.report_listing('a0000000-0000-4000-8000-000000000002', 'spam', repeat('x', 501)) $q$, 'NX005', 'report details are limited to 500 characters');
select tap.raises($q$ select public.report_listing('a0000000-0000-4000-8000-000000000001', 'spam', '') $q$, 'NX004', 'a private Nexoran cannot be reported');
select tap.lives($q$ select public.report_listing('a0000000-0000-4000-8000-000000000002', 'spam', 'Looks like an advert.') $q$, 'a public Nexoran can be reported');
select tap.raises($q$ select * from public.reports $q$, '42501', 'a person cannot read the reports table, not even their own');

select tap.act_as('authenticated', 'a1111111-1111-4111-8111-111111111111');
select tap.raises($q$ select public.report_listing('a0000000-0000-4000-8000-000000000002', 'spam', '') $q$, 'NX006', 'you cannot report your own Nexoran');

select tap.act_as('authenticated', 'b2222222-2222-4222-8222-222222222222');
select public.report_listing('a0000000-0000-4000-8000-000000000002', 'other', '');
select public.report_listing('a0000000-0000-4000-8000-000000000002', 'other', '');
select public.report_listing('a0000000-0000-4000-8000-000000000002', 'other', '');
select public.report_listing('a0000000-0000-4000-8000-000000000002', 'other', '');
select tap.raises($q$ select public.report_listing('a0000000-0000-4000-8000-000000000002', 'other', '') $q$, 'NX002', 'after five reports in an hour the next is rate limited');
reset role;
select tap.eq((select count(*) from public.reports), 5::bigint, 'the refused report was not stored');

-- ---- usage and the 50 Nexoran limit --------------------------------------------------
select tap.act_as('authenticated', 'a1111111-1111-4111-8111-111111111111');
select tap.eq((select assistants from public.my_usage()), 3, 'usage counts the person''s Nexorans');
select tap.eq((select max_assistants from public.my_usage()), 50, 'usage reports the limit');

reset role;
select tap.mk_assistant(('d0000000-0000-4000-8000-' || lpad(i::text, 12, '0'))::uuid, 'c3333333-3333-4333-8333-333333333333', 'Bulk ' || i) from generate_series(1, 50) as i;
select tap.act_as('authenticated', 'c3333333-3333-4333-8333-333333333333');
select tap.raises($q$ insert into public.assistants (owner_id, name, description, role, purpose, personality, reply_length, reply_format, instructions)
  values ('c3333333-3333-4333-8333-333333333333', 'Fifty One', 'x', 'x', 'x', array['calm'], 'brief', 'plain', 'You are one Nexoran too many for this person.') $q$, 'NX001', 'the 51st Nexoran is refused');
delete from public.assistants where id = 'd0000000-0000-4000-8000-000000000050';
select tap.lives($q$ insert into public.assistants (owner_id, name, description, role, purpose, personality, reply_length, reply_format, instructions)
  values ('c3333333-3333-4333-8333-333333333333', 'Fifty Again', 'x', 'x', 'x', array['calm'], 'brief', 'plain', 'You fit now that one was deleted from the list.') $q$, 'deleting one makes room again');
