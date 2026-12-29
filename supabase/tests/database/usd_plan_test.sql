-- The monthly USD plan of "Power" (ADR-005 §9). Everything runs in one
-- transaction that is rolled back; independent of seed.sql.
begin;

create extension if not exists pgtap with schema extensions;

select no_plan();

insert into auth.users (id, email) values
  ('f1000000-0000-4000-8000-000000000001', 'usd-adult@example.test'),
  ('f2000000-0000-4000-8000-000000000002', 'usd-other@example.test');
insert into oai.profiles (id, email, display_name, role, monthly_plan) values
  ('f1000000-0000-4000-8000-000000000001', 'usd-adult@example.test', 'Adult', 'adult', 1),
  ('f2000000-0000-4000-8000-000000000002', 'usd-other@example.test', 'Other', 'adult', 1);

select col_type_is('oai', 'profiles', 'monthly_usd_plan', 'numeric(10,2)', 'dollars and cents');
select col_not_null('oai', 'profiles', 'monthly_usd_plan', 'every profile has a USD plan');
select is(
  (select monthly_usd_plan from oai.profiles where email = 'usd-adult@example.test'),
  20::numeric,
  'the default plan is 20 dollars a month'
);
select lives_ok(
  $$ update oai.profiles set monthly_usd_plan = 7.5 where email = 'usd-adult@example.test' $$,
  'postgres changes the plan'
);
select throws_ok(
  $$ update oai.profiles set monthly_usd_plan = 0 where email = 'usd-adult@example.test' $$,
  '23514', null, 'the plan cannot be zero'
);
select throws_ok(
  $$ update oai.profiles set monthly_usd_plan = -1 where email = 'usd-adult@example.test' $$,
  '23514', null, 'the plan cannot be negative'
);

-- service_role (oai-chat) --------------------------------------------------------

set local role service_role;

select is(
  (select monthly_usd_plan from oai.profiles where email = 'usd-adult@example.test'),
  7.5,
  'oai-chat reads the plan'
);

-- A signed-in member ---------------------------------------------------------------

set local role authenticated;
set local request.jwt.claims = '{"sub": "f1000000-0000-4000-8000-000000000001", "role": "authenticated"}';

select results_eq(
  'select monthly_usd_plan from oai.profiles',
  'values (7.50::numeric(10,2))',
  'a member reaches no plan but their own'
);
select throws_ok(
  $$ update oai.profiles set monthly_usd_plan = 1000 $$,
  '42501', null, 'a member cannot change the plan'
);

set local role anon;
set local request.jwt.claims = '{"role": "anon"}';

select is_empty(
  'select monthly_usd_plan from oai.profiles',
  'anon reads no plan'
);

reset role;

select * from finish();
rollback;
