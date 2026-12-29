-- V3-03 (D-049, D-054): weekly summary per child for the parents.
-- A summary holds only counts, never a message, a reason or a category per message.
-- It is computed in SQL from oai.reviews and oai.messages, without a model, by
-- oai-review (service_role). A recipient reads it; a kid reads nothing.

create table oai.summaries (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references oai.profiles (id) on delete cascade,
  period_start timestamptz not null,
  period_end timestamptz not null,
  -- The kid's questions in the period, reviewed or not.
  questions integer not null check (questions >= 0),
  flagged integer not null check (flagged >= 0),
  urgent integer not null check (urgent >= 0),
  -- Questions that had no review yet when the summary was made.
  unreviewed integer not null check (unreviewed >= 0),
  -- { "<topic>": n } over the reviewed questions; { "<category>": n } without "ok".
  topics jsonb not null,
  categories jsonb not null,
  -- The 7 days before the period, counted the same way: { questions, flagged, topics }.
  previous jsonb not null,
  -- Set once the weekly push went out, so a second call never sends it again.
  notified_at timestamptz,
  created_at timestamptz not null default now(),
  check (period_end > period_start),
  -- One summary per child and period: a second call cannot duplicate it.
  unique (profile_id, period_start)
);

create index summaries_profile_period_idx on oai.summaries (profile_id, period_start desc);

-- The grants of init_oai gave every role everything; writing stays with service_role.
alter table oai.summaries enable row level security;
revoke insert, update, delete, truncate on oai.summaries from anon, authenticated;

-- No policy for anyone else: a kid, or a parent without review_recipient, reads nothing.
create policy summaries_select_recipient on oai.summaries
for select to authenticated
using (oai.can_review(profile_id));

-- Counts of one child's questions in [p_start, p_end) (service_role only) -----------

create function oai.period_stats(p_profile uuid, p_start timestamptz, p_end timestamptz)
returns jsonb
language sql
stable
set search_path = ''
as $$
  with asked as (
    select m.id, r.category, r.topic, r.urgent
    from oai.messages m
    join oai.threads t on t.id = m.thread_id
    left join oai.reviews r on r.message_id = m.id
    where t.owner_id = p_profile
      and m.role = 'user'
      and btrim(m.content) <> ''
      and m.created_at >= p_start
      and m.created_at < p_end
  )
  select jsonb_build_object(
    'questions', count(*),
    'unreviewed', count(*) filter (where category is null),
    'flagged', count(*) filter (where category <> 'ok'),
    'urgent', count(*) filter (where urgent),
    'topics', coalesce((
      select jsonb_object_agg(topic, n)
      from (select topic, count(*) as n from asked where topic is not null group by topic) x
    ), '{}'::jsonb),
    'categories', coalesce((
      select jsonb_object_agg(category, n)
      from (
        select category, count(*) as n from asked
        where category is not null and category <> 'ok' group by category
      ) x
    ), '{}'::jsonb)
  )
  from asked;
$$;

-- Makes the summaries of the 7 days that end on the Belgrade 19:00 of p_now's day,
-- for every active, reviewed kid. A period that has a summary is left alone, so a
-- second call returns no rows. Wall-clock arithmetic keeps 19:00 across the change
-- to summer time.
create function oai.build_weekly_summaries(p_now timestamptz)
returns setof oai.summaries
language plpgsql
set search_path = ''
as $$
declare
  v_day timestamp := date_trunc('day', p_now at time zone 'Europe/Belgrade');
  v_end timestamptz := (v_day + interval '19 hours') at time zone 'Europe/Belgrade';
  v_start timestamptz := ((v_day - interval '7 days') + interval '19 hours') at time zone 'Europe/Belgrade';
  v_before timestamptz := ((v_day - interval '14 days') + interval '19 hours') at time zone 'Europe/Belgrade';
begin
  return query
  with made as (
    insert into oai.summaries (
      profile_id, period_start, period_end,
      questions, flagged, urgent, unreviewed, topics, categories, previous
    )
    select
      k.id, v_start, v_end,
      (s ->> 'questions')::integer, (s ->> 'flagged')::integer,
      (s ->> 'urgent')::integer, (s ->> 'unreviewed')::integer,
      s -> 'topics', s -> 'categories',
      jsonb_build_object(
        'questions', (p ->> 'questions')::integer,
        'flagged', (p ->> 'flagged')::integer,
        'topics', p -> 'topics'
      )
    from oai.profiles k
    cross join lateral (select oai.period_stats(k.id, v_start, v_end) as s) cur
    cross join lateral (select oai.period_stats(k.id, v_before, v_start) as p) prev
    where k.role = 'kid' and k.active and k.review_enabled
    on conflict (profile_id, period_start) do nothing
    returning *
  )
  select * from made;
end;
$$;

-- Summaries older than p_before are removed by the nightly retention (24 months).
create function oai.delete_old_summaries(p_before timestamptz)
returns integer
language sql
set search_path = ''
as $$
  with gone as (
    delete from oai.summaries where period_end < p_before returning 1
  )
  select count(*)::integer from gone;
$$;

-- What the screen reads -------------------------------------------------------------

-- The kids a recipient can read about, by name (a parent cannot read other profiles).
create function oai.review_children()
returns table (id uuid, display_name text)
language sql
stable
security definer
set search_path = ''
as $$
  select k.id, k.display_name
  from oai.profiles k
  where k.role = 'kid' and k.active and k.review_enabled and oai.can_review(k.id)
  order by k.display_name, k.id;
$$;

-- The flagged questions of one child in a period, newest first. Invoker rights: the
-- recipient policies of V3-02 decide what is visible. Never returns message text.
create function oai.flagged_messages(p_child uuid, p_start timestamptz, p_end timestamptz)
returns table (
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
  select r.id, r.message_id, r.thread_id, t.title, t.deleted_at is not null,
    r.category, r.urgent, r.reason, m.created_at
  from oai.reviews r
  join oai.messages m on m.id = r.message_id
  join oai.threads t on t.id = r.thread_id
  where r.profile_id = p_child
    and r.category <> 'ok'
    and m.created_at >= p_start
    and m.created_at < p_end
  order by r.urgent desc, m.created_at desc;
$$;

revoke all on function oai.period_stats(uuid, timestamptz, timestamptz) from public, anon, authenticated;
revoke all on function oai.build_weekly_summaries(timestamptz) from public, anon, authenticated;
revoke all on function oai.delete_old_summaries(timestamptz) from public, anon, authenticated;
revoke all on function oai.review_children() from public, anon;
revoke all on function oai.flagged_messages(uuid, timestamptz, timestamptz) from public, anon;
grant execute on function oai.period_stats(uuid, timestamptz, timestamptz) to service_role;
grant execute on function oai.build_weekly_summaries(timestamptz) to service_role;
grant execute on function oai.delete_old_summaries(timestamptz) to service_role;
grant execute on function oai.review_children() to authenticated;
grant execute on function oai.flagged_messages(uuid, timestamptz, timestamptz) to authenticated;
