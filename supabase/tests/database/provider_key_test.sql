-- Provider keys in Vault (V4-03). Everything runs in one transaction that is
-- rolled back; independent of seed.sql.
begin;

create extension if not exists pgtap with schema extensions;

select no_plan();

-- Fixtures: one member per role, plus a deactivated adult.
insert into auth.users (id, email) values
  ('f1000000-0000-4000-8000-000000000001', 'provider-adult@example.test'),
  ('f2000000-0000-4000-8000-000000000002', 'provider-kid@example.test'),
  ('f3000000-0000-4000-8000-000000000003', 'provider-off@example.test');
insert into oai.profiles (id, email, display_name, role, monthly_plan, active) values
  ('f1000000-0000-4000-8000-000000000001', 'provider-adult@example.test', 'Adult', 'adult', 1, true),
  ('f2000000-0000-4000-8000-000000000002', 'provider-kid@example.test', 'Kid', 'kid', 1, true),
  ('f3000000-0000-4000-8000-000000000003', 'provider-off@example.test', 'Off', 'adult', 1, false);

delete from vault.secrets where name in ('oai_claude', 'oai_provider_openrouter');
-- A kid with a 1min key of their own is answered through 1min (#92).
select oai.set_onemin_key('provider-kid@example.test', 'fake-kid-key');

select is(
  oai.get_provider_key('f1000000-0000-4000-8000-000000000001', 'openrouter'),
  null,
  'there is no key before one is stored'
);

-- set_provider_key --------------------------------------------------------------

select throws_ok(
  $$ select oai.set_provider_key('openrouter', '  ') $$,
  'P0001', null, 'an empty key is refused'
);
select throws_ok(
  $$ select oai.set_provider_key('Open Router', 'fake-key') $$,
  'P0001', null, 'a malformed provider id is refused'
);
select throws_ok(
  $$ select oai.set_provider_key(null, 'fake-key') $$,
  'P0001', null, 'a null provider id is refused'
);
select throws_ok(
  $$ select oai.set_provider_key('claude', 'fake-key') $$,
  'P0001', null, 'Claude keeps its own function'
);
select throws_ok(
  $$ select oai.set_provider_key('onemin', 'fake-key') $$,
  'P0001', null, '1min keeps its own function'
);
select lives_ok(
  $$ select oai.set_provider_key('openrouter', 'fake-provider-key-old') $$,
  'the key is stored'
);
select lives_ok(
  $$ select oai.set_provider_key('openrouter', ' fake-provider-key ') $$,
  'the key is replaced'
);
select oai.set_claude_key('fake-claude-key');
select oai.set_onemin_key('provider-adult@example.test', 'fake-onemin-key');

-- The function definitions ------------------------------------------------------

select is_definer(
  'oai', 'get_provider_key', array['uuid', 'text'], 'get_provider_key is security definer'
);
select is_empty(
  $$ select proname from pg_proc
     where pronamespace = 'oai'::regnamespace
       and proname in ('get_provider_key', 'set_provider_key')
       and proconfig is distinct from array['search_path=""'] $$,
  'both functions have an empty search_path'
);

-- service_role (oai-chat) -------------------------------------------------------

set local role service_role;

select is(
  oai.get_provider_key('f1000000-0000-4000-8000-000000000001', 'openrouter'),
  'fake-provider-key',
  'an active adult gets the family key, without surrounding spaces'
);
select is(
  oai.get_provider_key('f2000000-0000-4000-8000-000000000002', 'openrouter'),
  'fake-provider-key',
  'an active kid gets it too (the rule for children is V4-10)'
);
select is(
  oai.get_provider_key('f3000000-0000-4000-8000-000000000003', 'openrouter'),
  null,
  'a deactivated profile gets no key'
);
select is(
  oai.get_provider_key('f9000000-0000-4000-8000-000000000009', 'openrouter'),
  null,
  'an unknown profile gets no key'
);
select is(
  oai.get_provider_key('f1000000-0000-4000-8000-000000000001', 'nobody'),
  null,
  'an unknown provider has no key'
);
select is(
  oai.get_provider_key('f1000000-0000-4000-8000-000000000001', 'deepseek'),
  null,
  'a provider without a stored key has none'
);
select is(
  oai.get_provider_key('f1000000-0000-4000-8000-000000000001', null),
  null,
  'a null provider has no key'
);
select is(
  oai.get_provider_key('f1000000-0000-4000-8000-000000000001', 'onemin'),
  'fake-onemin-key',
  'onemin reads the member key'
);
select is(
  oai.get_provider_key('f2000000-0000-4000-8000-000000000002', 'claude'),
  null,
  'claude keeps its rule: no key for a kid with a 1min key'
);
select is(
  oai.get_provider_key('f1000000-0000-4000-8000-000000000001', 'claude'),
  'fake-claude-key',
  'claude: an adult gets the family key'
);
select throws_ok(
  $$ select oai.set_provider_key('openrouter', 'fake-key-service') $$,
  '42501', null, 'service_role cannot call set_provider_key'
);

set local role authenticated;
set local request.jwt.claims = '{"sub": "f1000000-0000-4000-8000-000000000001", "role": "authenticated"}';

select throws_ok(
  $$ select oai.get_provider_key('f1000000-0000-4000-8000-000000000001', 'openrouter') $$,
  '42501', null, 'authenticated cannot call get_provider_key'
);
select throws_ok(
  $$ select oai.set_provider_key('openrouter', 'fake-key-client') $$,
  '42501', null, 'authenticated cannot call set_provider_key'
);
select throws_ok(
  $$ select decrypted_secret from vault.decrypted_secrets where name = 'oai_provider_openrouter' $$,
  '42501', null, 'authenticated cannot read the key from Vault'
);

set local role anon;
set local request.jwt.claims = '{"role": "anon"}';

select throws_ok(
  $$ select oai.get_provider_key('f1000000-0000-4000-8000-000000000001', 'openrouter') $$,
  '42501', null, 'anon cannot call get_provider_key'
);
select throws_ok(
  $$ select oai.set_provider_key('openrouter', 'fake-key-client') $$,
  '42501', null, 'anon cannot call set_provider_key'
);
select throws_ok(
  $$ select decrypted_secret from vault.decrypted_secrets where name = 'oai_provider_openrouter' $$,
  '42501', null, 'anon cannot read the key from Vault'
);

reset role;

select * from finish();
rollback;
