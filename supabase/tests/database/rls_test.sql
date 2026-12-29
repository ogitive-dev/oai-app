-- Policies, grants and functions of the oai schema. Everything runs in one
-- transaction that is rolled back; the data below is independent of seed.sql.
begin;

create extension if not exists pgtap with schema extensions;

select no_plan();

-- Fixtures: A (kid), B (adult), C (will be deactivated), D (account of another
-- project on the shared server, no profile).
insert into auth.users (id, email) values
  ('a0000000-0000-4000-8000-000000000001', 'rls-a@example.test'),
  ('b0000000-0000-4000-8000-000000000002', 'rls-b@example.test'),
  ('c0000000-0000-4000-8000-000000000003', 'rls-c@example.test'),
  ('d0000000-0000-4000-8000-000000000004', 'rls-d@example.test');

-- add_member -------------------------------------------------------------------

select is(
  oai.add_member(' RLS-A@example.test ', 'A', 'kid', 'fake-key-a'),
  'a0000000-0000-4000-8000-000000000001'::uuid,
  'add_member returns the auth user id and ignores case and spaces in the email'
);
select lives_ok(
  $$ select oai.add_member('rls-b@example.test', 'B', 'adult', 'fake-key-b') $$,
  'add_member adds an adult'
);
select lives_ok(
  $$ select oai.add_member('rls-c@example.test', 'C', 'kid', 'fake-key-c', 'sr-Cyrl', 1000) $$,
  'add_member accepts a language and a plan'
);

select results_eq(
  $$ select email, role, ui_locale, monthly_plan, active, theme from oai.profiles
     where email like 'rls-%' order by email $$,
  $$ values
    ('rls-a@example.test', 'kid', 'sr-Latn', 3780000::bigint, true, null::text),
    ('rls-b@example.test', 'adult', 'tr', 3780000::bigint, true, null::text),
    ('rls-c@example.test', 'kid', 'sr-Cyrl', 1000::bigint, true, null::text) $$,
  'profiles get the defaults of their role'
);

select throws_ok(
  $$ select oai.add_member('nobody@example.test', 'N', 'kid', 'fake-key') $$,
  'P0001', null, 'add_member refuses an email without an auth user'
);
select throws_ok(
  $$ select oai.add_member('rls-a@example.test', 'A', 'admin', 'fake-key-other') $$,
  'P0001', null, 'add_member refuses to overwrite a profile'
);
select throws_ok(
  $$ select oai.add_member('rls-d@example.test', 'D', 'kid', '  ') $$,
  'P0001', null, 'add_member refuses an empty key'
);
select throws_ok(
  $$ select oai.add_member('rls-d@example.test', 'D', 'parent', 'fake-key-d') $$,
  '23514', null, 'add_member refuses an unknown role'
);
select is_empty(
  $$ select 1 from oai.profiles where email = 'rls-d@example.test' $$,
  'a failed add_member leaves no profile behind'
);

-- Conversations of A, B and C, written the way oai-chat writes them.
insert into oai.threads (id, owner_id, title, updated_at) values
  ('a1000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000001', 'A one', '2000-01-01'),
  ('a1000000-0000-4000-8000-000000000002', 'a0000000-0000-4000-8000-000000000001', 'A two', '2000-01-01'),
  ('b1000000-0000-4000-8000-000000000001', 'b0000000-0000-4000-8000-000000000002', 'B one', '2000-01-01'),
  ('c1000000-0000-4000-8000-000000000001', 'c0000000-0000-4000-8000-000000000003', 'C one', '2000-01-01');

set local role service_role;

