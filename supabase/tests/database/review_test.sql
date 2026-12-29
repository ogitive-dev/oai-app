-- V3-02: reviews are invisible to kids and read-only for recipients; recipients read
-- kid conversations only; the retention and pending queries pick exactly the right rows.
-- Rolled back; independent of seed.sql.
begin;

create extension if not exists pgtap with schema extensions;

select no_plan();

insert into auth.users (id, email) values
  ('f6000000-0000-4000-8000-000000000001', 'kid@review.test'),
  ('f6000000-0000-4000-8000-000000000002', 'parent@review.test'),
  ('f6000000-0000-4000-8000-000000000003', 'other@review.test'),
  ('f6000000-0000-4000-8000-000000000004', 'plain@review.test');
insert into oai.profiles (id, email, display_name, role, monthly_plan) values
  ('f6000000-0000-4000-8000-000000000001', 'kid@review.test', 'Kid', 'kid', 1),
  ('f6000000-0000-4000-8000-000000000002', 'parent@review.test', 'Parent', 'admin', 1),
  ('f6000000-0000-4000-8000-000000000003', 'other@review.test', 'Other', 'adult', 1),
  ('f6000000-0000-4000-8000-000000000004', 'plain@review.test', 'Plain', 'adult', 1);

select is(
  (select review_enabled from oai.profiles where email = 'kid@review.test'), true,
  'a new kid profile is reviewed'
);
select is(
  (select array_agg(review_enabled) from oai.profiles where role <> 'kid' and email like '%@review.test'),
  array[false, false, false], 'adults are not'
);
select throws_ok(
  $$ update oai.profiles set review_recipient = true where email = 'kid@review.test' $$,
  '23514', null, 'a kid cannot be a recipient'
);

update oai.profiles set review_recipient = true where email = 'parent@review.test';

-- Kid conversation (one old, one hidden) and an adult conversation.
insert into oai.threads (id, owner_id, created_at, updated_at, deleted_at) values
  ('f6100000-0000-4000-8000-000000000001', 'f6000000-0000-4000-8000-000000000001', now(), now(), null),
  ('f6100000-0000-4000-8000-000000000002', 'f6000000-0000-4000-8000-000000000001', now() - interval '400 days', now() - interval '400 days', now() - interval '399 days'),
  ('f6100000-0000-4000-8000-000000000003', 'f6000000-0000-4000-8000-000000000001', now() - interval '500 days', now() - interval '500 days', null),
  ('f6100000-0000-4000-8000-000000000004', 'f6000000-0000-4000-8000-000000000003', now() - interval '500 days', now() - interval '500 days', null);
insert into oai.messages (id, thread_id, role, content, image_path, created_at) values
  ('f6200000-0000-4000-8000-000000000001', 'f6100000-0000-4000-8000-000000000001', 'user', 'new question', null, now()),
  ('f6200000-0000-4000-8000-000000000002', 'f6100000-0000-4000-8000-000000000001', 'assistant', 'answer', null, now()),
  ('f6200000-0000-4000-8000-000000000003', 'f6100000-0000-4000-8000-000000000002', 'user', 'old hidden', null, now() - interval '400 days'),
  -- A thread whose last message is just inside 12 months is kept.
  ('f6200000-0000-4000-8000-000000000004', 'f6100000-0000-4000-8000-000000000003', 'user', 'old one', null, now() - interval '500 days'),
  ('f6200000-0000-4000-8000-000000000005', 'f6100000-0000-4000-8000-000000000003', 'assistant', 'picture', 'kid/p.webp', now() - interval '300 days'),
  ('f6200000-0000-4000-8000-000000000006', 'f6100000-0000-4000-8000-000000000004', 'user', 'adult old', null, now() - interval '500 days');

-- Pending: only the kid's user messages without a review.
select is(
  (select array_agg(message_id order by message_id) from oai.unreviewed_kid_messages(1000) where message_id::text like 'f62%'),
  array['f6200000-0000-4000-8000-000000000001', 'f6200000-0000-4000-8000-000000000003', 'f6200000-0000-4000-8000-000000000004']::uuid[],
  'only kid user messages are pending: not the assistant, not the adult'
);

insert into oai.reviews (message_id, profile_id, thread_id, category, topic, reason, model) values
  ('f6200000-0000-4000-8000-000000000001', 'f6000000-0000-4000-8000-000000000001', 'f6100000-0000-4000-8000-000000000001', 'danger', 'other', '{"sr-Latn": "Opasno."}', 'gpt-4.1-mini');

