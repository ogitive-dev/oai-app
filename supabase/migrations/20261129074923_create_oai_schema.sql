-- Schema for all OAI objects (D-005). It is listed in the API schemas,
-- and PostgREST cannot load its schema cache while a listed schema is missing:
-- create it before `oai` is added to config.toml / PGRST_DB_SCHEMAS.
-- Tables, grants and RLS policies come in later migrations.
create schema if not exists oai;
