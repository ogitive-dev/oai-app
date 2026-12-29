-- P01: only an active admin reads the family's spending and changes settings, and
-- only those of a kid. Rolled back; independent of seed.sql.
begin;

create extension if not exists pgtap with schema extensions;

select no_plan();

insert into auth.users (id, email) values
  ('f7000000-0000-4000-8000-000000000001', 'admin@family.test'),
  ('f7000000-0000-4000-8000-000000000002', 'adult@family.test'),
  ('f7000000-0000-4000-8000-000000000003', 'kid@family.test'),
  ('f7000000-0000-4000-8000-000000000004', 'off@family.test');
insert into oai.profiles (id, email, display_name, role, monthly_plan, active) values
  ('f7000000-0000-4000-8000-000000000001', 'admin@family.test', 'Admin', 'admin', 1000, true),
  ('f7000000-0000-4000-8000-000000000002', 'adult@family.test', 'Adult', 'adult', 1000, true),
  ('f7000000-0000-4000-8000-000000000003', 'kid@family.test', 'Kid', 'kid', 1000, true),
  ('f7000000-0000-4000-8000-000000000004', 'off@family.test', 'Off', 'admin', 1000, false);

insert into oai.usage (profile_id, model, tokens_in, tokens_out, credits, purpose, created_at) values
  ('f7000000-0000-4000-8000-000000000003', 'gpt-5.4-mini', 100, 10, 360, null, now()),
  ('f7000000-0000-4000-8000-000000000003', 'gpt-5.4-mini', 100, 10, 40, null, now()),
  -- The month before does not count.
  ('f7000000-0000-4000-8000-000000000003', 'gpt-5.4-mini', 1, 1, 999, null,
    (date_trunc('month', now() at time zone 'Europe/Belgrade') at time zone 'Europe/Belgrade') - interval '1 second'),
  ('f7000000-0000-4000-8000-000000000001', 'gpt-4.1-mini', 50, 5, 70, 'review', now()),
  ('f7000000-0000-4000-8000-000000000001', 'claude-opus-5-5', 200, 20, 0, null, now());

-- Signs in as one of them.
create function pg_temp.sign_in(p_id text) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', p_id, 'role', 'authenticated')::text, true);
$$;

set local role authenticated;

select pg_temp.sign_in('f7000000-0000-4000-8000-000000000001');
select is(
  (select array[credits, review_credits] from oai.family_overview() where display_name = 'Kid'),
  array[400, 0]::numeric[], 'the admin sees the kid''s spending of this month'
);
select is(
  (select array[credits, review_credits] from oai.family_overview() where display_name = 'Admin'),
  array[0, 70]::numeric[], 'the review is counted apart from the admin''s own'
);
select is(
  (select tokens from oai.family_overview() where display_name = 'Admin'),
  '[{"model": "claude-opus-5-5", "tokens_in": 200, "tokens_out": 20}]'::jsonb,
  'tokens per model, without the review'
);
select is(
  (select count(*) from oai.family_overview() where display_name = 'Off'),
  0::bigint, 'a turned-off profile is not listed'
);
select is(
  (select count(*) from oai.profiles), 1::bigint,
  'row level security of the profiles is unchanged'
);
select is((select count(*) from oai.usage), 0::bigint, 'usage stays unreadable');

select lives_ok(
  $$ select oai.update_kid('f7000000-0000-4000-8000-000000000003', false, 5000, 'fast') $$,
  'the admin changes a kid'
);
select is(
  (select row(monthly_plan, review_enabled, fixed_strength)::text from oai.family_overview() where display_name = 'Kid'),
  '(5000,f,fast)', 'and the change is stored'
);
select throws_ok(
  $$ select oai.update_kid('f7000000-0000-4000-8000-000000000002', true, 5000, null) $$,
  '22023', 'no such kid', 'not an adult'
);
select throws_ok(
  $$ select oai.update_kid('f7000000-0000-4000-8000-000000000001', true, 5000, null) $$,
  '22023', 'no such kid', 'not the admin themselves'
);
select throws_ok(
  $$ select oai.update_kid('f7000000-0000-4000-8000-000000000003', true, 5000, 'power') $$,
  '22023', 'not a strength of a kid', 'a kid never gets "power"'
);
select throws_ok(
  $$ select oai.update_kid('f7000000-0000-4000-8000-000000000003', true, 0, null) $$,
  '23514', null, 'the plan is above zero'
);
select throws_ok(
  $$ update oai.profiles set monthly_plan = 1 where id = 'f7000000-0000-4000-8000-000000000001' $$,
  '42501', null, 'no direct write, not even the admin''s own plan'
);

select pg_temp.sign_in('f7000000-0000-4000-8000-000000000002');
select throws_ok($$ select * from oai.family_overview() $$, '42501', 'admin only', 'not an adult');
select throws_ok(
  $$ select oai.update_kid('f7000000-0000-4000-8000-000000000003', true, 1, null) $$,
  '42501', 'admin only', 'an adult changes nothing'
);

select pg_temp.sign_in('f7000000-0000-4000-8000-000000000003');
select throws_ok($$ select * from oai.family_overview() $$, '42501', 'admin only', 'not a kid');
select throws_ok(
  $$ select oai.update_kid('f7000000-0000-4000-8000-000000000003', false, 999999, null) $$,
  '42501', 'admin only', 'a kid changes nothing'
);

select pg_temp.sign_in('f7000000-0000-4000-8000-000000000004');
select throws_ok($$ select * from oai.family_overview() $$, '42501', 'admin only', 'not a turned-off admin');

reset role;
set local role anon;
select throws_ok($$ select * from oai.family_overview() $$, '42501', null, 'anon cannot call it');

select * from finish();
rollback;
