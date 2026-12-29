-- #91: only the active admin reads and changes the instance settings; anyone may
-- ask for the contact name alone. Rolled back; independent of seed.sql.
begin;

create extension if not exists pgtap with schema extensions;

select no_plan();

delete from oai.settings;
insert into auth.users (id, email) values
  ('b9100000-0000-4000-8000-000000000001', 'admin@settings.test'),
  ('b9100000-0000-4000-8000-000000000002', 'adult@settings.test'),
  ('b9100000-0000-4000-8000-000000000003', 'kid@settings.test'),
  ('b9100000-0000-4000-8000-000000000004', 'former@settings.test');
insert into oai.profiles (id, email, display_name, role, ui_locale, monthly_plan, active) values
  ('b9100000-0000-4000-8000-000000000001', 'admin@settings.test', 'Admin', 'admin', 'sr-Latn', 1000, true),
  ('b9100000-0000-4000-8000-000000000002', 'adult@settings.test', 'Adult', 'adult', 'tr', 1000, true),
  ('b9100000-0000-4000-8000-000000000003', 'kid@settings.test', 'Kid', 'kid', 'tr', 1000, true),
  ('b9100000-0000-4000-8000-000000000004', 'former@settings.test', 'Former', 'admin', 'tr', 1000, false);

create function pg_temp.sign_in(p_id text) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', p_id, 'role', 'authenticated')::text, true);
$$;

set local role authenticated;
select pg_temp.sign_in('b9100000-0000-4000-8000-000000000001');
select is(
  oai.get_settings(),
  '{"contact_name": null, "country": {}, "models": {}, "accepted_for_minors": []}'::jsonb,
  'the defaults without a row'
);
select is(
  oai.set_settings('{"contact_name": "  Ana  ", "models": {"fast": "gpt-5.6-luna"}}'),
  '{"contact_name": "Ana", "country": {}, "models": {"fast": "gpt-5.6-luna"}, "accepted_for_minors": []}'::jsonb,
  'saved, the name trimmed'
);
select is(
  oai.set_settings('{"country": {"tr": {"6-12": "Text."}}}'),
  '{"contact_name": "Ana", "country": {"tr": {"6-12": "Text."}}, "models": {"fast": "gpt-5.6-luna"}, "accepted_for_minors": []}'::jsonb,
  'a key that is not sent stays'
);
select is(
  oai.set_settings('{"models": null}') -> 'models', '{}'::jsonb, 'null clears'
);

select is(
  oai.set_settings('{"accepted_for_minors": ["onemin"]}') -> 'accepted_for_minors',
  '["onemin"]'::jsonb, 'the owner accepts a provider for children'
);

select throws_ok(
  format('select oai.set_settings(%L)', patch), '22023', null, what
)
from (values
  ('{"models": {"fast": "gpt-4o"}}', 'a model that is not on the list'),
  ('{"models": {"power": "gpt-5.4"}}', 'power is not chosen'),
  ('{"models": {"fast": 1}}', 'a model is a text'),
  ('{"models": []}', 'models is an object'),
  ('{"country": {"de": {"6-12": "x"}}}', 'an unknown language'),
  ('{"country": {"tr": {"9-12": "x"}}}', 'an unknown band'),
  ('{"country": {"tr": {"6-12": "  "}}}', 'a blank text'),
  ('{"country": {"tr": "x"}}', 'a language holds bands'),
  (format('{"country": {"tr": {"6-12": "%s"}}}', repeat('a', 1001)), 'a long text'),
  (format('{"contact_name": "%s"}', repeat('a', 61)), 'a long name'),
  ('{"contact_name": " "}', 'a blank name'),
  ('{"contact_name": 5}', 'a name is a text'),
  ('{"domain": "x"}', 'an unknown setting'),
  ('{"accepted_for_minors": "onemin"}', 'accepted is a list'),
  ('{"accepted_for_minors": [1]}', 'of provider ids'),
  ('[]', 'not an object')
) refused (patch, what);
select is(
  oai.get_settings() ->> 'contact_name', 'Ana', 'a refused patch changes nothing'
);
select throws_ok(
  $$select * from oai.settings$$, '42501', null, 'the table is closed, to the admin too'
);

select throws_ok(
  format('select pg_temp.sign_in(%L); select oai.%s', id, call), '42501', null, who || ': ' || call
)
from (values
  ('b9100000-0000-4000-8000-000000000002', 'adult'),
  ('b9100000-0000-4000-8000-000000000003', 'kid'),
  ('b9100000-0000-4000-8000-000000000004', 'a former admin')
) people (id, who),
(values ('get_settings()'), ($$set_settings('{}')$$)) calls (call);

select pg_temp.sign_in('b9100000-0000-4000-8000-000000000003');
select is(oai.contact_name(), 'Ana', 'a member gets the name');

set local role anon;
set local request.jwt.claims = '{"role": "anon"}';
select is(oai.contact_name(), 'Ana', 'so does the sign-in screen');
select throws_ok($$select oai.get_settings()$$, '42501', null, 'anon reads nothing else');
select throws_ok($$select oai.set_settings('{}')$$, '42501', null, 'anon changes nothing');
select throws_ok($$select * from oai.settings$$, '42501', null, 'nor the table');

select * from finish();
rollback;
