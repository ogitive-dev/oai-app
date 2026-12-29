-- Initial OAI tables, grants, row level security and the functions around
-- the 1min.ai keys in Vault (D-005, D-006, D-007, D-012;
-- ADR-002). The schema itself comes from the previous migration.

create extension if not exists supabase_vault with schema vault;

-- Tables ----------------------------------------------------------------------

-- One row per family member. No row, or active = false, means no access.
create table oai.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text not null unique,
  display_name text not null check (btrim(display_name) <> ''),
  role text not null check (role in ('admin', 'adult', 'kid')),
  ui_locale text not null default 'sr-Latn'
    check (ui_locale in ('sr-Latn', 'sr-Cyrl', 'tr')),
  -- D-035; null follows the system light/dark setting.
  theme text check (
    theme in ('light', 'dark', 'plava', 'zelena', 'braon', 'bordo', 'ljubicasta')
  ),
  -- Credits per month, used for warnings only (D-017, D-030). The hard stop is in 1min.
  monthly_plan bigint not null check (monthly_plan > 0),
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table oai.threads (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references oai.profiles (id) on delete cascade,
  -- Null until the first exchange gets a title.
  title text,
  created_at timestamptz not null default now(),
  -- Time of the last message; the drawer groups conversations by it.
  updated_at timestamptz not null default now()
);

create index threads_owner_updated_idx on oai.threads (owner_id, updated_at desc);

create table oai.messages (
  id uuid primary key default gen_random_uuid(),
  thread_id uuid not null references oai.threads (id) on delete cascade,
  role text not null check (role in ('user', 'assistant')),
  content text not null default '',
  -- Storage path of a drawn picture, never a URL (ADR-004).
  image_path text,
  -- 'stopped' and 'error' mark an answer that was cut short (ADR-003).
  status text not null default 'complete'
    check (status in ('complete', 'stopped', 'error')),
  created_at timestamptz not null default now()
);

create index messages_thread_created_idx on oai.messages (thread_id, created_at);

-- Spending, one row per paid call (D-016).
create table oai.usage (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references oai.profiles (id) on delete cascade,
  -- Deliberately not a foreign key: a call can be charged without a saved message,
  -- and deleting a conversation must not give the quota back (ADR-003).
  message_id uuid,
  model text not null,
  tokens_in integer not null default 0 check (tokens_in >= 0),
  tokens_out integer not null default 0 check (tokens_out >= 0),
  credits numeric not null check (credits >= 0),
  created_at timestamptz not null default now()
);

create index usage_profile_created_idx on oai.usage (profile_id, created_at);

-- A new message moves its conversation to the top.
create function oai.touch_thread()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  update oai.threads set updated_at = now() where id = new.thread_id;
  return null;
end;
$$;

revoke all on function oai.touch_thread() from public, anon, authenticated;

create trigger messages_touch_thread
after insert on oai.messages
for each row execute function oai.touch_thread();

-- Grants: model A (server playbook §3.1), row level security is the gate -------

grant usage on schema oai to anon, authenticated, service_role;
grant all on all tables in schema oai to anon, authenticated, service_role;
grant usage on all sequences in schema oai to anon, authenticated, service_role;
alter default privileges for role postgres in schema oai
  grant all on tables to anon, authenticated, service_role;
alter default privileges for role postgres in schema oai
  grant usage on sequences to anon, authenticated, service_role;

-- One exception to model A: a policy cannot limit columns, and a member may change
-- nothing in their own profile but the theme (not role, active or monthly_plan).
revoke insert, update, delete, truncate on oai.profiles from anon, authenticated;
grant update (theme) on oai.profiles to authenticated;

-- Row level security -----------------------------------------------------------

alter table oai.profiles enable row level security;
alter table oai.threads enable row level security;
alter table oai.messages enable row level security;
alter table oai.usage enable row level security;

-- Anything without a policy is denied. anon has no policy at all. Messages and
-- usage are written only by oai-chat (service_role bypasses row level security).

create policy profiles_select_own on oai.profiles
for select to authenticated
using (id = (select auth.uid()) and active);

create policy profiles_update_own on oai.profiles
for update to authenticated
using (id = (select auth.uid()) and active)
with check (id = (select auth.uid()) and active);

-- The subqueries below run under the policies above, so a deactivated profile
-- matches nothing.

create policy threads_select_own on oai.threads
for select to authenticated
using (
  owner_id = (select auth.uid())
  and exists (select 1 from oai.profiles p where p.id = owner_id and p.active)
);

