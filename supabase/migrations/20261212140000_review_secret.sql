-- V3-02b: the shared secret between the Cron Worker and oai-review lives in Vault,
-- like the other keys of the project, so the shared server's compose file needs no
-- new variable. The secret itself is stored by hand, never by a migration.

-- The only way for oai-review to read it. Returns null while none is stored.
create function oai.get_review_secret()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select s.decrypted_secret
  from vault.decrypted_secrets s
  where s.name = 'oai_review_secret';
$$;

revoke all on function oai.get_review_secret() from public, anon, authenticated;
grant execute on function oai.get_review_secret() to service_role;
