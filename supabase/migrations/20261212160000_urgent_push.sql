-- V3-04 (D-053, D-054): the urgent notification, in the app and as Web Push.
-- A recipient stores the push subscriptions of their own devices, oai-review marks
-- an urgent review once it was announced, and every recipient has their own
-- "read" state. No message text is stored or returned by anything here.

-- When the urgent push of a message went out: once per message.
alter table oai.reviews add column notified_at timestamptz;

create index reviews_urgent_unnotified_idx on oai.reviews (reviewed_at)
  where urgent and notified_at is null;

-- push_subscriptions -----------------------------------------------------------------

create table oai.push_subscriptions (
  -- The push service's address of one browser; oai-review posts to it.
  endpoint text primary key check (endpoint like 'https://%' and char_length(endpoint) <= 2000),
  profile_id uuid not null default auth.uid() references oai.profiles (id) on delete cascade,
  p256dh text not null check (char_length(p256dh) <= 200),
  auth text not null check (char_length(auth) <= 100),
  created_at timestamptz not null default now()
);

create index push_subscriptions_profile_idx on oai.push_subscriptions (profile_id);

-- The grants of init_oai gave every role everything.
alter table oai.push_subscriptions enable row level security;
revoke all on oai.push_subscriptions from anon;
revoke update, truncate on oai.push_subscriptions from authenticated;

-- A member adds, sees and removes only the own devices.
create policy push_subscriptions_select_own on oai.push_subscriptions
for select to authenticated
using (profile_id = (select auth.uid()));

create policy push_subscriptions_insert_own on oai.push_subscriptions
for insert to authenticated
-- profiles_select_own shows a member their row only while active.
with check (
  profile_id = (select auth.uid())
  and exists (select 1 from oai.profiles p where p.id = (select auth.uid()))
);

create policy push_subscriptions_delete_own on oai.push_subscriptions
for delete to authenticated
using (profile_id = (select auth.uid()));

-- review_reads -----------------------------------------------------------------------

create table oai.review_reads (
  profile_id uuid not null references oai.profiles (id) on delete cascade,
  review_id uuid not null references oai.reviews (id) on delete cascade,
  read_at timestamptz not null default now(),
  primary key (profile_id, review_id)
);

create index review_reads_review_idx on oai.review_reads (review_id);

alter table oai.review_reads enable row level security;
revoke all on oai.review_reads from anon;
revoke update, delete, truncate on oai.review_reads from authenticated;

create policy review_reads_select_own on oai.review_reads
for select to authenticated
using (profile_id = (select auth.uid()));

-- Only for a review the caller may read: the policy of reviews applies inside.
create policy review_reads_insert_own on oai.review_reads
for insert to authenticated
with check (
  profile_id = (select auth.uid())
  and exists (select 1 from oai.reviews r where r.id = review_id)
);

-- What the app calls -----------------------------------------------------------------

-- The urgent flags this recipient has not opened yet, newest first, for the counter,
-- the dot on a child's tab and the alert. Invoker rights: only a recipient reads
-- reviews.
create function oai.unread_urgent()
returns table (
  child_id uuid,
  review_id uuid,
  message_id uuid,
  thread_id uuid,
  thread_title text,
  thread_hidden boolean,
  category text,
  urgent boolean,
  reason jsonb,
  message_at timestamptz
)
language sql
stable
set search_path = ''
as $$
  select r.profile_id, r.id, r.message_id, r.thread_id, t.title, t.deleted_at is not null,
    r.category, r.urgent, r.reason, m.created_at
  from oai.reviews r
  join oai.messages m on m.id = r.message_id
  join oai.threads t on t.id = r.thread_id
  where r.urgent
    and r.profile_id in (select c.id from oai.review_children() c)
    and not exists (
      select 1 from oai.review_reads x
      where x.review_id = r.id and x.profile_id = (select auth.uid())
    )
  order by m.created_at desc;
$$;

-- Opening a conversation reads its urgent flags, for this recipient only.
create function oai.mark_thread_read(p_thread_id uuid)
returns void
language sql
set search_path = ''
as $$
  insert into oai.review_reads (profile_id, review_id)
  select (select auth.uid()), r.id
  from oai.reviews r
  where r.thread_id = p_thread_id and r.urgent
  on conflict do nothing;
$$;

revoke all on function oai.unread_urgent() from public, anon;
revoke all on function oai.mark_thread_read(uuid) from public, anon;
grant execute on function oai.unread_urgent() to authenticated;
grant execute on function oai.mark_thread_read(uuid) to authenticated;

-- The VAPID keys of Web Push --------------------------------------------------------

-- Stored by hand in Vault, never by a migration; only oai-review reads them.
create function oai.get_vapid_keys()
returns table (public_key text, private_key text)
language sql
stable
security definer
set search_path = ''
as $$
  select
    (select s.decrypted_secret from vault.decrypted_secrets s where s.name = 'oai_vapid_public'),
    (select s.decrypted_secret from vault.decrypted_secrets s where s.name = 'oai_vapid_private');
$$;

revoke all on function oai.get_vapid_keys() from public, anon, authenticated;
grant execute on function oai.get_vapid_keys() to service_role;
