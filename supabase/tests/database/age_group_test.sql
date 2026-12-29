-- #86: the age group is a range, a kid's only, and changed by the admin only.
-- Rolled back; independent of seed.sql.
begin;

create extension if not exists pgtap with schema extensions;

select no_plan();

insert into auth.users (id, email) values
  ('a8000000-0000-4000-8000-000000000001', 'admin@age.test'),
  ('a8000000-0000-4000-8000-000000000002', 'adult@age.test'),
  ('a8000000-0000-4000-8000-000000000003', 'kid@age.test'),
  ('a8000000-0000-4000-8000-000000000004', 'kid2@age.test');
insert into oai.profiles (id, email, display_name, role, monthly_plan) values
  ('a8000000-0000-4000-8000-000000000001', 'admin@age.test', 'Admin', 'admin', 1000),
  ('a8000000-0000-4000-8000-000000000002', 'adult@age.test', 'Adult', 'adult', 1000),
  ('a8000000-0000-4000-8000-000000000003', 'kid@age.test', 'Kid', 'kid', 1000);

select is(
  (select age_group from oai.profiles where email = 'kid@age.test'), null,
  'a kid has no group until the admin picks one'
);
select throws_ok(
  $$update oai.profiles set age_group = '9-11' where email = 'kid@age.test'$$,
  '23514', null, 'only the three ranges'
);
select throws_ok(
  $$update oai.profiles set age_group = '9-12' where email = 'adult@age.test'$$,
  '23514', null, 'an adult has no group'
);
select throws_ok(
  $$update oai.profiles set age_group = '9-12' where email = 'admin@age.test'$$,
  '23514', null, 'the admin has no group'
);

select oai.add_member('kid2@age.test', 'Kid Two', 'kid', 'fake-onemin-key', p_age_group => '6-8');
select is(
  (select age_group from oai.profiles where email = 'kid2@age.test'), '6-8',
  'add_member takes a group'
);

-- Signs in as one of them.
create function pg_temp.sign_in(p_id text) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', p_id, 'role', 'authenticated')::text, true);
$$;

set local role authenticated;

select pg_temp.sign_in('a8000000-0000-4000-8000-000000000003');
select throws_ok(
  $$update oai.profiles set age_group = '13-17' where email = 'kid@age.test'$$,
  '42501', null, 'a kid cannot write the column'
);
select throws_ok(
  $$select oai.update_kid('a8000000-0000-4000-8000-000000000003', true, 1000, null, '13-17')$$,
  '42501', null, 'a kid cannot pick through update_kid'
);
select pg_temp.sign_in('a8000000-0000-4000-8000-000000000002');
select throws_ok(
  $$select oai.update_kid('a8000000-0000-4000-8000-000000000003', true, 1000, null, '13-17')$$,
  '42501', null, 'an adult who is not the admin cannot either'
);

select pg_temp.sign_in('a8000000-0000-4000-8000-000000000001');
select oai.update_kid('a8000000-0000-4000-8000-000000000003', true, 1000, null, '9-12');
select is(
  (select age_group from oai.family_overview() where display_name = 'Kid'), '9-12',
  'the admin sets and reads it'
);
-- The call of a web build from before the group: named arguments, without it.
select oai.update_kid(
  p_profile_id => 'a8000000-0000-4000-8000-000000000003',
  p_review_enabled => false, p_monthly_plan => 2000, p_fixed_strength => 'fast'
);
select is(
  (select age_group from oai.family_overview() where display_name = 'Kid'), '9-12',
  'saving the other settings keeps the group'
);
select throws_ok(
  $$select oai.update_kid('a8000000-0000-4000-8000-000000000003', true, 1000, null, 'kid')$$,
  '23514', null, 'a value that is no range is refused'
);
select oai.update_kid('a8000000-0000-4000-8000-000000000003', true, 1000, null, null);
select is(
  (select age_group from oai.family_overview() where display_name = 'Kid'), null,
  'null takes the group away'
);

select * from finish();
rollback;
