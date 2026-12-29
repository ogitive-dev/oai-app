-- What `supabase db reset` must leave behind from seed.sql (local stack only).
begin;

create extension if not exists pgtap with schema extensions;

select plan(5);

select results_eq(
  'select email, role, ui_locale, active from oai.profiles order by email',
  $$ values
    ('admin@example.test', 'admin', 'sr-Latn', true),
    ('adult@example.test', 'adult', 'tr', true),
    ('kid@example.test', 'kid', 'sr-Cyrl', true) $$,
  'the seed has one profile per role'
);
select results_eq(
  'select oai.get_onemin_key(id) from oai.profiles order by email',
  $$ values
    ('fake-onemin-key-admin'), ('fake-onemin-key-adult'), ('fake-onemin-key-kid') $$,
  'every seeded profile has a made-up key'
);
select is(
  (select count(*) from auth.users u
   join auth.identities i on i.user_id = u.id and i.provider = 'email'
   where u.email_confirmed_at is not null
     and u.encrypted_password = extensions.crypt('local-dev-only', u.encrypted_password)),
  3::bigint,
  'every seeded account can sign in with the local password'
);
select is_empty(
  $$ select 1 from oai.profiles p
     where not exists (
       select 1 from oai.threads t join oai.messages m on m.thread_id = t.id
       where t.owner_id = p.id
     ) $$,
  'every seeded profile has a conversation'
);
select is_empty(
  $$ select 1 from oai.threads t
     where t.updated_at <> (
       select max(m.created_at) from oai.messages m where m.thread_id = t.id
     ) $$,
  'a conversation is dated by its last message'
);

select * from finish();
rollback;