select lives_ok(
  $$ insert into oai.messages (id, thread_id, role, content) values
    ('a2000000-0000-4000-8000-000000000001', 'a1000000-0000-4000-8000-000000000001', 'user', 'question of A'),
    ('a2000000-0000-4000-8000-000000000002', 'a1000000-0000-4000-8000-000000000001', 'assistant', 'answer to A'),
    ('b2000000-0000-4000-8000-000000000001', 'b1000000-0000-4000-8000-000000000001', 'user', 'question of B'),
    ('c2000000-0000-4000-8000-000000000001', 'c1000000-0000-4000-8000-000000000001', 'user', 'question of C') $$,
  'service_role writes messages'
);
select lives_ok(
  $$ insert into oai.usage (profile_id, message_id, model, tokens_in, tokens_out, credits) values
    ('a0000000-0000-4000-8000-000000000001', 'a2000000-0000-4000-8000-000000000002', 'test-model', 10, 20, 108.5),
    ('b0000000-0000-4000-8000-000000000002', null, 'test-model', 1, 1, 6),
    ('c0000000-0000-4000-8000-000000000003', null, 'test-model', 1, 1, 6) $$,
  'service_role writes usage, also without a message'
);
select is(
  (select updated_at from oai.threads where id = 'a1000000-0000-4000-8000-000000000001'),
  now(),
  'a new message updates the conversation time'
);

-- Schema-wide guards ------------------------------------------------------------

reset role;

