-- Soft delete for kids (D-049): a kid "deleting" a conversation only hides it, so
-- a parent can still review it later. adult and admin keep deleting for good.
alter table oai.threads add column deleted_at timestamptz;

-- A hidden conversation (and, through the messages policy, its messages) is
-- invisible to its owner. Hiding goes through hide_thread() below: a plain UPDATE
-- would fail, because the new row must still pass the select policy.
drop policy threads_select_own on oai.threads;
create policy threads_select_own on oai.threads
for select to authenticated
using (
  owner_id = (select auth.uid())
  and deleted_at is null
  and exists (select 1 from oai.profiles p where p.id = owner_id and p.active)
);

-- Only adult and admin delete rows for good; a kid hides with deleted_at.
drop policy threads_delete_own on oai.threads;
create policy threads_delete_own on oai.threads
for delete to authenticated
using (
  owner_id = (select auth.uid())
  and deleted_at is null
  and exists (
    select 1 from oai.profiles p
    where p.id = owner_id and p.active and p.role in ('adult', 'admin')
  )
);

-- The only way for a member to set deleted_at; the caller is the owner by
-- auth.uid(), never by a parameter. Runs as postgres, so it bypasses the policy.
create function oai.hide_thread(p_thread_id uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  update oai.threads t
  set deleted_at = now()
  where t.id = p_thread_id
    and t.owner_id = (select auth.uid())
    and t.deleted_at is null
    and exists (select 1 from oai.profiles p where p.id = t.owner_id and p.active);
$$;

revoke all on function oai.hide_thread(uuid) from public, anon;
grant execute on function oai.hide_thread(uuid) to authenticated, service_role;

-- A member cannot write deleted_at directly, so nobody can bring a row back.
revoke update on oai.threads from authenticated;
grant update (title) on oai.threads to authenticated;

-- Messages: the thread subquery runs under the threads policy, so a hidden
-- conversation's messages disappear with it. Say it explicitly as well.
drop policy messages_select_own on oai.messages;
create policy messages_select_own on oai.messages
for select to authenticated
using (
  exists (
    select 1 from oai.threads t
    where t.id = thread_id
      and t.owner_id = (select auth.uid())
      and t.deleted_at is null
  )
);
