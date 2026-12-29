-- V3-04: push subscriptions belong to their member, the read state of an urgent flag
-- belongs to one recipient, and the VAPID keys are read only by service_role.
-- Rolled back; independent of seed.sql.
begin;

create extension if not exists pgtap with schema extensions;

select no_plan();

insert into auth.users (id, email) values
  ('f8000000-0000-4000-8000-000000000001', 'kid@push.test'),
  ('f8000000-0000-4000-8000-000000000002', 'dad@push.test'),
  ('f8000000-0000-4000-8000-000000000003', 'mom@push.test'),
  ('f8000000-0000-4000-8000-000000000004', 'plain@push.test'),
  ('f8000000-0000-4000-8000-000000000005', 'off@push.test');
insert into oai.profiles (id, email, display_name, role, monthly_plan, active) values
  ('f8000000-0000-4000-8000-000000000001', 'kid@push.test', 'Kid', 'kid', 1, true),
  ('f8000000-0000-4000-8000-000000000002', 'dad@push.test', 'Dad', 'admin', 1, true),
  ('f8000000-0000-4000-8000-000000000003', 'mom@push.test', 'Mom', 'adult', 1, true),
  ('f8000000-0000-4000-8000-000000000004', 'plain@push.test', 'Plain', 'adult', 1, true),
  ('f8000000-0000-4000-8000-000000000005', 'off@push.test', 'Off', 'adult', 1, false);
update oai.profiles set review_recipient = true where email in ('dad@push.test', 'mom@push.test');

insert into oai.threads (id, owner_id, title) values
  ('f8100000-0000-4000-8000-000000000001', 'f8000000-0000-4000-8000-000000000001', 'Stranger'),
  ('f8100000-0000-4000-8000-000000000002', 'f8000000-0000-4000-8000-000000000001', 'Other');
insert into oai.messages (id, thread_id, role, content) values
  ('f8200000-0000-4000-8000-000000000001', 'f8100000-0000-4000-8000-000000000001', 'user', 'a'),
  ('f8200000-0000-4000-8000-000000000002', 'f8100000-0000-4000-8000-000000000002', 'user', 'b'),
  ('f8200000-0000-4000-8000-000000000003', 'f8100000-0000-4000-8000-000000000002', 'user', 'c');
insert into oai.reviews (id, message_id, profile_id, thread_id, category, topic, reason, model) values
  ('f8300000-0000-4000-8000-000000000001', 'f8200000-0000-4000-8000-000000000001', 'f8000000-0000-4000-8000-000000000001', 'f8100000-0000-4000-8000-000000000001', 'stranger', 'other', '{"tr": "x"}', 'm'),
  ('f8300000-0000-4000-8000-000000000002', 'f8200000-0000-4000-8000-000000000002', 'f8000000-0000-4000-8000-000000000001', 'f8100000-0000-4000-8000-000000000002', 'danger', 'other', '{"tr": "y"}', 'm'),
  ('f8300000-0000-4000-8000-000000000003', 'f8200000-0000-4000-8000-000000000003', 'f8000000-0000-4000-8000-000000000001', 'f8100000-0000-4000-8000-000000000002', 'violence', 'other', '{"tr": "z"}', 'm');

-- VAPID keys -------------------------------------------------------------------------

delete from vault.secrets where name in ('oai_vapid_public', 'oai_vapid_private');
select results_eq(
  'select public_key, private_key from oai.get_vapid_keys()',
  'values (null::text, null::text)', 'no keys before they are stored'
);
select vault.create_secret('fake-public', 'oai_vapid_public');
select vault.create_secret('fake-private', 'oai_vapid_private');

set local role service_role;
select results_eq(
  'select public_key, private_key from oai.get_vapid_keys()',
  $$ values ('fake-public'::text, 'fake-private'::text) $$, 'service_role reads the keys'
);

set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "f8000000-0000-4000-8000-000000000002", "role": "authenticated"}', true);
select throws_ok('select * from oai.get_vapid_keys()', '42501', null, 'a member cannot read the keys');

-- Subscriptions ----------------------------------------------------------------------

