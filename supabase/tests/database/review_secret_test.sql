-- The oai-review secret in Vault (V3-02b). Everything runs in one transaction
-- that is rolled back.
begin;

create extension if not exists pgtap with schema extensions;

select no_plan();

delete from vault.secrets where name = 'oai_review_secret';

select is(
  oai.get_review_secret(),
  null,
  'there is no secret before one is stored'
);

select vault.create_secret('fake-review-secret', 'oai_review_secret');

select is_definer(
  'oai', 'get_review_secret', '{}'::text[], 'get_review_secret is security definer'
);
select is(
  (select proconfig from pg_proc
   where pronamespace = 'oai'::regnamespace and proname = 'get_review_secret'),
  array['search_path=""'],
  'get_review_secret has an empty search_path'
);

set local role service_role;

select is(
  oai.get_review_secret(),
  'fake-review-secret',
  'service_role reads the secret'
);

set local role authenticated;
set local request.jwt.claims = '{"sub": "e1000000-0000-4000-8000-000000000001", "role": "authenticated"}';

select throws_ok(
  $$ select oai.get_review_secret() $$,
  '42501', null, 'authenticated cannot call get_review_secret'
);

set local role anon;
set local request.jwt.claims = '{"role": "anon"}';

select throws_ok(
  $$ select oai.get_review_secret() $$,
  '42501', null, 'anon cannot call get_review_secret'
);

reset role;

select * from finish();
rollback;
