-- Evaluate auth.uid() once per statement instead of once per row.
-- ALTER POLICY keeps each policy's command and roles; only the expressions change.
alter policy assistants_delete_own on public.assistants using (owner_id = (select auth.uid()));
alter policy assistants_insert_own on public.assistants with check (owner_id = (select auth.uid()));
alter policy assistants_select_own on public.assistants using (owner_id = (select auth.uid()));
alter policy assistants_update_own on public.assistants using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));

alter policy conversations_delete_own on public.conversations using (owner_id = (select auth.uid()));
alter policy conversations_insert_own on public.conversations with check ((owner_id = (select auth.uid())) and can_chat_with(assistant_id));
alter policy conversations_select_own on public.conversations using (owner_id = (select auth.uid()));
alter policy conversations_update_own on public.conversations using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));

alter policy messages_select_own on public.messages using (exists (select 1 from public.conversations c where c.id = messages.conversation_id and c.owner_id = (select auth.uid())));

alter policy profiles_select_own on public.profiles using (id = (select auth.uid()));
alter policy profiles_update_own on public.profiles using (id = (select auth.uid())) with check (id = (select auth.uid()));

alter policy saves_select_own on public.saves using (user_id = (select auth.uid()));
alter policy usage_select_own on public.usage_events using (user_id = (select auth.uid()));

-- Cover the foreign keys on reports.
create index if not exists reports_assistant_id_idx on public.reports (assistant_id);
create index if not exists reports_user_id_idx on public.reports (user_id);