create policy threads_update_own on oai.threads
for update to authenticated
using (
  owner_id = (select auth.uid())
  and exists (select 1 from oai.profiles p where p.id = owner_id and p.active)
)
with check (
  owner_id = (select auth.uid())
  and exists (select 1 from oai.profiles p where p.id = owner_id and p.active)
);

create policy threads_delete_own on oai.threads
for delete to authenticated
using (
  owner_id = (select auth.uid())
  and exists (select 1 from oai.profiles p where p.id = owner_id and p.active)
);

create policy messages_select_own on oai.messages
for select to authenticated
using (
  exists (
    select 1 from oai.threads t
    where t.id = thread_id and t.owner_id = (select auth.uid())
  )
);

-- No policy on oai.usage: members never see credits (D-016).

-- 1min.ai keys (D-007, ADR-002) -------------------------------------------------

-- The only way to read a key; for oai-chat. Returns null for an unknown or
-- deactivated profile.
create function oai.get_onemin_key(p_profile_id uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select s.decrypted_secret
  from oai.profiles p
  join vault.decrypted_secrets s on s.name = 'oai_onemin_' || p.id::text
  where p.id = p_profile_id and p.active;
$$;

revoke all on function oai.get_onemin_key(uuid) from public, anon, authenticated;
grant execute on function oai.get_onemin_key(uuid) to service_role;

-- Onboarding (D-012): for postgres only, from the Studio SQL editor -------------

-- Stores a member's key, or replaces it after a rotation. Error messages must
-- never contain the key.
create function oai.set_onemin_key(p_email text, p_onemin_key text)
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_profile_id uuid;
  v_name text;
  v_secret_id uuid;
begin
  if coalesce(btrim(p_onemin_key), '') = '' then
    raise exception 'The 1min.ai key is empty';
  end if;

  select id into v_profile_id
  from oai.profiles
  where email = lower(btrim(p_email));

  if v_profile_id is null then
    raise exception 'No profile with email %', p_email;
  end if;

  v_name := 'oai_onemin_' || v_profile_id::text;
  select id into v_secret_id from vault.secrets where name = v_name;

  if v_secret_id is null then
    perform vault.create_secret(btrim(p_onemin_key), v_name, 'OAI 1min.ai key');
  else
    perform vault.update_secret(v_secret_id, btrim(p_onemin_key));
  end if;
end;
$$;

-- Creates the profile of an existing auth user (Studio > Add user) and stores
-- the key. The default language follows the role (D-014), and the default plan
-- is the plan per child (D-017).
create function oai.add_member(
  p_email text,
  p_display_name text,
  p_role text,
  p_onemin_key text,
  p_ui_locale text default null,
  p_monthly_plan bigint default 3780000
)
returns uuid
language plpgsql
set search_path = ''
as $$
declare
  v_email text := lower(btrim(p_email));
  v_user_id uuid;
begin
  select id into v_user_id
  from auth.users
  where lower(email) = v_email and deleted_at is null and not is_sso_user;

  if v_user_id is null then
    raise exception 'No auth user with email %. Create it first: Studio > Authentication > Add user', p_email;
  end if;

  if exists (select 1 from oai.profiles where id = v_user_id) then
    raise exception 'A profile for % already exists. To replace the key use oai.set_onemin_key', p_email;
  end if;

  insert into oai.profiles (id, email, display_name, role, ui_locale, monthly_plan)
  values (
    v_user_id,
    v_email,
    btrim(p_display_name),
    p_role,
    coalesce(p_ui_locale, case p_role when 'adult' then 'tr' else 'sr-Latn' end),
    p_monthly_plan
  );

  perform oai.set_onemin_key(v_email, p_onemin_key);

  return v_user_id;
end;
$$;

-- Turns a member's access off or back on, effective immediately (D-011).
create function oai.set_active(p_email text, p_active boolean)
returns void
language plpgsql
set search_path = ''
as $$
begin
  update oai.profiles set active = p_active where email = lower(btrim(p_email));

  if not found then
    raise exception 'No profile with email %', p_email;
  end if;
end;
$$;

revoke all on function oai.set_onemin_key(text, text)
  from public, anon, authenticated, service_role;
revoke all on function oai.add_member(text, text, text, text, text, bigint)
  from public, anon, authenticated, service_role;
revoke all on function oai.set_active(text, boolean)
  from public, anon, authenticated, service_role;
