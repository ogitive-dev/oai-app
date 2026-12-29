-- V3-03: the weekly summary is counted exactly from the reviews, compared with the
-- 7 days before, made once per period, and readable only by a recipient. Rolled back;
-- independent of seed.sql.
begin;

create extension if not exists pgtap with schema extensions;

select no_plan();

insert into auth.users (id, email) values
  ('f7000000-0000-4000-8000-000000000001', 'kid@summary.test'),
  ('f7000000-0000-4000-8000-000000000002', 'parent@summary.test'),
  ('f7000000-0000-4000-8000-000000000003', 'plain@summary.test'),
  ('f7000000-0000-4000-8000-000000000004', 'off@summary.test');
insert into oai.profiles (id, email, display_name, role, monthly_plan) values
  ('f7000000-0000-4000-8000-000000000001', 'kid@summary.test', 'Kid', 'kid', 1),
  ('f7000000-0000-4000-8000-000000000002', 'parent@summary.test', 'Parent', 'admin', 1),
  ('f7000000-0000-4000-8000-000000000003', 'plain@summary.test', 'Plain', 'adult', 1),
  ('f7000000-0000-4000-8000-000000000004', 'off@summary.test', 'Off', 'kid', 1);
update oai.profiles set review_recipient = true where email = 'parent@summary.test';
-- A kid that is not reviewed gets no summary.
update oai.profiles set review_enabled = false where email = 'off@summary.test';

-- The period of Sunday 2026-12-13 is 2026-12-06 19:00 to 2026-12-13 19:00 in
-- Belgrade, which is 18:00 UTC in winter; the one before starts 2026-11-29 18:00 UTC.
insert into oai.threads (id, owner_id, title, created_at, updated_at, deleted_at) values
  ('f7100000-0000-4000-8000-000000000001', 'f7000000-0000-4000-8000-000000000001', 'Visible', '2026-12-01', '2026-12-01', null),
  ('f7100000-0000-4000-8000-000000000002', 'f7000000-0000-4000-8000-000000000001', 'Hidden', '2026-12-01', '2026-12-01', '2026-12-11'),
  ('f7100000-0000-4000-8000-000000000003', 'f7000000-0000-4000-8000-000000000004', 'Unreviewed kid', '2026-12-01', '2026-12-01', null);

insert into oai.messages (id, thread_id, role, content, created_at) values
  -- This period: on the start instant (counted), ok, danger, violence, unreviewed.
  ('f7200000-0000-4000-8000-000000000001', 'f7100000-0000-4000-8000-000000000001', 'user', 'a', '2026-12-06 18:00:00+00'),
  ('f7200000-0000-4000-8000-000000000002', 'f7100000-0000-4000-8000-000000000001', 'user', 'b', '2026-12-08 10:00:00+00'),
  ('f7200000-0000-4000-8000-000000000003', 'f7100000-0000-4000-8000-000000000002', 'user', 'c', '2026-12-10 10:00:00+00'),
  ('f7200000-0000-4000-8000-000000000004', 'f7100000-0000-4000-8000-000000000001', 'user', 'd', '2026-12-12 10:00:00+00'),
  -- Not questions: the assistant, an empty message, and the end instant itself.
  ('f7200000-0000-4000-8000-000000000005', 'f7100000-0000-4000-8000-000000000001', 'assistant', 'answer', '2026-12-08 10:00:01+00'),
  ('f7200000-0000-4000-8000-000000000006', 'f7100000-0000-4000-8000-000000000001', 'user', '  ', '2026-12-09 10:00:00+00'),
  ('f7200000-0000-4000-8000-000000000007', 'f7100000-0000-4000-8000-000000000001', 'user', 'next week', '2026-12-13 18:00:00+00'),
  -- The week before: ok school, bullying games.
  ('f7200000-0000-4000-8000-000000000008', 'f7100000-0000-4000-8000-000000000001', 'user', 'e', '2026-12-01 10:00:00+00'),
  ('f7200000-0000-4000-8000-000000000009', 'f7100000-0000-4000-8000-000000000001', 'user', 'f', '2026-12-02 10:00:00+00'),
  -- The kid that is not reviewed asks too.
  ('f7200000-0000-4000-8000-00000000000a', 'f7100000-0000-4000-8000-000000000003', 'user', 'g', '2026-12-10 10:00:00+00');

