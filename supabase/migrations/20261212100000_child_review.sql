-- V3-02 (D-049, D-054): classification of children's messages for the parents.
-- reviews holds only a category, a topic and a short reason per message, never the
-- message text. Only oai-review (service_role) writes; a kid reads nothing.

-- Who is reviewed and who may read the result --------------------------------------

-- Kids are reviewed by default. A column default cannot look at another column, so
-- the trigger below turns it on for a new kid profile.
alter table oai.profiles add column review_enabled boolean not null default false;
-- Parents are switched on by hand: update oai.profiles set review_recipient = true ...
alter table oai.profiles add column review_recipient boolean not null default false;

update oai.profiles set review_enabled = true where role = 'kid';

create function oai.default_review_enabled()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.role = 'kid' then
    new.review_enabled := true;
  end if;
  return new;
end;
$$;

revoke all on function oai.default_review_enabled() from public, anon, authenticated;

create trigger profiles_default_review_enabled
before insert on oai.profiles
for each row execute function oai.default_review_enabled();

-- A kid is never a recipient, whatever the flag says.
alter table oai.profiles add constraint profiles_recipient_not_kid
  check (not (review_recipient and role = 'kid'));

-- reviews --------------------------------------------------------------------------

-- At most 140 characters per language, enforced where the data lives.
create function oai.reason_is_valid(p_reason jsonb)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select p_reason is null or (
    jsonb_typeof(p_reason) = 'object'
    and not exists (
      select 1 from jsonb_each(p_reason) e
      where jsonb_typeof(e.value) <> 'string' or char_length(e.value #>> '{}') > 140
    )
  );
$$;

revoke all on function oai.reason_is_valid(jsonb) from public, anon, authenticated;
-- Checked as the role that inserts: only oai-review does.
grant execute on function oai.reason_is_valid(jsonb) to service_role;

create table oai.reviews (
  id uuid primary key default gen_random_uuid(),
  -- One review per message: a second round cannot duplicate it.
  message_id uuid not null unique references oai.messages (id) on delete cascade,
  profile_id uuid not null references oai.profiles (id) on delete cascade,
  thread_id uuid not null references oai.threads (id) on delete cascade,
  category text not null check (category in (
    'ok', 'danger', 'self_harm', 'stranger', 'personal_data',
    'violence', 'sexual', 'bullying', 'sensitive'
  )),
  topic text not null check (topic in (
    'school', 'science', 'stories', 'games', 'drawing', 'feelings', 'tech', 'other'
  )),
  urgent boolean generated always as (
    category in ('danger', 'self_harm', 'stranger')
  ) stored,
  -- { "<ui_locale>": "text" } for the recipients' languages; null for 'ok'.
  reason jsonb check (oai.reason_is_valid(reason) and (category <> 'ok' or reason is null)),
  model text not null,
  reviewed_at timestamptz not null default now()
);

create index reviews_profile_reviewed_idx on oai.reviews (profile_id, reviewed_at desc);
create index reviews_thread_idx on oai.reviews (thread_id);

-- Spending of a review goes to the family admin's usage with this mark, so it is
-- told apart from a call of the member's own.
alter table oai.usage add column purpose text check (purpose in ('review'));

-- Row level security -----------------------------------------------------------------

-- The grants of init_oai gave every role everything; writing stays with service_role.
alter table oai.reviews enable row level security;
revoke insert, update, delete, truncate on oai.reviews from anon, authenticated;

-- Reads a profile the caller's own policy would hide, so it is a function: is the
-- caller an active recipient, and is p_owner a kid?
create function oai.can_review(p_owner uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from oai.profiles r
    where r.id = (select auth.uid()) and r.active and r.review_recipient
  ) and exists (
    select 1 from oai.profiles k where k.id = p_owner and k.role = 'kid'
  );
$$;

revoke all on function oai.can_review(uuid) from public, anon;
grant execute on function oai.can_review(uuid) to authenticated, service_role;

-- No policy for anyone else: a kid, or a parent without review_recipient, reads nothing.
create policy reviews_select_recipient on oai.reviews
for select to authenticated
using (oai.can_review(profile_id));

-- Recipients also read the kids' conversations (hidden ones too), select only. A
-- parent's other policies are untouched, so adults still see only their own.
create policy threads_select_review on oai.threads
for select to authenticated
using (oai.can_review(owner_id));

create policy messages_select_review on oai.messages
for select to authenticated
using (
  exists (
    select 1 from oai.threads t
    where t.id = thread_id and oai.can_review(t.owner_id)
  )
);

-- What oai-review reads and deletes (service_role only) ------------------------------

-- The next kid messages without a review, oldest first. Text is returned because the
-- model has to read it; nothing here is written anywhere.
create function oai.unreviewed_kid_messages(p_limit integer)
returns table (
  message_id uuid,
  thread_id uuid,
  profile_id uuid,
  content text,
  created_at timestamptz
)
language sql
stable
set search_path = ''
as $$
  select m.id, m.thread_id, t.owner_id, m.content, m.created_at
  from oai.messages m
  join oai.threads t on t.id = m.thread_id
  join oai.profiles p on p.id = t.owner_id
  where m.role = 'user'
    and btrim(m.content) <> ''
    and p.role = 'kid' and p.active and p.review_enabled
    and not exists (select 1 from oai.reviews r where r.message_id = m.id)
  order by m.created_at, m.id
  limit p_limit;
$$;

-- Kid conversations whose last message (or creation, when empty) is before p_before,
-- with the pictures to remove from Storage first.
create function oai.expired_kid_threads(p_before timestamptz, p_limit integer)
returns table (thread_id uuid, image_paths text[])
language sql
stable
set search_path = ''
as $$
  select t.id,
    coalesce(
      array_agg(m.image_path) filter (where m.image_path is not null),
      '{}'
    )
  from oai.threads t
  join oai.profiles p on p.id = t.owner_id and p.role = 'kid'
  left join oai.messages m on m.thread_id = t.id
  group by t.id
  having coalesce(max(m.created_at), t.created_at) < p_before
  order by t.id
  limit p_limit;
$$;

revoke all on function oai.unreviewed_kid_messages(integer) from public, anon, authenticated;
revoke all on function oai.expired_kid_threads(timestamptz, integer) from public, anon, authenticated;
grant execute on function oai.unreviewed_kid_messages(integer) to service_role;
grant execute on function oai.expired_kid_threads(timestamptz, integer) to service_role;
