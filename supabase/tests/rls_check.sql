-- Row level security and function check, run against the real database as the real roles.
-- Everything happens inside one DO block and ends with an exception, so NOTHING is kept:
-- no users, no rows. The exception message is the report. Expected results are in `expect`.
do $$
declare
  a uuid := gen_random_uuid();
  b uuid := gen_random_uuid();
  aid uuid;
  cid uuid;
  mid uuid;
  report text;
begin
  create function pg_temp.t(label text, uid uuid, role_ text, q text) returns void language plpgsql as $f$
  declare v text;
  begin
    perform set_config('request.jwt.claims', case when uid is null then '' else json_build_object('sub', uid, 'role', role_)::text end, true);
    execute format('set local role %I', role_);
    begin
      execute q into v;
      perform set_config('nx.out', coalesce(current_setting('nx.out', true), '') || label || ' => ' || coalesce(v, 'null') || E'\n', true);
    exception when others then
      perform set_config('nx.out', coalesce(current_setting('nx.out', true), '') || label || ' => ERR ' || sqlstate || E'\n', true);
    end;
    execute 'reset role';
  end $f$;

  insert into auth.users (id, email, raw_user_meta_data, aud, role)
  values (a, 'a-' || a || '@example.test', '{"display_name":"Ada Test"}', 'authenticated', 'authenticated'),
         (b, 'b-' || b || '@example.test', '{"display_name":"Ben Test"}', 'authenticated', 'authenticated');
  perform pg_temp.t('01 profiles created by trigger (expect 2)', null, 'service_role', format('select count(*)::text from public.profiles where id in (%L,%L)', a, b));

  perform pg_temp.t('02 anon select assistants (expect ERR 42501)', null, 'anon', 'select count(*)::text from public.assistants');
  perform pg_temp.t('03 anon select profiles (expect ERR 42501)', null, 'anon', 'select count(*)::text from public.profiles');
  perform pg_temp.t('04 anon public_listings (expect 0)', null, 'anon', 'select count(*)::text from public.public_listings');

  perform pg_temp.t('05 A inserts own assistant (expect uuid)', a, 'authenticated', format($q$insert into public.assistants (owner_id,name,description,role,purpose,expertise,personality,reply_length,reply_format,capabilities,instructions) values (%L,'Maths Guide','d','r','p','{}','{calm}','balanced','plain','{explain}','Be a patient maths tutor for students.') returning id::text$q$, a));
  select id into aid from public.assistants where owner_id = a;
  perform pg_temp.t('06 A inserts as owner B (expect ERR 42501)', a, 'authenticated', format($q$insert into public.assistants (owner_id,name,description,role,purpose,expertise,personality,reply_length,reply_format,capabilities,instructions) values (%L,'Evil','d','r','p','{}','{calm}','balanced','plain','{explain}','Be a patient maths tutor for students.') returning id::text$q$, b));
  perform pg_temp.t('07 A sets visibility directly (expect ERR 42501)', a, 'authenticated', format($q$with u as (update public.assistants set visibility='public' where id=%L returning 1) select count(*)::text from u$q$, aid));
  perform pg_temp.t('08 A sets is_sample directly (expect ERR 42501)', a, 'authenticated', format($q$with u as (update public.assistants set is_sample=true where id=%L returning 1) select count(*)::text from u$q$, aid));
  perform pg_temp.t('09 B sees private assistant (expect 0)', b, 'authenticated', 'select count(*)::text from public.assistants');
  perform pg_temp.t('10 B chat with private assistant (expect false)', b, 'authenticated', format('select public.can_chat_with(%L)::text', aid));
  perform pg_temp.t('11 B save private assistant (expect ERR NX004)', b, 'authenticated', format('select public.save_listing(%L)::text', aid));
  perform pg_temp.t('12 B publishes A''s assistant (expect ERR NX004)', b, 'authenticated', format($q$select public.publish_assistant(%L,'Learning','Ben',true)::text$q$, aid));
  perform pg_temp.t('13 A publish without tick (expect ERR NX005)', a, 'authenticated', format($q$select public.publish_assistant(%L,'Learning','Ada',false)::text$q$, aid));
  perform pg_temp.t('14 A publish bad category (expect ERR NX005)', a, 'authenticated', format($q$select public.publish_assistant(%L,'Hacking','Ada',true)::text$q$, aid));
  perform pg_temp.t('15 anon publish (expect ERR 42501)', null, 'anon', format($q$select public.publish_assistant(%L,'Learning','Ada',true)::text$q$, aid));
  perform pg_temp.t('16 A publishes own (expect null = ok)', a, 'authenticated', format($q$select public.publish_assistant(%L,'Learning','Ada',true)::text$q$, aid));
  perform pg_temp.t('17 anon sees listing (expect 1)', null, 'anon', 'select count(*)::text from public.public_listings');
  perform pg_temp.t('18 anon reads instructions from view (expect ERR 42703)', null, 'anon', 'select instructions from public.public_listings limit 1');
  perform pg_temp.t('19 anon reads owner_id from view (expect ERR 42703)', null, 'anon', 'select owner_id from public.public_listings limit 1');
  perform pg_temp.t('20 B still cannot read the assistant row (expect 0)', b, 'authenticated', 'select count(*)::text from public.assistants');
  perform pg_temp.t('21 B edits A''s assistant (expect 0 rows)', b, 'authenticated', format($q$with u as (update public.assistants set name='Hacked' where id=%L returning 1) select count(*)::text from u$q$, aid));
  perform pg_temp.t('22 B deletes A''s assistant (expect 0 rows)', b, 'authenticated', format($q$with d as (delete from public.assistants where id=%L returning 1) select count(*)::text from d$q$, aid));
  perform pg_temp.t('23 A saves own (expect ERR NX006)', a, 'authenticated', format('select public.save_listing(%L)::text', aid));
  perform pg_temp.t('24 anon saves (expect ERR 42501)', null, 'anon', format('select public.save_listing(%L)::text', aid));
  perform pg_temp.t('25 B saves public (expect null = ok)', b, 'authenticated', format('select public.save_listing(%L)::text', aid));
  perform pg_temp.t('26 B saves twice is idempotent (expect null)', b, 'authenticated', format('select public.save_listing(%L)::text', aid));
  perform pg_temp.t('27 B chat with saved (expect true)', b, 'authenticated', format('select public.can_chat_with(%L)::text', aid));
  perform pg_temp.t('28 save count visible (expect 1)', null, 'anon', 'select save_count::text from public.public_listings limit 1');
  perform pg_temp.t('29 A sees B''s save (expect 0)', a, 'authenticated', 'select count(*)::text from public.saves');
  perform pg_temp.t('30 B inserts conversation (expect uuid)', b, 'authenticated', format($q$insert into public.conversations (assistant_id, owner_id, title) values (%L,%L,'New conversation') returning id::text$q$, aid, b));
  select id into cid from public.conversations where owner_id = b;
  perform pg_temp.t('31 A inserts conversation on assistant they own (expect uuid)', a, 'authenticated', format($q$insert into public.conversations (assistant_id, owner_id, title) values (%L,%L,'Mine') returning id::text$q$, aid, a));
  perform pg_temp.t('32 B writes a message directly (expect ERR 42501)', b, 'authenticated', format($q$insert into public.messages (conversation_id, role, content) values (%L,'assistant','forged') returning id::text$q$, cid));
  perform pg_temp.t('33 B writes demo/forged reply via update (expect ERR 42501)', b, 'authenticated', format($q$update public.conversations set owner_id=%L where id=%L$q$, a, cid));
  perform pg_temp.t('34 A reads B''s conversations (expect 1 = only A''s own)', a, 'authenticated', 'select count(*)::text from public.conversations');
  perform pg_temp.t('35 browser calls server_store_user_message (expect ERR 42501)', b, 'authenticated', format($q$select public.server_store_user_message(%L,%L,'hi')::text$q$, b, cid));
  perform pg_temp.t('36 browser calls server_chat_context (expect ERR 42501)', b, 'authenticated', format($q$select public.server_chat_context(%L,%L)::text$q$, b, cid));
  perform pg_temp.t('37 anon calls server_record_reply (expect ERR 42501)', null, 'anon', format($q$select public.server_record_reply(%L,%L,'x',false)::text$q$, b, cid));

  perform pg_temp.t('38 server stores B''s message (expect uuid)', null, 'service_role', format($q$select public.server_store_user_message(%L,%L,'  Hello there, tutor!  ')::text$q$, b, cid));
  perform pg_temp.t('39 server stores for wrong owner A (expect ERR NX004)', null, 'service_role', format($q$select public.server_store_user_message(%L,%L,'sneaky')::text$q$, a, cid));
  perform pg_temp.t('40 server chat context has the private instructions (expect true)', null, 'service_role', format($q$select (public.server_chat_context(%L,%L)->'config'->>'instructions' like 'Be a patient%%')::text$q$, b, cid));
  perform pg_temp.t('41 server records reply (expect uuid)', null, 'service_role', format($q$select public.server_record_reply(%L,%L,'Hello! How can I help?',false)::text$q$, b, cid));
  perform pg_temp.t('42 B reads own thread (expect 2)', b, 'authenticated', format($q$select count(*)::text from public.messages where conversation_id=%L$q$, cid));
  perform pg_temp.t('43 A reads B''s thread (expect 0)', a, 'authenticated', format($q$select count(*)::text from public.messages where conversation_id=%L$q$, cid));
  perform pg_temp.t('44 conversation titled from first message (expect Hello there, tutor!)', b, 'authenticated', format($q$select title from public.conversations where id=%L$q$, cid));
  perform pg_temp.t('45 B message is not flagged demo (expect false)', b, 'authenticated', format($q$select bool_or(demo)::text from public.messages where conversation_id=%L$q$, cid));
  perform pg_temp.t('46 B renames own conversation (expect 1)', b, 'authenticated', format($q$with u as (update public.conversations set title='Renamed' where id=%L returning 1) select count(*)::text from u$q$, cid));
  perform pg_temp.t('47 B blank title (expect ERR 23514)', b, 'authenticated', format($q$update public.conversations set title='   ' where id=%L$q$, cid));
  perform pg_temp.t('48 usage counts (expect 2 for B)', b, 'authenticated', 'select messages_24h::text from public.my_usage()');
  perform pg_temp.t('49 anon my_usage (expect ERR 42501)', null, 'anon', 'select count(*)::text from public.my_usage()');

  perform pg_temp.t('50 B reports (expect null = ok)', b, 'authenticated', format($q$select public.report_listing(%L,'spam','x')::text$q$, aid));
  perform pg_temp.t('51 B reads reports table (expect ERR 42501)', b, 'authenticated', 'select count(*)::text from public.reports');
  perform pg_temp.t('52 A reports own (expect ERR NX006)', a, 'authenticated', format($q$select public.report_listing(%L,'spam','x')::text$q$, aid));
  perform pg_temp.t('53 B bad reason (expect ERR NX005)', b, 'authenticated', format($q$select public.report_listing(%L,'rude','x')::text$q$, aid));
  perform pg_temp.t('54 B report 2', b, 'authenticated', format($q$select public.report_listing(%L,'spam','x')::text$q$, aid));
  perform pg_temp.t('55 B report 3', b, 'authenticated', format($q$select public.report_listing(%L,'spam','x')::text$q$, aid));
  perform pg_temp.t('56 B report 4', b, 'authenticated', format($q$select public.report_listing(%L,'spam','x')::text$q$, aid));
  perform pg_temp.t('57 B report 5', b, 'authenticated', format($q$select public.report_listing(%L,'spam','x')::text$q$, aid));
  perform pg_temp.t('58 B report 6 rate limited (expect ERR NX002)', b, 'authenticated', format($q$select public.report_listing(%L,'spam','x')::text$q$, aid));

  perform pg_temp.t('59 A updates own profile name (expect 1)', a, 'authenticated', format($q$with u as (update public.profiles set display_name='Ada L' where id=%L returning 1) select count(*)::text from u$q$, a));
  perform pg_temp.t('60 A updates B''s profile (expect 0)', a, 'authenticated', format($q$with u as (update public.profiles set display_name='Pwned' where id=%L returning 1) select count(*)::text from u$q$, b));
  perform pg_temp.t('61 A changes profile id (expect ERR 42501)', a, 'authenticated', format($q$update public.profiles set id=%L where id=%L$q$, gen_random_uuid(), a));
  perform pg_temp.t('62 A reads B''s profile (expect 0)', a, 'authenticated', format($q$select count(*)::text from public.profiles where id=%L$q$, b));

  perform pg_temp.t('63 A edits own public assistant (expect 1)', a, 'authenticated', format($q$with u as (update public.assistants set name='Maths Guide 2' where id=%L returning 1) select count(*)::text from u$q$, aid));
  perform pg_temp.t('64 listing shows the edit at once (expect Maths Guide 2)', null, 'anon', 'select name from public.public_listings limit 1');

  perform pg_temp.t('65 A unpublishes (expect null = ok)', a, 'authenticated', format('select public.unpublish_assistant(%L)::text', aid));
  perform pg_temp.t('66 listing gone (expect 0)', null, 'anon', 'select count(*)::text from public.public_listings');
  perform pg_temp.t('67 B chat with unpublished (expect false)', b, 'authenticated', format('select public.can_chat_with(%L)::text', aid));
  perform pg_temp.t('68 B new conversation refused (expect ERR 42501)', b, 'authenticated', format($q$insert into public.conversations (assistant_id, owner_id, title) values (%L,%L,'x') returning id::text$q$, aid, b));
  perform pg_temp.t('69 server refuses new message (expect ERR NX003)', null, 'service_role', format($q$select public.server_store_user_message(%L,%L,'still there?')::text$q$, b, cid));
  perform pg_temp.t('70 B can still read old thread (expect 2)', b, 'authenticated', format($q$select count(*)::text from public.messages where conversation_id=%L$q$, cid));
  perform pg_temp.t('71 B save still exists (expect 1)', b, 'authenticated', 'select count(*)::text from public.saves');

  -- rate limit: 20 message events in the last minute
  insert into public.usage_events (user_id, kind, chars) select b, 'message', 1 from generate_series(1, 20);
  perform pg_temp.t('72 A republishes (expect null)', a, 'authenticated', format($q$select public.publish_assistant(%L,'Learning','Ada',true)::text$q$, aid));
  perform pg_temp.t('73 20 messages a minute reached (expect ERR NX002)', null, 'service_role', format($q$select public.server_store_user_message(%L,%L,'too fast')::text$q$, b, cid));

  -- limit of 50 Nexorans
  insert into public.assistants (owner_id,name,description,role,purpose,expertise,personality,reply_length,reply_format,capabilities,instructions)
    select b, 'Bulk ' || g, 'd','r','p','{}','{calm}','balanced','plain','{explain}','Be a patient maths tutor for students.' from generate_series(1, 50) g;
  perform pg_temp.t('74 51st Nexoran refused (expect ERR NX001)', b, 'authenticated', format($q$insert into public.assistants (owner_id,name,description,role,purpose,expertise,personality,reply_length,reply_format,capabilities,instructions) values (%L,'One too many','d','r','p','{}','{calm}','balanced','plain','{explain}','Be a patient maths tutor for students.') returning id::text$q$, b));

  -- invalid data is refused by the database itself
  perform pg_temp.t('75 name of only spaces (expect ERR 23514)', a, 'authenticated', format($q$insert into public.assistants (owner_id,name,description,role,purpose,expertise,personality,reply_length,reply_format,capabilities,instructions) values (%L,'   ','d','r','p','{}','{calm}','balanced','plain','{explain}','Be a patient maths tutor for students.')$q$, a));
  perform pg_temp.t('76 four tones (expect ERR 23514)', a, 'authenticated', format($q$insert into public.assistants (owner_id,name,description,role,purpose,expertise,personality,reply_length,reply_format,capabilities,instructions) values (%L,'Okay name','d','r','p','{}','{calm,direct,formal,playful}','balanced','plain','{explain}','Be a patient maths tutor for students.')$q$, a));

  -- deleting an account removes what it owns
  delete from auth.users where id = a;
  perform pg_temp.t('77 A''s profile and assistants are gone (expect 0)', null, 'service_role', format('select (select count(*) from public.profiles where id=%L)::text || (select count(*) from public.assistants where owner_id=%L)::text', a, a));
  perform pg_temp.t('78 B''s own data stays (expect 1 conversation)', b, 'authenticated', 'select count(*)::text from public.conversations');
  perform pg_temp.t('79 B''s save is now unavailable (public listings 0)', null, 'anon', 'select count(*)::text from public.public_listings');

  report := current_setting('nx.out', true);
  raise exception E'RLS-CHECK-REPORT\n%', report;
end;
$$;
