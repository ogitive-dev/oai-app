-- The fixed strength of a profile (ADR-005). Everything runs in one transaction
-- that is rolled back; independent of seed.sql.
begin;

create extension if not exists pgtap with schema extensions;

select no_plan();

insert into auth.users (id, email) values
  ('f3000000-0000-4000-8000-000000000003', 'fixed-adult@example.test'),
  ('f4000000-0000-4000-8000-000000000004', 'fixed-admin@example.test');
insert into oai.profiles (id, email, display_name, role, monthly_plan) values
  ('f3000000-0000-4000-8000-000000000003', 'fixed-adult@example.test', 'Adult', 'adult', 1),
  ('f4000000-0000-4000-8000-000000000004', 'fixed-admin@example.test', 'Admin', 'admin', 1);

select col_type_is('oai', 'profiles', 'fixed_strength', 'text', 'a strength name');
select col_is_null('oai', 'profiles', 'fixed_strength', 'it may be empty');
select col_hasnt_default('oai', 'profiles', 'fixed_strength', 'a new member chooses');
select is(
  (select fixed_strength from oai.profiles where email = 'fixed-adult@example.test'),
  null,
  'a new profile has no fixed strength'
);
select lives_ok(
  format(
    $$ update oai.profiles set fixed_strength = %L where email = 'fixed-adult@example.test' $$,
    strength
  ),
  format('postgres sets %s', coalesce(strength, 'null'))
)
from unnest(array['fast', 'normal', 'smart', null, 'power']) as strength;
select throws_ok(
  $$ update oai.profiles set fixed_strength = 'turbo' where email = 'fixed-adult@example.test' $$,
  '23514', null, 'an unknown strength is rejected'
);
select throws_ok(
  $$ update oai.profiles set fixed_strength = '' where email = 'fixed-adult@example.test' $$,
  '23514', null, 'an empty text is rejected'
);

-- service_role (oai-chat) --------------------------------------------------------

set local role service_role;

select is(
  (select fixed_strength from oai.profiles where email = 'fixed-adult@example.test'),
  'power',
  'oai-chat reads the fixed strength'
);

-- A signed-in member ---------------------------------------------------------------

set local role authenticated;
set local request.jwt.claims = '{"sub": "f3000000-0000-4000-8000-000000000003", "role": "authenticated"}';

select results_eq(
  'select fixed_strength from oai.profiles',
  $$ values ('power'::text) $$,
  'a member reads their own fixed strength only'
);
select throws_ok(
  $$ update oai.profiles set fixed_strength = null $$,
  '42501', null, 'a member cannot remove it'
);
select throws_ok(
  $$ update oai.profiles set fixed_strength = 'fast' $$,
  '42501', null, 'a member cannot change it'
);

set local request.jwt.claims = '{"sub": "f4000000-0000-4000-8000-000000000004", "role": "authenticated"}';

select throws_ok(
  $$ update oai.profiles set fixed_strength = 'power' $$,
  '42501', null, 'an admin cannot set it from the app either'
);

set local role anon;
set local request.jwt.claims = '{"role": "anon"}';

select is_empty(
  'select fixed_strength from oai.profiles',
  'anon reads no fixed strength'
);

reset role;

select * from finish();
rollback;
