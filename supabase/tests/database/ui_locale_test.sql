-- ui_locale accepts en and still rejects unknown values. Rolled back; independent of seed.sql.
begin;

create extension if not exists pgtap with schema extensions;

select no_plan();

insert into auth.users (id, email) values
  ('f5000000-0000-4000-8000-000000000001', 'locale@example.test');
insert into oai.profiles (id, email, display_name, role, monthly_plan) values
  ('f5000000-0000-4000-8000-000000000001', 'locale@example.test', 'Locale', 'adult', 1);

select is(
  (select ui_locale from oai.profiles where email = 'locale@example.test'),
  'sr-Latn',
  'the default locale is unchanged'
);
select lives_ok(
  format($$ update oai.profiles set ui_locale = %L where email = 'locale@example.test' $$, l),
  'postgres sets ' || l
) from unnest(array['en', 'tr', 'sr-Cyrl', 'sr-Latn']) as l;
select throws_ok(
  $$ update oai.profiles set ui_locale = 'de' where email = 'locale@example.test' $$,
  '23514', null, 'an unknown locale is rejected'
);

select * from finish();
rollback;
