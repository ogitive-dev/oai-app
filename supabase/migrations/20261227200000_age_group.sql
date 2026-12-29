-- #86: the age group of a kid, a range and never a date of birth. null keeps
-- today's prompt. The table allows it on a kid only, and only the admin changes
-- it (oai.update_kid): authenticated may update nothing but the theme (§10).
alter table oai.profiles
  add column age_group text,
  add constraint profiles_age_group_check check (age_group in ('6-8', '9-12', '13-17')),
  add constraint profiles_age_group_kid_check check (age_group is null or role = 'kid');

-- The three functions get the group. Their arguments or columns change, so they
-- are dropped and created again, with the same grants.
drop function oai.family_overview();
drop function oai.update_kid(uuid, boolean, bigint, text);
drop function oai.add_member(text, text, text, text, text, bigint);

create function oai.family_overview()
returns table (
  id uuid,
  display_name text,
  role text,
  monthly_plan bigint,
  monthly_usd_plan numeric,
  review_enabled boolean,
  fixed_strength text,
  age_group text,
  credits numeric,
  review_credits numeric,
  -- Tokens per model: [{ "model", "tokens_in", "tokens_out" }]. The price of a
  -- Claude model is only in config/models.ts, so the app counts the dollars.
  tokens jsonb
)
language plpgsql
stable
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_since timestamptz :=
    date_trunc('month', now() at time zone 'Europe/Belgrade') at time zone 'Europe/Belgrade';
begin
  if not exists (
    select 1 from oai.profiles a
    where a.id = (select auth.uid()) and a.active and a.role = 'admin'
  ) then
    raise insufficient_privilege using message = 'admin only';
  end if;

  return query
  select p.id, p.display_name, p.role, p.monthly_plan, p.monthly_usd_plan,
    p.review_enabled, p.fixed_strength, p.age_group,
    coalesce((
      select sum(u.credits) from oai.usage u
      where u.profile_id = p.id and u.created_at >= v_since and u.purpose is null
    ), 0),
    coalesce((
      select sum(u.credits) from oai.usage u
      where u.profile_id = p.id and u.created_at >= v_since and u.purpose = 'review'
    ), 0),
    coalesce((
      select jsonb_agg(jsonb_build_object(
        'model', m.model, 'tokens_in', m.tokens_in, 'tokens_out', m.tokens_out
      ))
      from (
        select u.model, sum(u.tokens_in) as tokens_in, sum(u.tokens_out) as tokens_out
        from oai.usage u
        where u.profile_id = p.id and u.created_at >= v_since and u.purpose is null
        group by u.model
      ) m
    ), '[]'::jsonb)
  from oai.profiles p
  where p.active
  order by p.role = 'kid' desc, p.display_name, p.id;
end;
$$;

create function oai.update_kid(
  p_profile_id uuid,
  p_review_enabled boolean,
  p_monthly_plan bigint,
  p_fixed_strength text,
  -- Left out (a web build from before it) keeps the group; null takes it away.
  p_age_group text default 'keep'
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (
    select 1 from oai.profiles a
    where a.id = (select auth.uid()) and a.active and a.role = 'admin'
  ) then
    raise insufficient_privilege using message = 'admin only';
  end if;

  if p_fixed_strength is not null and p_fixed_strength not in ('fast', 'normal', 'smart') then
    raise invalid_parameter_value using message = 'not a strength of a kid';
  end if;

  update oai.profiles
  set review_enabled = p_review_enabled,
      monthly_plan = p_monthly_plan,
      fixed_strength = p_fixed_strength,
      age_group = case when p_age_group = 'keep' then age_group else p_age_group end
  where id = p_profile_id and role = 'kid' and active;

  if not found then
    raise invalid_parameter_value using message = 'no such kid';
  end if;
end;
$$;

create function oai.add_member(
  p_email text,
  p_display_name text,
  p_role text,
  p_onemin_key text,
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

  perform oai.set_onemin_key(v_email, p_onemin_key);

  return v_user_id;
end;
$$;

revoke all on function oai.family_overview() from public, anon;
revoke all on function oai.update_kid(uuid, boolean, bigint, text, text) from public, anon;
grant execute on function oai.family_overview() to authenticated;
grant execute on function oai.update_kid(uuid, boolean, bigint, text, text) to authenticated;
revoke all on function oai.add_member(text, text, text, text, text, bigint, text)
  from public, anon, authenticated, service_role;