select lives_ok(
  $$ insert into oai.push_subscriptions (endpoint, p256dh, auth) values ('https://push.test/dad', 'k', 'a') $$,
  'a member stores the own device'
);
select throws_ok(
  $$ insert into oai.push_subscriptions (endpoint, profile_id, p256dh, auth) values ('https://push.test/x', 'f8000000-0000-4000-8000-000000000003', 'k', 'a') $$,
  '42501', null, 'not one for another member'
);
select throws_ok(
  $$ insert into oai.push_subscriptions (endpoint, p256dh, auth) values ('http://push.test/dad2', 'k', 'a') $$,
  '23514', null, 'an endpoint is https'
);
select throws_ok(
  $$ update oai.push_subscriptions set auth = 'b' $$, '42501', null, 'no update'
);

select set_config('request.jwt.claims', '{"sub": "f8000000-0000-4000-8000-000000000003", "role": "authenticated"}', true);
select is((select count(*) from oai.push_subscriptions), 0::bigint, 'another member sees none of them');
delete from oai.push_subscriptions;

select set_config('request.jwt.claims', '{"sub": "f8000000-0000-4000-8000-000000000005", "role": "authenticated"}', true);
select throws_ok(
  $$ insert into oai.push_subscriptions (endpoint, p256dh, auth) values ('https://push.test/off', 'k', 'a') $$,
  '42501', null, 'a turned off member stores nothing'
);

select set_config('request.jwt.claims', '{"sub": "f8000000-0000-4000-8000-000000000002", "role": "authenticated"}', true);
select is((select count(*) from oai.push_subscriptions), 1::bigint, 'the delete of another member removed nothing');

-- Unread urgent flags -----------------------------------------------------------------

select is(
  (select array_agg(review_id order by review_id) from oai.unread_urgent()),
  array['f8300000-0000-4000-8000-000000000001', 'f8300000-0000-4000-8000-000000000002']::uuid[],
  'a recipient has both urgent flags unread, not the weekly one'
);
select lives_ok(
  $$ select oai.mark_thread_read('f8100000-0000-4000-8000-000000000001') $$, 'opening a conversation'
);
select is(
  (select array_agg(review_id) from oai.unread_urgent()),
  array['f8300000-0000-4000-8000-000000000002']::uuid[], 'reads only its flags'
);
select lives_ok(
  $$ select oai.mark_thread_read('f8100000-0000-4000-8000-000000000001') $$, 'twice is fine'
);
select throws_ok($$ delete from oai.review_reads $$, '42501', null, 'a read is not taken back');

select set_config('request.jwt.claims', '{"sub": "f8000000-0000-4000-8000-000000000003", "role": "authenticated"}', true);
select is((select count(*) from oai.unread_urgent()), 2::bigint, 'the other parent keeps their own state');

select set_config('request.jwt.claims', '{"sub": "f8000000-0000-4000-8000-000000000004", "role": "authenticated"}', true);
select is((select count(*) from oai.unread_urgent()), 0::bigint, 'not a recipient: nothing');
select oai.mark_thread_read('f8100000-0000-4000-8000-000000000001');
select is((select count(*) from oai.review_reads), 0::bigint, 'and nothing is stored');
select throws_ok(
  $$ insert into oai.review_reads (profile_id, review_id) values ('f8000000-0000-4000-8000-000000000004', 'f8300000-0000-4000-8000-000000000002') $$,
  '42501', null, 'nor for a review they cannot read'
);

select set_config('request.jwt.claims', '{"sub": "f8000000-0000-4000-8000-000000000001", "role": "authenticated"}', true);
select is((select count(*) from oai.unread_urgent()), 0::bigint, 'a kid sees nothing');

set local role anon;
select set_config('request.jwt.claims', '{"role": "anon"}', true);
select throws_ok($$ select * from oai.unread_urgent() $$, '42501', null, 'anon cannot ask');
select throws_ok($$ select * from oai.push_subscriptions $$, '42501', null, 'nor read subscriptions');

reset role;

select * from finish();
rollback;
