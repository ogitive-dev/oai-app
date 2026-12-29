-- Row level security does not apply to TRUNCATE, so the client roles must not hold
-- it. This narrows grant model A for the tables that exist and for those postgres
-- creates in oai later.
revoke truncate on all tables in schema oai from anon, authenticated;
alter default privileges for role postgres in schema oai
  revoke truncate on tables from anon, authenticated;