select is_empty(
  $$ select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'oai' and c.relkind in ('r', 'p') and not c.relrowsecurity $$,
  'every table in oai has row level security'
);
select is_empty(
  $$ select p.proname, r.rolname
     from pg_proc p
     join pg_namespace n on n.oid = p.pronamespace
     cross join (values ('anon'), ('authenticated')) r (rolname)
     where n.nspname = 'oai' and has_function_privilege(r.rolname, p.oid, 'execute')
       -- The one member-facing function: a kid's soft delete (D-049).
       and not (p.proname = 'hide_thread' and r.rolname = 'authenticated')
       -- The helper of the recipients' policies (V3-02); it answers only about the caller.
       and not (p.proname = 'can_review' and r.rolname = 'authenticated')
       -- The two reads of the parents' screen (V3-03); both answer only for a recipient.
       and not (p.proname in ('review_children', 'flagged_messages') and r.rolname = 'authenticated')
       -- The unread urgent flags of a recipient (V3-04); invoker rights under RLS.
       and not (p.proname in ('unread_urgent', 'mark_thread_read') and r.rolname = 'authenticated')
       -- The admin's "Family" screen (P01); both refuse anyone but an active admin.
       and not (p.proname in ('family_overview', 'update_kid') and r.rolname = 'authenticated')
       -- The admin's edit of a kid's prompt (#88); they refuse anyone but an active admin.
       and not (p.proname in ('get_settings', 'set_settings') and r.rolname = 'authenticated')
     and p.proname <> 'contact_name'
     and not (p.proname in ('get_kid_prompt', 'set_kid_prompt', 'reset_kid_prompt')
         and r.rolname = 'authenticated') $$,
  'anon and authenticated cannot execute any function in oai, but hide_thread, can_review, review_children, flagged_messages, unread_urgent, mark_thread_read, family_overview, update_kid, the three kid prompt functions and the settings for authenticated, and contact_name'
);
select ok(
  not has_function_privilege('anon', 'oai.hide_thread(uuid)', 'execute'),
  'anon cannot hide a conversation'
);
select ok(
  has_function_privilege('service_role', 'oai.get_onemin_key(uuid)', 'execute'),
  'service_role can execute get_onemin_key'
);
select is_empty(
  $$ select f from (values
       ('oai.add_member(text, text, text, text, text, bigint, text)'),
       ('oai.set_active(text, boolean)'),
       ('oai.set_onemin_key(text, text)')) v (f)
     where has_function_privilege('service_role', f, 'execute') $$,
  'service_role cannot execute the onboarding functions'
);
-- service_role can read Vault in SQL (a Supabase default); over REST nobody can,
-- because `vault` is not an API schema.
select is_empty(
  $$ select r from (values ('anon'), ('authenticated')) v (r)
     where has_table_privilege(r, 'vault.decrypted_secrets', 'select') $$,
  'anon and authenticated cannot read Vault'
);
select is_empty(
  $$ select c.relname, r.rolname
     from pg_class c
     join pg_namespace n on n.oid = c.relnamespace
     cross join (values ('anon'), ('authenticated')) r (rolname)
     where n.nspname = 'oai' and c.relkind in ('r', 'p')
       and has_table_privilege(r.rolname, c.oid, 'truncate') $$,
  'anon and authenticated cannot truncate any table in oai'
);
-- A table from a later migration gets its grants from the default privileges.
create table oai.later_table (id int);
select is_empty(
  $$ select r from (values ('anon'), ('authenticated')) v (r)
     where has_table_privilege(r, 'oai.later_table', 'truncate') $$,
  'anon and authenticated cannot truncate a table created later'
);
select ok(
  has_table_privilege('authenticated', 'oai.later_table', 'select'),
  'a table created later keeps the rest of grant model A'
);
drop table oai.later_table;

-- Member A ----------------------------------------------------------------------

set local role authenticated;
set local request.jwt.claims = '{"sub": "a0000000-0000-4000-8000-000000000001", "role": "authenticated"}';

select results_eq(
  'select email from oai.profiles',
  $$ values ('rls-a@example.test') $$,
  'A sees only the own profile'
);
select results_eq(
  'select title from oai.threads order by title',
  $$ values ('A one'), ('A two') $$,
  'A sees only the own conversations'
);
select results_eq(
  'select content from oai.messages order by content',
  $$ values ('answer to A'), ('question of A') $$,
  'A sees only the own messages'
);
select is_empty('select 1 from oai.usage', 'A cannot see usage, not even the own');

select throws_ok(
  $$ select oai.get_onemin_key('a0000000-0000-4000-8000-000000000001') $$,
  '42501', null, 'authenticated cannot call get_onemin_key'
);
select throws_ok(
  $$ select oai.add_member('rls-d@example.test', 'D', 'admin', 'fake-key-d') $$,
  '42501', null, 'authenticated cannot call add_member'
);
select throws_ok(
  $$ select oai.set_active('rls-b@example.test', false) $$,
  '42501', null, 'authenticated cannot call set_active'
);
select throws_ok(
  $$ select oai.set_onemin_key('rls-b@example.test', 'fake-key') $$,
  '42501', null, 'authenticated cannot call set_onemin_key'
);

select throws_ok(
  $$ update oai.profiles set role = 'admin' $$,
  '42501', null, 'A cannot change the role'
);
select throws_ok(
  $$ update oai.profiles set active = true $$,
  '42501', null, 'A cannot change active'
);
select throws_ok(
  $$ update oai.profiles set monthly_plan = 999999999 $$,
  '42501', null, 'A cannot change the plan'
);
select throws_ok(
  $$ insert into oai.profiles (id, email, display_name, role, monthly_plan)
     values ('d0000000-0000-4000-8000-000000000004', 'rls-d@example.test', 'D', 'admin', 1) $$,
  '42501', null, 'A cannot create a profile'
);
select throws_ok(
  'delete from oai.profiles', '42501', null, 'A cannot delete a profile'
);
select throws_ok(
  $$ insert into oai.threads (owner_id) values ('a0000000-0000-4000-8000-000000000001') $$,
  '42501', null, 'A cannot create a conversation directly'
);
select throws_ok(
  $$ insert into oai.messages (thread_id, role, content)
     values ('a1000000-0000-4000-8000-000000000001', 'assistant', 'made up') $$,
  '42501', null, 'A cannot write messages'
);
select throws_ok(
  $$ insert into oai.usage (profile_id, model, credits)
     values ('a0000000-0000-4000-8000-000000000001', 'test-model', 0) $$,
  '42501', null, 'A cannot write usage'
);
select throws_ok(
  $$ update oai.threads set owner_id = 'b0000000-0000-4000-8000-000000000002'
     where id = 'a1000000-0000-4000-8000-000000000001' $$,
  '42501', null, 'A cannot give a conversation to B'
);

-- Writes that row level security silently limits to zero rows.
select is_empty(
  $$ update oai.threads set title = 'taken'
     where id = 'b1000000-0000-4000-8000-000000000001' returning 1 $$,
  'A cannot rename a conversation of B'
);
select is_empty(
  $$ delete from oai.threads
     where id = 'b1000000-0000-4000-8000-000000000001' returning 1 $$,
  'A cannot delete a conversation of B'
);
select is_empty(
  $$ update oai.messages set content = 'changed' returning 1 $$,
  'A cannot change messages'
);
select is_empty(
  $$ delete from oai.messages returning 1 $$,
  'A cannot delete single messages'
);
select is_empty(
  $$ delete from oai.usage returning 1 $$,
  'A cannot delete usage'
);
select is_empty(
  $$ update oai.profiles set theme = 'bordo'
     where id = 'b0000000-0000-4000-8000-000000000002' returning 1 $$,
  'A cannot change the theme of B'
);

-- What A may do.
select results_eq(
  $$ update oai.profiles set theme = 'plava' returning email, theme $$,
  $$ values ('rls-a@example.test', 'plava') $$,
  'A changes the own theme'
);
select results_eq(
  $$ update oai.threads set title = 'A renamed'
     where id = 'a1000000-0000-4000-8000-000000000002' returning title $$,
  $$ values ('A renamed') $$,
  'A renames an own conversation'
);
select is_empty(
  $$ delete from oai.threads
     where id = 'a1000000-0000-4000-8000-000000000001' returning 1 $$,
  'A (kid) cannot delete a conversation for good'
);
select lives_ok(
  $$ select oai.hide_thread('a1000000-0000-4000-8000-000000000001') $$,
  'A (kid) hides an own conversation'
);
select is_empty(
  $$ select 1 from oai.threads where id = 'a1000000-0000-4000-8000-000000000001' $$,
  'A no longer sees the hidden conversation'
);
select is_empty(
  $$ select 1 from oai.messages where thread_id = 'a1000000-0000-4000-8000-000000000001' $$,
  'A no longer sees the messages of the hidden conversation'
);
select throws_ok(
  $$ update oai.threads set deleted_at = null
     where id = 'a1000000-0000-4000-8000-000000000001' $$,
  '42501', null, 'A cannot bring a hidden conversation back'
);
select lives_ok(
  $$ select oai.hide_thread('b1000000-0000-4000-8000-000000000001') $$,
  'hide_thread on a conversation of B is a no-op for A'
);

reset role;

select is(
  (select count(*)::int from oai.threads where id = 'a1000000-0000-4000-8000-000000000001' and deleted_at is not null),
  1,
  'the hidden conversation row stays'
);
select ok(
  exists (select 1 from oai.messages where thread_id = 'a1000000-0000-4000-8000-000000000001'),
  'the messages of the hidden conversation stay'
);
select is(
  (select credits from oai.usage where profile_id = 'a0000000-0000-4000-8000-000000000001'),
  108.5,
  'hiding a conversation keeps its usage'
);

-- Member B ----------------------------------------------------------------------

set local role authenticated;
set local request.jwt.claims = '{"sub": "b0000000-0000-4000-8000-000000000002", "role": "authenticated"}';

select results_eq(
  'select email, theme from oai.profiles',
  $$ values ('rls-b@example.test', null::text) $$,
  'B sees only the own profile, unchanged by A'
);
select results_eq(
  'select title from oai.threads',
  $$ values ('B one') $$,
  'B sees only the own conversation, unchanged by A'
);
select results_eq(
  'select content from oai.messages',
  $$ values ('question of B') $$,
  'B sees only the own message'
);
select results_eq(
  $$ delete from oai.threads
     where id = 'b1000000-0000-4000-8000-000000000001' returning title $$,
  $$ values ('B one') $$,
  'B (adult) deletes an own conversation for good'
);

reset role;

select is_empty(
  $$ select 1 from oai.messages where thread_id = 'b1000000-0000-4000-8000-000000000001' $$,
  'deleting for good deletes the messages too'
);

set local role authenticated;
set local request.jwt.claims = '{"sub": "b0000000-0000-4000-8000-000000000002", "role": "authenticated"}';

-- Account without a profile (D) --------------------------------------------------

set local request.jwt.claims = '{"sub": "d0000000-0000-4000-8000-000000000004", "role": "authenticated"}';

select is_empty('select 1 from oai.profiles', 'an account without a profile sees no profile');
select is_empty('select 1 from oai.threads', 'an account without a profile sees no conversation');
select is_empty('select 1 from oai.messages', 'an account without a profile sees no message');
select is_empty('select 1 from oai.usage', 'an account without a profile sees no usage');

-- Not signed in ------------------------------------------------------------------

set local role anon;
set local request.jwt.claims = '{"role": "anon"}';

select is_empty('select 1 from oai.profiles', 'anon sees no profile');
select is_empty('select 1 from oai.threads', 'anon sees no conversation');
select is_empty('select 1 from oai.messages', 'anon sees no message');
select is_empty('select 1 from oai.usage', 'anon sees no usage');
select is_empty('delete from oai.threads returning 1', 'anon deletes nothing');
select throws_ok(
  $$ update oai.profiles set theme = 'dark' $$,
  '42501', null, 'anon cannot change a profile'
);
select throws_ok(
  $$ select oai.get_onemin_key('a0000000-0000-4000-8000-000000000001') $$,
  '42501', null, 'anon cannot call get_onemin_key'
);
select throws_ok(
  $$ select oai.add_member('rls-d@example.test', 'D', 'admin', 'fake-key-d') $$,
  '42501', null, 'anon cannot call add_member'
);
select throws_ok(
  $$ select oai.set_active('rls-b@example.test', false) $$,
  '42501', null, 'anon cannot call set_active'
);
select throws_ok(
  $$ select oai.set_onemin_key('rls-b@example.test', 'fake-key') $$,
  '42501', null, 'anon cannot call set_onemin_key'
);

-- service_role --------------------------------------------------------------------

set local role service_role;

select is(
  oai.get_onemin_key('a0000000-0000-4000-8000-000000000001'),
  'fake-key-a',
  'service_role reads the key of an active member'
);
select is(
  oai.get_onemin_key('c0000000-0000-4000-8000-000000000003'),
  'fake-key-c',
  'every member has an own key'
);
select is(
  oai.get_onemin_key('d0000000-0000-4000-8000-000000000004'),
  null,
  'there is no key without a profile'
);
select throws_ok(
  $$ select oai.add_member('rls-d@example.test', 'D', 'admin', 'fake-key-d') $$,
  '42501', null, 'service_role cannot call add_member'
);
select throws_ok(
  $$ select oai.set_active('rls-b@example.test', false) $$,
  '42501', null, 'service_role cannot call set_active'
);

-- Key rotation --------------------------------------------------------------------

reset role;

select lives_ok(
  $$ select oai.set_onemin_key('rls-a@example.test', 'fake-key-a2') $$,
  'set_onemin_key replaces a key'
);
select is(
  oai.get_onemin_key('a0000000-0000-4000-8000-000000000001'),
  'fake-key-a2',
  'the new key is returned'
);
select throws_ok(
  $$ select oai.set_onemin_key('rls-d@example.test', 'fake-key-d') $$,
  'P0001', null, 'set_onemin_key refuses an email without a profile'
);

-- Deactivated member (C) -----------------------------------------------------------

select lives_ok(
  $$ select oai.set_active('RLS-C@example.test', false) $$,
  'set_active turns access off'
);
select throws_ok(
  $$ select oai.set_active('nobody@example.test', false) $$,
  'P0001', null, 'set_active refuses an unknown email'
);

set local role service_role;

select is(
  oai.get_onemin_key('c0000000-0000-4000-8000-000000000003'),
  null,
  'there is no key for a deactivated member'
);

set local role authenticated;
set local request.jwt.claims = '{"sub": "c0000000-0000-4000-8000-000000000003", "role": "authenticated"}';

select is_empty('select 1 from oai.profiles', 'a deactivated member does not see the own profile');
select is_empty('select 1 from oai.threads', 'a deactivated member sees no conversation');
select is_empty('select 1 from oai.messages', 'a deactivated member sees no message');
select is_empty('select 1 from oai.usage', 'a deactivated member sees no usage');
select is_empty(
  $$ update oai.profiles set theme = 'dark' returning 1 $$,
  'a deactivated member cannot change the theme'
);
select is_empty(
  $$ update oai.threads set title = 'changed' returning 1 $$,
  'a deactivated member cannot rename'
);
select is_empty(
  'delete from oai.threads returning 1',
  'a deactivated member cannot delete'
);
select throws_ok(
  $$ select oai.set_active('rls-c@example.test', true) $$,
  '42501', null, 'a deactivated member cannot turn access back on'
);

reset role;

select oai.set_active('rls-c@example.test', true);

set local role authenticated;

select results_eq(
  'select title from oai.threads',
  $$ values ('C one') $$,
  'turning access back on restores the conversations'
);

reset role;

select * from finish();
rollback;
