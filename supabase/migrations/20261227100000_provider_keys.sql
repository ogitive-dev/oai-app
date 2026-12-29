-- One way to read the API key of any provider of the instance catalog
-- (config/instance.ts; V4-03, D-047). The keys of 1min (per member) and Claude
-- (family, with its own right to "Power") stay where they are; every other
-- provider has one family key in Vault, named oai_provider_<id>.

-- For oai-chat. Returns null for an unknown or deactivated profile, for a
-- provider without a stored key (an unknown one has none) and wherever
-- get_onemin_key or get_claude_key would.
create function oai.get_provider_key(p_profile_id uuid, p_provider text)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select case p_provider
    when 'onemin' then oai.get_onemin_key(p_profile_id)
    when 'claude' then oai.get_claude_key(p_profile_id)
    else (
      select s.decrypted_secret
      from oai.profiles p
      join vault.decrypted_secrets s on s.name = 'oai_provider_' || p_provider
      where p.id = p_profile_id and p.active
    )
  end;
$$;

revoke all on function oai.get_provider_key(uuid, text)
  from public, anon, authenticated;
grant execute on function oai.get_provider_key(uuid, text) to service_role;

-- Stores the family key of a provider, or replaces it after a rotation. For
-- postgres only, from the Studio SQL editor. Error messages must never contain
-- the key.
create function oai.set_provider_key(p_provider text, p_key text)
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_name text;
  v_secret_id uuid;
begin
  if coalesce(p_provider, '') !~ '^[a-z0-9_-]{1,40}$' then
    raise exception 'A provider id is 1-40 of a-z, 0-9, _ and -';
  end if;
  if p_provider in ('onemin', 'claude') then
    raise exception 'Use oai.set_onemin_key or oai.set_claude_key';
  end if;
  if coalesce(btrim(p_key), '') = '' then
    raise exception 'The API key is empty';
  end if;

  v_name := 'oai_provider_' || p_provider;
  select id into v_secret_id from vault.secrets where name = v_name;

  if v_secret_id is null then
    perform vault.create_secret(btrim(p_key), v_name, 'OAI provider API key');
  else
    perform vault.update_secret(v_secret_id, btrim(p_key));
  end if;
end;
$$;

revoke all on function oai.set_provider_key(text, text)
  from public, anon, authenticated, service_role;