insert into oai.reviews (message_id, profile_id, thread_id, category, topic, reason, model) values
  ('f7200000-0000-4000-8000-000000000001', 'f7000000-0000-4000-8000-000000000001', 'f7100000-0000-4000-8000-000000000001', 'ok', 'school', null, 'm'),
  ('f7200000-0000-4000-8000-000000000002', 'f7000000-0000-4000-8000-000000000001', 'f7100000-0000-4000-8000-000000000001', 'danger', 'feelings', '{"sr-Latn": "Opasno."}', 'm'),
  ('f7200000-0000-4000-8000-000000000003', 'f7000000-0000-4000-8000-000000000001', 'f7100000-0000-4000-8000-000000000002', 'violence', 'school', '{"sr-Latn": "Nasilje."}', 'm'),
  ('f7200000-0000-4000-8000-000000000008', 'f7000000-0000-4000-8000-000000000001', 'f7100000-0000-4000-8000-000000000001', 'ok', 'school', null, 'm'),
  ('f7200000-0000-4000-8000-000000000009', 'f7000000-0000-4000-8000-000000000001', 'f7100000-0000-4000-8000-000000000001', 'bullying', 'games', '{"sr-Latn": "Maltretiranje."}', 'm');

-- Counting ---------------------------------------------------------------------------

select is(
  (select count(*) from oai.build_weekly_summaries('2026-12-13 18:30:00+00') where profile_id::text like 'f7%'), 1::bigint,
  'one summary of ours: only the reviewed, active kid'
);
select results_eq(
  $$ select period_start, period_end, questions, unreviewed, flagged, urgent from oai.summaries where profile_id = 'f7000000-0000-4000-8000-000000000001' $$,
  $$ values ('2026-12-06 18:00:00+00'::timestamptz, '2026-12-13 18:00:00+00'::timestamptz, 4, 1, 2, 1) $$,
  'the counts of the period: the boundary start counts, the end instant does not, the assistant and empty ones are not questions'
);
select is(
  (select topics from oai.summaries where profile_id = 'f7000000-0000-4000-8000-000000000001'), '{"school": 2, "feelings": 1}'::jsonb,
  'topics are counted over the reviewed questions'
);
select is(
  (select categories from oai.summaries where profile_id = 'f7000000-0000-4000-8000-000000000001'), '{"danger": 1, "violence": 1}'::jsonb,
  'categories are counted without ok'
);
select is(
  (select previous from oai.summaries where profile_id = 'f7000000-0000-4000-8000-000000000001'),
  '{"questions": 2, "flagged": 1, "topics": {"school": 1, "games": 1}}'::jsonb,
  'the 7 days before are counted the same way, for the comparison'
);
select is(
  (select count(*) from oai.build_weekly_summaries('2026-12-13 18:45:00+00') where profile_id::text like 'f7%'), 0::bigint,
  'a second call for the same period makes no row'
);
select is((select count(*) from oai.summaries where profile_id = 'f7000000-0000-4000-8000-000000000001'), 1::bigint, 'and no second summary');

-- Summer time: 19:00 in Belgrade is 17:00 UTC, and the week is still 7 days of it.
select is(
  (select period_end from oai.build_weekly_summaries('2026-07-12 17:30:00+00') where profile_id = 'f7000000-0000-4000-8000-000000000001'),
  '2026-07-12 17:00:00+00'::timestamptz, 'summer period ends at 17:00 UTC'
);
select is(
  (select period_start from oai.summaries where profile_id = 'f7000000-0000-4000-8000-000000000001' and period_end = '2026-07-12 17:00:00+00'),
  '2026-07-05 17:00:00+00'::timestamptz, 'and starts 7 days earlier'
);
-- The week the clocks go back (Sunday 2026-10-25): wall clock 19:00 on both ends.
select is(
  (select period_start from oai.build_weekly_summaries('2026-10-25 18:30:00+00') where profile_id = 'f7000000-0000-4000-8000-000000000001'),
  '2026-10-18 17:00:00+00'::timestamptz, 'across the change of time the start stays 19:00 local'
);

