-- #88: the family admin's own words for two parts of a kid's prompt, "how you
-- write" and "homework", by age group and language. The introduction, the safety
-- rules, the language and the country always come from the code (config/); the
-- safety rules are never stored here.
create table oai.kid_prompts (
  profile_id uuid not null references oai.profiles (id) on delete cascade,
  age_group text not null check (age_group in ('6-8', '9-12', '13-17')),
  locale text not null check (locale in ('sr-Latn', 'sr-Cyrl', 'tr', 'en')),
  style text not null check (char_length(style) <= 1000 and style ~ '\S'),
  homework text not null check (char_length(homework) <= 1000 and homework ~ '\S'),
  updated_at timestamptz not null default now(),
  primary key (profile_id, age_group, locale)
);

-- No policy and no grant: members get nothing, the admin goes through the three
-- functions below and oai-chat reads with service_role.
alter table oai.kid_prompts enable row level security;
revoke all on oai.kid_prompts from anon, authenticated;

-- The kid the admin is editing: an active one with an age group.
create function oai.admin_kid(p_profile_id uuid)
returns oai.profiles
language plpgsql
stable
set search_path = ''
as $$
declare
  v_kid oai.profiles;
begin
  if not exists (
    select 1 from oai.profiles a
    where a.id = (select auth.uid()) and a.active and a.role = 'admin'
  ) then
    raise insufficient_privilege using message = 'admin only';
  end if;

  select * into v_kid from oai.profiles p
  where p.id = p_profile_id and p.role = 'kid' and p.active and p.age_group is not null;
  if not found then
    raise invalid_parameter_value using message = 'no such kid with an age group';
  end if;
  return v_kid;
end;
$$;

-- One row for the kid's group and language; style and homework are null while
-- the text of the group is not edited.
create function oai.get_kid_prompt(p_profile_id uuid)
returns table (age_group text, locale text, style text, homework text)
language plpgsql
stable
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_kid oai.profiles := oai.admin_kid(p_profile_id);
begin
  return query
  select v_kid.age_group, v_kid.ui_locale, k.style, k.homework
  from (select 1) one
  left join oai.kid_prompts k
    on k.profile_id = v_kid.id and k.age_group = v_kid.age_group and k.locale = v_kid.ui_locale;
end;
$$;

-- p_age_group is the group on the screen: if it is no longer the kid's, nothing
-- is written under another one.
create function oai.set_kid_prompt(
  p_profile_id uuid,
  p_age_group text,
  p_style text,
  p_homework text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_kid oai.profiles := oai.admin_kid(p_profile_id);
begin
  if p_age_group is distinct from v_kid.age_group then
    raise invalid_parameter_value using message = 'not the age group of the kid';
  end if;

  -- The table's check, asked first: when it refuses a row, Postgres writes the
  -- whole row, the parent's words, into its log.
  if not coalesce(
    char_length(p_style) <= 1000 and p_style ~ '\S'
      and char_length(p_homework) <= 1000 and p_homework ~ '\S',
    false
  ) then
    raise invalid_parameter_value
      using message = 'each text must be 1 to 1000 characters, not only white space';
  end if;

  insert into oai.kid_prompts (profile_id, age_group, locale, style, homework)
  values (v_kid.id, v_kid.age_group, v_kid.ui_locale, p_style, p_homework)
  on conflict (profile_id, age_group, locale) do update
    set style = excluded.style, homework = excluded.homework, updated_at = now();
end;
$$;

-- Back to the text of the group.
create function oai.reset_kid_prompt(p_profile_id uuid, p_age_group text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_kid oai.profiles := oai.admin_kid(p_profile_id);
begin
  if p_age_group is distinct from v_kid.age_group then
    raise invalid_parameter_value using message = 'not the age group of the kid';
  end if;

  delete from oai.kid_prompts
  where profile_id = v_kid.id and age_group = v_kid.age_group and locale = v_kid.ui_locale;
end;
$$;

revoke all on function oai.admin_kid(uuid) from public, anon, authenticated, service_role;
revoke all on function oai.get_kid_prompt(uuid) from public, anon;
revoke all on function oai.set_kid_prompt(uuid, text, text, text) from public, anon;
revoke all on function oai.reset_kid_prompt(uuid, text) from public, anon;
grant execute on function oai.get_kid_prompt(uuid) to authenticated;
grant execute on function oai.set_kid_prompt(uuid, text, text, text) to authenticated;
grant execute on function oai.reset_kid_prompt(uuid, text) to authenticated;

-- A new column: dropped and created again, with the same grants.
drop function oai.family_overview();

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
  tokens jsonb,
  -- The age groups with an edited text, in the language of the member (#88).
  edited_age_groups text[]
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
    ), '[]'::jsonb),
    array(
      select k.age_group from oai.kid_prompts k
      where k.profile_id = p.id and k.locale = p.ui_locale
      order by k.age_group
    )
  from oai.profiles p
  where p.active
  order by p.role = 'kid' desc, p.display_name, p.id;
end;
$$;

revoke all on function oai.family_overview() from public, anon;
grant execute on function oai.family_overview() to authenticated;
