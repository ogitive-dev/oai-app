-- #92: a member without a 1min key. Rolled back; independent of seed.sql.
begin;

create extension if not exists pgtap with schema extensions;

select no_plan();

insert into auth.users (id, email) values
  ('f1000000-0000-4000-8000-000000000001', 'optional-adult@example.test'),
  ('f2000000-0000-4000-8000-000000000002', 'optional-kid@example.test');

select lives_ok(
  $$ select oai.add_member('optional-adult@example.test', 'Adult', 'adult') $$,
  'a member is added without a 1min key'
);
select lives_ok(
  $$ select oai.add_member('optional-kid@example.test', 'Kid', 'kid') $$,
  'and so is a kid'
);
select is(
  oai.get_onemin_key('f2000000-0000-4000-8000-000000000002'),
  null,
  'no 1min key is stored'
);
select throws_ok(
  $$ select oai.set_onemin_key('optional-adult@example.test', ' ') $$,
  'P0001', null, 'an empty key is still refused'
);

delete from vault.secrets where name = 'oai_claude';
select oai.set_claude_key('fake-claude-key');

set local role service_role;

select is(
  oai.get_claude_key('f2000000-0000-4000-8000-000000000002'),
  'fake-claude-key',
  'a kid without a 1min key is answered by Claude'
);

set local role authenticated;

select throws_ok(
  $$ select oai.add_member('optional-adult@example.test', 'X', 'admin') $$,
  '42501', null, 'clients cannot add members'
);

select * from finish();
rollback;
