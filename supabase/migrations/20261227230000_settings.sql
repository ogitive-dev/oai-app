-- #91: the values a family changes without a change of the code: who a member is
-- told to ask, the paragraph about the country in a kid's prompt, and the model
-- of each strength. One row, or none: then the defaults in config/ apply. No
-- secret belongs here.
create table oai.settings (
  only_row boolean primary key default true check (only_row),
  contact_name text check (char_length(contact_name) <= 60 and contact_name ~ '\S'),
  country jsonb not null default '{}' check (jsonb_typeof(country) = 'object'),
  models jsonb not null default '{}' check (jsonb_typeof(models) = 'object'),
  -- Providers the owner accepts for children although their terms do not clearly
  -- allow it (#72).
  accepted_for_minors jsonb not null default '[]'
    check (jsonb_typeof(accepted_for_minors) = 'array'),
  updated_at timestamptz not null default now()
);

-- No policy and no grant: members go through the functions below, oai-chat and
-- oai-review read with service_role.
alter table oai.settings enable row level security;
revoke all on oai.settings from anon, authenticated;

-- An instance whose children already chat through 1min keeps them answered. A
-- new one has no child yet, so it starts with nothing accepted.
insert into oai.settings (accepted_for_minors)
select '["onemin"]'
where exists (select 1 from oai.profiles where role = 'kid' and active);

-- Shown on the sign-in screen, so anon may ask: the name and nothing else.
create function oai.contact_name()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select contact_name from oai.settings;
$$;

create function oai.get_settings()
returns jsonb
language plpgsql
stable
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

  return coalesce(
    (
      select jsonb_build_object(
        'contact_name', s.contact_name, 'country', s.country, 'models', s.models,
        'accepted_for_minors', s.accepted_for_minors
      )
      from oai.settings s
    ),
    jsonb_build_object(
      'contact_name', null, 'country', '{}'::jsonb, 'models', '{}'::jsonb,
      'accepted_for_minors', '[]'::jsonb
    )
  );
end;
$$;

-- A present key replaces the stored value and null clears it. Messages never
-- carry a value.
create function oai.set_settings(p_patch jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_name text;
  v_country jsonb := coalesce(nullif(p_patch -> 'country', 'null'), '{}');
  v_models jsonb := coalesce(nullif(p_patch -> 'models', 'null'), '{}');
  v_accepted jsonb :=
    coalesce(nullif(p_patch -> 'accepted_for_minors', 'null'), '[]');
  v_locale record;
  v_band record;
  v_model record;
begin
  -- Also refuses anyone but the active admin.
  perform oai.get_settings();

  if jsonb_typeof(p_patch) is distinct from 'object' or exists (
    select 1 from jsonb_object_keys(p_patch) k
    where k not in ('contact_name', 'country', 'models', 'accepted_for_minors')
  ) then
    raise invalid_parameter_value using message = 'unknown setting';
  end if;

  if jsonb_typeof(p_patch -> 'contact_name') not in ('string', 'null') then
    raise invalid_parameter_value using message = 'contact_name must be a text';
  end if;
  v_name := btrim(p_patch ->> 'contact_name');
  if char_length(v_name) > 60 or v_name !~ '\S' then
    raise invalid_parameter_value
      using message = 'contact_name must be 1 to 60 characters';
  end if;

  if jsonb_typeof(v_country) <> 'object' then
    raise invalid_parameter_value using message = 'country must be an object';
  end if;
  for v_locale in select key, value from jsonb_each(v_country) loop
    if v_locale.key not in ('sr-Latn', 'sr-Cyrl', 'tr', 'en')
      or jsonb_typeof(v_locale.value) <> 'object' then
      raise invalid_parameter_value using message = 'country: unknown language or shape';
    end if;
    for v_band in select key, value from jsonb_each(v_locale.value) loop
      if v_band.key not in ('6-12', '13-17')
        or jsonb_typeof(v_band.value) <> 'string'
        or char_length(v_band.value #>> '{}') > 1000
        or (v_band.value #>> '{}') !~ '\S' then
        raise invalid_parameter_value
          using message = 'country: each text is 1 to 1000 characters for 6-12 or 13-17';
      end if;
    end loop;
  end loop;

  if jsonb_typeof(v_models) <> 'object' then
    raise invalid_parameter_value using message = 'models must be an object';
  end if;
  for v_model in select key, value from jsonb_each(v_models) loop
    -- The list of config/models.ts (CHOOSABLE_MODELS); a test compares them.
    if v_model.key not in ('fast', 'normal', 'smart')
      or jsonb_typeof(v_model.value) <> 'string'
      or (v_model.value #>> '{}') not in (
        'gpt-6-luna', 'gpt-5.4-mini', 'gpt-5.6-luna',
        'gpt-6.1-terra', 'gpt-6.2-sol', 'gpt-5.4'
      ) then
      raise invalid_parameter_value using message = 'models: not a choosable model';
    end if;
  end loop;

  if jsonb_typeof(v_accepted) <> 'array' then
    raise invalid_parameter_value
      using message = 'accepted_for_minors must be a list of provider ids';
  end if;
  if exists (
    select 1 from jsonb_array_elements(v_accepted) e
    where jsonb_typeof(e) <> 'string' or (e #>> '{}') !~ '^[a-z0-9-]{1,40}$'
  ) then
    raise invalid_parameter_value
      using message = 'accepted_for_minors must be a list of provider ids';
  end if;

  insert into oai.settings (contact_name, country, models, accepted_for_minors)
  values (v_name, v_country, v_models, v_accepted)
  on conflict (only_row) do update set
    contact_name = case when p_patch ? 'contact_name'
      then excluded.contact_name else oai.settings.contact_name end,
    country = case when p_patch ? 'country'
      then excluded.country else oai.settings.country end,
    models = case when p_patch ? 'models'
      then excluded.models else oai.settings.models end,
    accepted_for_minors = case when p_patch ? 'accepted_for_minors'
      then excluded.accepted_for_minors
      else oai.settings.accepted_for_minors end,
    updated_at = now();

  return oai.get_settings();
end;
$$;

revoke all on function oai.contact_name() from public;
revoke all on function oai.get_settings() from public, anon;
revoke all on function oai.set_settings(jsonb) from public, anon;
grant execute on function oai.contact_name() to anon, authenticated;
grant execute on function oai.get_settings() to authenticated;
grant execute on function oai.set_settings(jsonb) to authenticated;