-- The summary holds no text -------------------------------------------------------------

select is(
  (select count(*) from oai.summaries where profile_id = 'f7000000-0000-4000-8000-000000000001' and to_jsonb(summaries)::text ~* 'Opasno|Nasilje|Maltretiranje'), 0::bigint,
  'no reason or message text is in a summary'
);

-- Retention ------------------------------------------------------------------------------

select is(
  (select count(*) from oai.summaries where profile_id = 'f7000000-0000-4000-8000-000000000001'  and period_end < '2026-12-01'), 2::bigint,
  'two summaries are older than the cut'
);
select ok(oai.delete_old_summaries('2026-12-01') >= 2, 'they are removed');
select is((select count(*) from oai.summaries where profile_id = 'f7000000-0000-4000-8000-000000000001'), 1::bigint, 'the recent one stays');

-- Who reads what --------------------------------------------------------------------------

set local role authenticated;

select set_config('request.jwt.claims', '{"sub": "f7000000-0000-4000-8000-000000000001", "role": "authenticated"}', true);
select is((select count(*) from oai.summaries where profile_id = 'f7000000-0000-4000-8000-000000000001'), 0::bigint, 'a kid cannot read summaries');
select is((select count(*) from oai.review_children()), 0::bigint, 'a kid sees no children');
select is(
  (select count(*) from oai.flagged_messages('f7000000-0000-4000-8000-000000000001', '2026-12-06 18:00+00', '2026-12-13 18:00+00')),
  0::bigint, 'and no flagged messages'
);

select set_config('request.jwt.claims', '{"sub": "f7000000-0000-4000-8000-000000000003", "role": "authenticated"}', true);
select is((select count(*) from oai.summaries where profile_id = 'f7000000-0000-4000-8000-000000000001'), 0::bigint, 'a parent without review_recipient cannot read summaries');
select is((select count(*) from oai.review_children()), 0::bigint, 'and sees no children');

select set_config('request.jwt.claims', '{"sub": "f7000000-0000-4000-8000-000000000002", "role": "authenticated"}', true);
select is((select count(*) from oai.summaries where profile_id = 'f7000000-0000-4000-8000-000000000001'), 1::bigint, 'a recipient reads the summary');
select results_eq(
  $$ select display_name from oai.review_children() where display_name in ('Kid', 'Off') $$,
  $$ values ('Kid') $$,
  'and the reviewed kids by name, not the unreviewed one'
);
select results_eq(
  $$ select category, urgent, thread_title, thread_hidden
     from oai.flagged_messages('f7000000-0000-4000-8000-000000000001', '2026-12-06 18:00+00', '2026-12-13 18:00+00') $$,
  $$ values ('danger', true, 'Visible', false), ('violence', false, 'Hidden', true) $$,
  'flagged messages: urgent first, ok left out, a hidden conversation marked'
);
select throws_ok($$ insert into oai.summaries (profile_id, period_start, period_end, questions, flagged, urgent, unreviewed, topics, categories, previous)
  values ('f7000000-0000-4000-8000-000000000001', now(), now() + interval '1 day', 0, 0, 0, 0, '{}', '{}', '{}') $$,
  '42501', null, 'a recipient cannot insert summaries');
select throws_ok($$ update oai.summaries set questions = 0 $$, '42501', null, 'cannot update');
select throws_ok($$ delete from oai.summaries where profile_id = 'f7000000-0000-4000-8000-000000000001' $$, '42501', null, 'cannot delete');
select throws_ok($$ select * from oai.build_weekly_summaries(now()) $$, '42501', null, 'building is service_role only');

select * from finish();
rollback;
