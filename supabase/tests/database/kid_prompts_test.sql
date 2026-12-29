-- #88: only the active admin reads and edits a kid's two parts of the prompt, and
-- only of a kid with an age group. Rolled back; independent of seed.sql.
begin;

create extension if not exists pgtap with schema extensions;

select no_plan();

insert into auth.users (id, email) values
  ('b8000000-0000-4000-8000-000000000001', 'admin@prompt.test'),
  ('b8000000-0000-4000-8000-000000000002', 'adult@prompt.test'),
  ('b8000000-0000-4000-8000-000000000003', 'kid@prompt.test'),
  ('b8000000-0000-4000-8000-000000000004', 'plain@prompt.test');
insert into oai.profiles (id, email, display_name, role, ui_locale, monthly_plan, age_group) values
  ('b8000000-0000-4000-8000-000000000001', 'admin@prompt.test', 'Admin', 'admin', 'sr-Latn', 1000, null),
  ('b8000000-0000-4000-8000-000000000002', 'adult@prompt.test', 'Adult', 'adult', 'tr', 1000, null),
  ('b8000000-0000-4000-8000-000000000003', 'kid@prompt.test', 'Kid', 'kid', 'tr', 1000, '9-12'),
  ('b8000000-0000-4000-8000-000000000004', 'plain@prompt.test', 'Plain', 'kid', 'sr-Latn', 1000, null);

-- Signs in as one of them.
create function pg_temp.sign_in(p_id text) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', p_id, 'role', 'authenticated')::text, true);
$$;

set local role authenticated;

select pg_temp.sign_in('b8000000-0000-4000-8000-000000000001');
select is(
  (select array[age_group, locale, style, homework] from oai.get_kid_prompt('b8000000-0000-4000-8000-000000000003')),
  array['9-12', 'tr', null, null], 'nothing is edited at first'
);
select lives_ok(
  $$select oai.set_kid_prompt('b8000000-0000-4000-8000-000000000003', '9-12', repeat('ћ', 1000), repeat('ћ', 1000))$$,
  '1000 characters are allowed, counted as characters'
);
-- Refused by the function, before the table's check could log the row.
select throws_ok(
  format(
    'select oai.set_kid_prompt(%L, %L, %s, %s)',
    'b8000000-0000-4000-8000-000000000003', '9-12',
    case field when 'style' then bad else quote_literal('x') end,
    case field when 'homework' then bad else quote_literal('x') end
  ),
  '22023', 'each text must be 1 to 1000 characters, not only white space',
  field || ': ' || what
)
from unnest(array['style', 'homework']) field,
  (values
    ('1001 characters', $$repeat('a', 1001)$$),
    ('only white space', $$E' \n\t '$$),
    ('empty', $$''$$),
    ('null', 'null')
  ) as refused (what, bad);
select throws_ok(
  $$select oai.set_kid_prompt('b8000000-0000-4000-8000-000000000003', '13-17', 'x', 'x')$$,
  '22023', null, 'only for the group of the kid'
);
select oai.set_kid_prompt('b8000000-0000-4000-8000-000000000003', '9-12', 'Own style', 'Own homework');
select is(
  (select array[style, homework] from oai.get_kid_prompt('b8000000-0000-4000-8000-000000000003')),
  array['Own style', 'Own homework'], 'saving again replaces the text'
);
select is(
  (select edited_age_groups from oai.family_overview() where display_name = 'Kid'),
  array['9-12'], 'the family screen knows it is edited'
);
select throws_ok(
  $$select * from oai.get_kid_prompt('b8000000-0000-4000-8000-000000000004')$$,
  '22023', null, 'a kid without a group has no text to edit'
);
select throws_ok(
  $$select oai.set_kid_prompt('b8000000-0000-4000-8000-000000000002', null, 'x', 'x')$$,
  '22023', null, 'an adult has none'
);
select throws_ok(
  $$select * from oai.kid_prompts$$, '42501', null, 'the table is closed, to the admin too'
);

select pg_temp.sign_in('b8000000-0000-4000-8000-000000000003');
select throws_ok($$select * from oai.kid_prompts$$, '42501', null, 'the kid cannot read it');
select throws_ok(
  $$select * from oai.get_kid_prompt('b8000000-0000-4000-8000-000000000003')$$,
  '42501', null, 'nor through the function'
);
select throws_ok(
  $$select oai.set_kid_prompt('b8000000-0000-4000-8000-000000000003', '9-12', 'x', 'x')$$,
  '42501', null, 'nor change it'
);
select throws_ok(
  $$select oai.reset_kid_prompt('b8000000-0000-4000-8000-000000000003', '9-12')$$,
  '42501', null, 'nor reset it'
);
select pg_temp.sign_in('b8000000-0000-4000-8000-000000000002');
select throws_ok(
  $$select * from oai.get_kid_prompt('b8000000-0000-4000-8000-000000000003')$$,
  '42501', null, 'an adult who is not the admin cannot either'
);

select pg_temp.sign_in('b8000000-0000-4000-8000-000000000001');
select oai.reset_kid_prompt('b8000000-0000-4000-8000-000000000003', '9-12');
select is(
  (select style from oai.get_kid_prompt('b8000000-0000-4000-8000-000000000003')), null,
  'reset brings back the text of the group'
);
select oai.set_kid_prompt('b8000000-0000-4000-8000-000000000003', '9-12', 'x', 'x');

reset role;
delete from auth.users where id = 'b8000000-0000-4000-8000-000000000003';
select is((select count(*) from oai.kid_prompts), 0::bigint, 'the texts go with the profile');

select * from finish();
rollback;
