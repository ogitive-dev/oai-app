-- #92: no provider is required. A member can be added without a 1min key, and on
-- an instance without 1min a kid is answered by Claude.

-- As before, but the key may be left out: add_member(email, name, role).
create or replace function oai.add_member(
  p_email text,
  p_display_name text,
  p_role text,
  p_onemin_key text default null,
  p_ui_locale text default null,
  p_monthly_plan bigint default 3780000,
  p_age_group text default null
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

  insert into oai.profiles (id, email, display_name, role, ui_locale, monthly_plan, age_group)
  values (
    v_user_id,
    v_email,
    btrim(p_display_name),
    p_role,
    coalesce(p_ui_locale, case p_role when 'adult' then 'tr' else 'sr-Latn' end),
    p_monthly_plan,
    p_age_group
  );

  if p_onemin_key is not null then
    perform oai.set_onemin_key(v_email, p_onemin_key);
  end if;

  return v_user_id;
end;
$$;

-- A kid gets the Claude key only without a 1min key of their own, that is where
-- Claude is what answers them. "Power" stays closed to kids in oai-chat.
create or replace function oai.get_claude_key(p_profile_id uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select s.decrypted_secret
  from oai.profiles p
  join vault.decrypted_secrets s on s.name = 'oai_claude'
  where p.id = p_profile_id and p.active
    and (
      p.role in ('adult', 'admin')
      or not exists (
        select 1 from vault.secrets k where k.name = 'oai_onemin_' || p.id::text
      )
    );
$$;
