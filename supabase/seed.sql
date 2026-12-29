-- Data for the LOCAL stack only, loaded by `supabase db reset` (PLAN 2.7).
-- Never run it on a server: the password and the 1min.ai keys below are made up
-- and public. A real key or password never belongs in this file.
--
--   admin@example.test   admin   sr-Latn
--   adult@example.test   adult   tr
--   kid@example.test     kid     sr-Cyrl
--
-- Password of all three: local-dev-only
--
-- One block, so that it is all or nothing however it is executed.
do $seed$
declare
  v_admin constant uuid := '11111111-1111-4111-8111-111111111111';
  v_adult constant uuid := '22222222-2222-4222-8222-222222222222';
  v_kid constant uuid := '33333333-3333-4333-8333-333333333333';
begin
  -- A freshly reset local database has no accounts; a shared server does.
  if exists (select 1 from auth.users) then
    raise exception 'seed.sql is only for a freshly reset local database';
  end if;

  -- Accounts that can sign in with email and password. GoTrue cannot read a row
  -- whose token columns are null.
  insert into auth.users (
    instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
    confirmation_token, recovery_token, email_change, email_change_token_new
  )
  select
    '00000000-0000-0000-0000-000000000000', u.id, 'authenticated', 'authenticated',
    u.email, extensions.crypt('local-dev-only', extensions.gen_salt('bf')), now(),
    '{"provider": "email", "providers": ["email"]}', '{}', now(), now(),
    '', '', '', ''
  from (values
    (v_admin, 'admin@example.test'),
    (v_adult, 'adult@example.test'),
    (v_kid, 'kid@example.test')
  ) u (id, email);

  insert into auth.identities (
    provider_id, user_id, identity_data, provider, created_at, updated_at
  )
  select
    u.id::text, u.id,
    jsonb_build_object('sub', u.id::text, 'email', u.email, 'email_verified', true),
    'email', now(), now()
  from auth.users u;

  -- Profiles and Vault keys, the same way a member is added on the server (D-012).
  perform oai.add_member('admin@example.test', 'Test Admin', 'admin', 'fake-onemin-key-admin');
  perform oai.add_member('adult@example.test', 'Test Adult', 'adult', 'fake-onemin-key-adult');
  perform oai.add_member(
    'kid@example.test', 'Test Kid', 'kid', 'fake-onemin-key-kid', 'sr-Cyrl'
  );

  -- Test conversations, spread over several days.
  insert into oai.threads (id, owner_id, title, created_at) values
    ('11111111-0000-4000-8000-000000000001', v_admin, 'Plan za vikend', now() - interval '40 days'),
    ('22222222-0000-4000-8000-000000000001', v_adult, 'Akşam yemeği fikri', now() - interval '1 day'),
    ('33333333-0000-4000-8000-000000000001', v_kid, 'Планете', now() - interval '1 hour'),
    ('33333333-0000-4000-8000-000000000002', v_kid, 'Разломци', now() - interval '8 days');

  insert into oai.messages (thread_id, role, content, created_at)
  select t.id, m.role, m.content, t.created_at + m.delay
  from (values
    ('11111111-0000-4000-8000-000000000001'::uuid, 'user',
      'Predloži izlet za subotu.', interval '0'),
    ('11111111-0000-4000-8000-000000000001', 'assistant',
      'Predlažem šetnju pored reke i piknik.', interval '5 seconds'),
    ('22222222-0000-4000-8000-000000000001', 'user',
      'Bu akşam ne pişirsem?', interval '0'),
    ('22222222-0000-4000-8000-000000000001', 'assistant',
      'Mercimek çorbası ve salata iyi olur.', interval '5 seconds'),
    ('33333333-0000-4000-8000-000000000001', 'user',
      'Која је највећа планета?', interval '0'),
    ('33333333-0000-4000-8000-000000000001', 'assistant',
      'Највећа планета је **Јупитер**.', interval '5 seconds'),
    ('33333333-0000-4000-8000-000000000002', 'user',
      'Колико је пола и четвртина?', interval '0'),
    ('33333333-0000-4000-8000-000000000002', 'assistant',
      'Пола и четвртина су три четвртине.', interval '5 seconds')
  ) m (thread_id, role, content, delay)
  join oai.threads t on t.id = m.thread_id;

  -- The message trigger has just set updated_at to now().
  update oai.threads t
  set updated_at = (select max(m.created_at) from oai.messages m where m.thread_id = t.id);
end
$seed$;

-- The local children chat through the mock of 1min (#72).
insert into oai.settings (accepted_for_minors) values ('["onemin"]');
