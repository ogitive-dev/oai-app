-- A drawn picture may be deleted only by the roles that may delete a
-- conversation (threads_delete_own): a kid's stay until the retention removes
-- them. storage.objects is shared, so only this policy is replaced.
drop policy oai_images_delete_own on storage.objects;

create policy oai_images_delete_own on storage.objects
for delete to authenticated
using (
  bucket_id = 'oai-images'
  and (storage.foldername(name))[1] = (select auth.uid())::text
  and exists (
    select 1 from oai.profiles p
    where p.id = (select auth.uid()) and p.active and p.role in ('adult', 'admin')
  )
);
