-- Storage of the pictures drawn in "Nacrtaj" mode (ADR-004, D-018). The bucket
-- row and the policies on storage.objects are the only objects outside schema
-- oai; both tables are shared with every project on the server, so everything
-- here names this bucket.

-- Private, WebP only, 5 MiB: far above a 1024×1024 picture.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('oai-images', 'oai-images', false, 5242880, array['image/webp']);

-- Files are at <owner_id>/<thread_id>/<message_id>.webp. A member may read and
-- delete their own while active; only oai-chat writes them (service_role
-- bypasses row level security), so there is no insert or update policy. The
-- subquery runs under the policies of oai.profiles.

create policy oai_images_select_own on storage.objects
for select to authenticated
using (
  bucket_id = 'oai-images'
  and (storage.foldername(name))[1] = (select auth.uid())::text
  and exists (
    select 1 from oai.profiles p where p.id = (select auth.uid()) and p.active
  )
);

create policy oai_images_delete_own on storage.objects
for delete to authenticated
using (
  bucket_id = 'oai-images'
  and (storage.foldername(name))[1] = (select auth.uid())::text
  and exists (
    select 1 from oai.profiles p where p.id = (select auth.uid()) and p.active
  )
);
