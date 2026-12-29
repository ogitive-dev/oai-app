-- The Claude API key in Vault and the right to use "Power" (ADR-005). Everything
-- runs in one transaction that is rolled back; independent of seed.sql.
begin;

create extension if not exists pgtap with schema extensions;

select no_plan();

-- Fixtures: one member per role, plus a deactivated adult and admin.
insert into auth.users (id, email) values
  ('e1000000-0000-4000-8000-000000000001', 'claude-admin@example.test'),
  ('e2000000-0000-4000-8000-000000000002', 'claude-adult@example.test'),
  ('e3000000-0000-4000-8000-000000000003', 'claude-kid@example.test'),
  ('e4000000-0000-4000-8000-000000000004', 'claude-off-adult@example.test'),
  ('e5000000-0000-4000-8000-000000000005', 'claude-off-admin@example.test');
insert into oai.profiles (id, email, display_name, role, monthly_plan, active) values
  ('e1000000-0000-4000-8000-000000000001', 'claude-admin@example.test', 'Admin', 'admin', 1, true),
  ('e2000000-0000-4000-8000-000000000002', 'claude-adult@example.test', 'Adult', 'adult', 1, true),
  ('e3000000-0000-4000-8000-000000000003', 'claude-kid@example.test', 'Kid', 'kid', 1, true),
  ('e4000000-0000-4000-8000-000000000004', 'claude-off-adult@example.test', 'Off', 'adult', 1, false),
  ('e5000000-0000-4000-8000-000000000005', 'claude-off-admin@example.test', 'Off', 'admin', 1, false);

delete from vault.secrets where name = 'oai_claude';
-- A kid with a 1min key of their own is answered through 1min (#92).
select oai.set_onemin_key('claude-kid@example.test', 'fake-onemin-key');

select is(
  oai.get_claude_key('e1000000-0000-4000-8000-000000000001'),
  null,
  'there is no key before one is stored'
);

-- set_claude_key ----------------------------------------------------------------

select throws_ok(
  $$ select oai.set_claude_key('  ') $$,
  'P0001', null, 'set_claude_key refuses an empty key'
);
select throws_ok(
  $$ select oai.set_claude_key(null) $$,
  'P0001', null, 'set_claude_key refuses null'
);
select lives_ok(
  $$ select oai.set_claude_key('fake-claude-key-old') $$,
  'set_claude_key stores the key'
);
select lives_ok(
  $$ select oai.set_claude_key(' fake-claude-key ') $$,
  'set_claude_key replaces the key'
);
select is(
  (select decrypted_secret from vault.decrypted_secrets where name = 'oai_claude'),
  'fake-claude-key',
  'the family has one Claude key, without surrounding spaces'
);

-- The function definitions -------------------------------------------------------

select is_definer(
  'oai', 'get_claude_key', array['uuid'], 'get_claude_key is security definer'
);
select is_empty(
  $$ select proname from pg_proc
     where pronamespace = 'oai'::regnamespace
       and proname in ('get_claude_key', 'set_claude_key')
       and proconfig is distinct from array['search_path=""'] $$,
  'both functions have an empty search_path'
);

-- service_role (oai-chat): the right to "Power" ----------------------------------

set local role service_role;

select is(
  oai.get_claude_key('e1000000-0000-4000-8000-000000000001'),
  'fake-claude-key',
  'an admin may use Power'
);
select is(
  oai.get_claude_key('e2000000-0000-4000-8000-000000000002'),
  'fake-claude-key',
  'an adult may use Power'
);
select is(
  oai.get_claude_key('e3000000-0000-4000-8000-000000000003'),
  null,
  'a kid with a 1min key gets no Claude key'
);
select is(
  oai.get_claude_key('e4000000-0000-4000-8000-000000000004'),
  null,
  'a deactivated adult gets no key'
);
select is(
  oai.get_claude_key('e5000000-0000-4000-8000-000000000005'),
  null,
  'a deactivated admin gets no key'
);
select is(
  oai.get_claude_key('e6000000-0000-4000-8000-000000000006'),
  null,
  'an unknown profile gets no key'
);
select is(
  oai.get_claude_key(null),
  null,
  'a null profile gets no key'
);
select throws_ok(
  $$ select oai.set_claude_key('fake-claude-key-service') $$,
  '42501', null, 'service_role cannot call set_claude_key'
);

-- Client roles: signed in (even as admin) and not signed in -----------------------

set local role authenticated;
set local request.jwt.claims = '{"sub": "e1000000-0000-4000-8000-000000000001", "role": "authenticated"}';

select throws_ok(
  $$ select oai.get_claude_key('e1000000-0000-4000-8000-000000000001') $$,
  '42501', null, 'authenticated cannot call get_claude_key'
);
select throws_ok(
  $$ select oai.set_claude_key('fake-claude-key-client') $$,
  '42501', null, 'authenticated cannot call set_claude_key'
);
select throws_ok(
  $$ select decrypted_secret from vault.decrypted_secrets where name = 'oai_claude' $$,
  '42501', null, 'authenticated cannot read the key from Vault'
);
select throws_ok(
  $$ select secret from vault.secrets where name = 'oai_claude' $$,
  '42501', null, 'authenticated cannot read the Vault table'
);

set local role anon;
set local request.jwt.claims = '{"role": "anon"}';

select throws_ok(
  $$ select oai.get_claude_key('e1000000-0000-4000-8000-000000000001') $$,
  '42501', null, 'anon cannot call get_claude_key'
);
select throws_ok(
  $$ select oai.set_claude_key('fake-claude-key-client') $$,
  '42501', null, 'anon cannot call set_claude_key'
);
select throws_ok(
  $$ select decrypted_secret from vault.decrypted_secrets where name = 'oai_claude' $$,
  '42501', null, 'anon cannot read the key from Vault'
);
select throws_ok(
  $$ select secret from vault.secrets where name = 'oai_claude' $$,
  '42501', null, 'anon cannot read the Vault table'
);

reset role;

select * from finish();
rollback;