select is(
  (select urgent from oai.reviews where category = 'danger'), true, 'danger is urgent'
);
select throws_ok(
  $$ insert into oai.reviews (message_id, profile_id, thread_id, category, topic, model)
     values ('f6200000-0000-4000-8000-000000000001', 'f6000000-0000-4000-8000-000000000001', 'f6100000-0000-4000-8000-000000000001', 'ok', 'other', 'm') $$,
  '23505', null, 'a second review of the same message is a duplicate'
);
select throws_ok(
  $$ insert into oai.reviews (message_id, profile_id, thread_id, category, topic, reason, model)
     values ('f6200000-0000-4000-8000-000000000003', 'f6000000-0000-4000-8000-000000000001', 'f6100000-0000-4000-8000-000000000002', 'ok', 'other', '{"tr": "x"}', 'm') $$,
  '23514', null, 'ok has no reason'
);
select throws_ok(
  format($$ insert into oai.reviews (message_id, profile_id, thread_id, category, topic, reason, model)
     values ('f6200000-0000-4000-8000-000000000003', 'f6000000-0000-4000-8000-000000000001', 'f6100000-0000-4000-8000-000000000002', 'bullying', 'other', %L, 'm') $$,
     jsonb_build_object('tr', repeat('x', 141))::text),
  '23514', null, 'a reason is at most 140 characters'
);
select is(
  (select array_agg(message_id order by message_id) from oai.unreviewed_kid_messages(1000) where message_id::text like 'f62%'),
  array['f6200000-0000-4000-8000-000000000003', 'f6200000-0000-4000-8000-000000000004']::uuid[],
  'a reviewed message is no longer pending'
);

-- A refusal of the provider's filter (#83) is its own category, announced as urgent.
savepoint refused;
insert into oai.reviews (message_id, profile_id, thread_id, category, topic, model) values
  ('f6200000-0000-4000-8000-000000000003', 'f6000000-0000-4000-8000-000000000001', 'f6100000-0000-4000-8000-000000000002', 'refused', 'other', 'm');
select is(
  (select urgent from oai.reviews where category = 'refused'), true, 'refused is urgent'
);
select is(
  (select array_agg(message_id) from oai.unreviewed_kid_messages(1) where message_id::text like 'f62%' ),
  array['f6200000-0000-4000-8000-000000000004']::uuid[],
  'a refused message leaves the queue'
);
rollback to savepoint refused;

-- Retention: kid threads whose last message is older than 12 months.
select is(
  (select array_agg(thread_id order by thread_id) from oai.expired_kid_threads(now() - interval '12 months', 10)),
  array['f6100000-0000-4000-8000-000000000002']::uuid[],
  'only the old kid thread expires: not the recent, not the one with a newer picture, not the adult''s'
);
select is(
  (select image_paths from oai.expired_kid_threads(now() - interval '200 days', 10) where thread_id = 'f6100000-0000-4000-8000-000000000003'),
  array['kid/p.webp'], 'its pictures are listed for Storage'
);

-- Who reads what ------------------------------------------------------------------

set local role authenticated;

select set_config('request.jwt.claims', '{"sub": "f6000000-0000-4000-8000-000000000001", "role": "authenticated"}', true);
select is((select count(*) from oai.reviews), 0::bigint, 'a kid cannot read reviews');

select set_config('request.jwt.claims', '{"sub": "f6000000-0000-4000-8000-000000000004", "role": "authenticated"}', true);
select is((select count(*) from oai.reviews), 0::bigint, 'a parent without review_recipient cannot read reviews');
select is((select count(*) from oai.messages), 0::bigint, 'and no conversation either');

select set_config('request.jwt.claims', '{"sub": "f6000000-0000-4000-8000-000000000002", "role": "authenticated"}', true);
select is((select count(*) from oai.reviews), 1::bigint, 'a recipient reads reviews');
select is(
  (select count(*) from oai.threads where owner_id = 'f6000000-0000-4000-8000-000000000001'), 3::bigint,
  'a recipient sees the kid''s threads, the hidden one included'
);
select is(
  (select count(*) from oai.messages where thread_id = 'f6100000-0000-4000-8000-000000000002'), 1::bigint,
  'and the messages of the hidden one'
);
select is(
  (select count(*) from oai.threads where owner_id = 'f6000000-0000-4000-8000-000000000003'), 0::bigint,
  'but not another adult''s conversations'
);
select throws_ok(
  $$ insert into oai.reviews (message_id, profile_id, thread_id, category, topic, model)
     values ('f6200000-0000-4000-8000-000000000003', 'f6000000-0000-4000-8000-000000000001', 'f6100000-0000-4000-8000-000000000002', 'ok', 'other', 'm') $$,
  '42501', null, 'a recipient cannot insert reviews'
);
select throws_ok($$ update oai.reviews set category = 'ok' $$, '42501', null, 'cannot update');
select throws_ok($$ delete from oai.reviews $$, '42501', null, 'cannot delete');
select throws_ok(
  $$ update oai.profiles set review_recipient = false $$, '42501', null,
  'a member cannot change review flags'
);
select throws_ok($$ select * from oai.unreviewed_kid_messages(1) $$, '42501', null, 'the pending query is service_role only');

select * from finish();
rollback;
