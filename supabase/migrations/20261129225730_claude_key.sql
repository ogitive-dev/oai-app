-- The Claude API key of the "Power" strength (ADR-005; D-044): one key for the
-- whole family in Vault, readable only through a function that also decides who
-- may use "Power". No new column: oai.profiles.role is enough.

-- The only way for oai-chat to read the key. Returns null for an unknown or
-- deactivated profile, for a kid, and while no key is stored.
create function oai.get_claude_key(p_profile_id uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select s.decrypted_secret
  from oai.profiles p
  join vault.decrypted_secrets s on s.name = 'oai_claude'
  where p.id = p_profile_id and p.active and p.role in ('adult', 'admin');
$$;

revoke all on function oai.get_claude_key(uuid) from public, anon, authenticated;
grant execute on function oai.get_claude_key(uuid) to service_role;

-- Stores the key, or replaces it after a rotation. For postgres only, from the
-- Studio SQL editor. Error messages must never contain the key.
create function oai.set_claude_key(p_key text)
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_secret_id uuid;
begin
  if coalesce(btrim(p_key), '') = '' then
    raise exception 'The Claude API key is empty';
  end if;

  select id into v_secret_id from vault.secrets where name = 'oai_claude';

  if v_secret_id is null then
    perform vault.create_secret(btrim(p_key), 'oai_claude', 'OAI Claude API key');
  else
    perform vault.update_secret(v_secret_id, btrim(p_key));
  end if;
end;
$$;

revoke all on function oai.set_claude_key(text)
  from public, anon, authenticated, service_role;
