-- The bucket of the drawn pictures and its policies (ADR-004). Rolled back at
-- the end; independent of seed.sql.
begin;

create extension if not exists pgtap with schema extensions;

select plan(15);

select results_eq(
  $$ select public, file_size_limit, allowed_mime_types from storage.buckets
     where id = 'oai-images' $$,
  $$ values (false, 5242880::bigint, array['image/webp']) $$,
  'oai-images is private and takes only small WebP files'
);

-- A (kid), B (adult), C (deactivated), D (account without a profile).
insert into auth.users (id, email) values
  ('a0000000-0000-4000-8000-000000000011', 'img-a@example.test'),
  ('b0000000-0000-4000-8000-000000000012', 'img-b@example.test'),
  ('c0000000-0000-4000-8000-000000000013', 'img-c@example.test'),
  ('d0000000-0000-4000-8000-000000000014', 'img-d@example.test');
select oai.add_member('img-a@example.test', 'A', 'kid', 'fake-key-a');
select oai.add_member('img-b@example.test', 'B', 'adult', 'fake-key-b');
select oai.add_member('img-c@example.test', 'C', 'kid', 'fake-key-c');
select oai.set_active('img-c@example.test', false);

-- Written the way oai-chat writes them; the last one is another bucket's file
-- under A's folder name.
insert into storage.buckets (id, name) values ('other-bucket', 'other-bucket');
set local role service_role;
insert into storage.objects (bucket_id, name) values
  ('oai-images', 'a0000000-0000-4000-8000-000000000011/t/m.webp'),
  ('oai-images', 'b0000000-0000-4000-8000-000000000012/t/m.webp'),
  ('oai-images', 'c0000000-0000-4000-8000-000000000013/t/m.webp'),
  ('oai-images', 'd0000000-0000-4000-8000-000000000014/t/m.webp'),
  ('other-bucket', 'a0000000-0000-4000-8000-000000000011/t/m.webp');
reset role;

-- Storage forbids plain deletes on its tables; this is what its API sets.
set local storage.allow_delete_query = 'true';

set local role authenticated;
set local request.jwt.claims = '{"sub": "a0000000-0000-4000-8000-000000000011", "role": "authenticated"}';

select results_eq(
  'select bucket_id, name from storage.objects',
  $$ values ('oai-images', 'a0000000-0000-4000-8000-000000000011/t/m.webp') $$,
  'A sees only the own picture'
);
select throws_ok(
  $$ insert into storage.objects (bucket_id, name)
     values ('oai-images', 'a0000000-0000-4000-8000-000000000011/t/new.webp') $$,
  '42501', null, 'A cannot upload'
);
select is_empty(
  $$ update storage.objects set name = name || 'x' returning 1 $$,
  'A cannot overwrite or move a file'
);
select is_empty(
  $$ delete from storage.objects
     where name like 'b0000000%' or bucket_id = 'other-bucket' returning 1 $$,
  'A cannot delete the picture of B or a file of another bucket'
);

set local request.jwt.claims = '{"sub": "c0000000-0000-4000-8000-000000000013", "role": "authenticated"}';
select is_empty('select 1 from storage.objects', 'a deactivated member sees nothing');
select is_empty(
  'delete from storage.objects returning 1',
  'a deactivated member deletes nothing'
);

set local request.jwt.claims = '{"sub": "d0000000-0000-4000-8000-000000000014", "role": "authenticated"}';
select is_empty('select 1 from storage.objects', 'an account without a profile sees nothing');
select is_empty(
  'delete from storage.objects returning 1',
  'an account without a profile deletes nothing'
);

set local role anon;
set local request.jwt.claims = '{"role": "anon"}';
select is_empty('select 1 from storage.objects', 'anon sees nothing');
select is_empty('delete from storage.objects returning 1', 'anon deletes nothing');
select throws_ok(
  $$ insert into storage.objects (bucket_id, name) values ('oai-images', 'x.webp') $$,
  '42501', null, 'anon cannot upload'
);

set local role authenticated;
set local request.jwt.claims = '{"sub": "a0000000-0000-4000-8000-000000000011", "role": "authenticated"}';
select is_empty(
  'delete from storage.objects returning 1',
  'a kid cannot delete even the own picture'
);

set local request.jwt.claims = '{"sub": "b0000000-0000-4000-8000-000000000012", "role": "authenticated"}';
select results_eq(
  'delete from storage.objects returning name',
  $$ values ('b0000000-0000-4000-8000-000000000012/t/m.webp') $$,
  'an adult deletes the own picture and nothing else'
);

reset role;
select results_eq(
  $$ select count(*) from storage.objects
     where bucket_id in ('oai-images', 'other-bucket') $$,
  $$ values (4::bigint) $$,
  'every other file is still there'
);

select * from finish();
rollback;
