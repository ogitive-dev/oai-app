-- P01 (D-053 as amended 2026-12-12): the "Family" screen of the admin. Row level
-- security stays as it is (a member reads only their own profile and no usage);
-- the admin gets counts and may change the settings of a kid through these two
-- functions only. Neither returns a message, a title or a review.

-- Every active member with this month's spending (Europe/Belgrade, like oai-chat).
-- The review of the kids' messages (V3-02) is kept apart from a member's own.
create function oai.family_overview()
returns table (
  id uuid,
  display_name text,
  role text,
  monthly_plan bigint,
  monthly_usd_plan numeric,
  review_enabled boolean,
  fixed_strength text,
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
    p.review_enabled, p.fixed_strength,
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

-- The three settings of a kid. null strength is the default ("normal"); "power"
-- is never a kid's (D-015, ADR-005). The plan is checked by the table (> 0).
create function oai.update_kid(
  p_profile_id uuid,
  p_review_enabled boolean,
  p_monthly_plan bigint,
  p_fixed_strength text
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
      fixed_strength = p_fixed_strength
  where id = p_profile_id and role = 'kid' and active;

  if not found then
    raise invalid_parameter_value using message = 'no such kid';
  end if;
end;
$$;

revoke all on function oai.family_overview() from public, anon;
revoke all on function oai.update_kid(uuid, boolean, bigint, text) from public, anon;
grant execute on function oai.family_overview() to authenticated;
grant execute on function oai.update_kid(uuid, boolean, bigint, text) to authenticated;
