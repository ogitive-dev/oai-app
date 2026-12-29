// The admin's "Family" screen, through the two functions that check the caller
// (docs/api-contract.md §10). Counts and settings only, never a conversation.

import type { AgeGroup, ChosenModels, KidPrompt } from "@oai/shared"
import { claudeMicroUsd } from "../../../../config/models.ts"
import type { FamilyMember, KidSettings, OaiClient } from "../lib/supabase.ts"

export async function listFamily(client: OaiClient): Promise<FamilyMember[]> {
  const { data, error } = await client.rpc("family_overview")
  if (error) throw error
  return data
}

export async function updateKid(
  client: OaiClient,
  kidId: string,
  settings: KidSettings
): Promise<void> {
  const { error } = await client.rpc("update_kid", {
    p_profile_id: kidId,
    p_review_enabled: settings.review_enabled,
    p_monthly_plan: settings.monthly_plan,
    p_fixed_strength: settings.fixed_strength,
    // Left out for a database without it, which would refuse the argument.
    ...(settings.age_group !== undefined && {
      p_age_group: settings.age_group,
    }),
  })
  if (error) throw error
}

export async function getKidPrompt(
  client: OaiClient,
  kidId: string
): Promise<KidPrompt> {
  const { data, error } = await client.rpc("get_kid_prompt", {
    p_profile_id: kidId,
  })
  if (error) throw error
  return data[0]!
}

export async function setKidPrompt(
  client: OaiClient,
  kidId: string,
  group: AgeGroup,
  text: { style: string; homework: string }
): Promise<void> {
  const { error } = await client.rpc("set_kid_prompt", {
    p_profile_id: kidId,
    p_age_group: group,
    p_style: text.style,
    p_homework: text.homework,
  })
  if (error) throw error
}

export async function resetKidPrompt(
  client: OaiClient,
  kidId: string,
  group: AgeGroup
): Promise<void> {
  const { error } = await client.rpc("reset_kid_prompt", {
    p_profile_id: kidId,
    p_age_group: group,
  })
  if (error) throw error
}

/** Null on a database without the instance settings (before #91). */
export async function getModels(
  client: OaiClient
): Promise<ChosenModels | null> {
  const { data, error } = await client.rpc("get_settings")
  if (error?.code === "PGRST202") return null
  if (error) throw error
  return data.models
}

/** Replaces the whole choice: a strength left out goes back to its default. */
export async function setModels(
  client: OaiClient,
  models: ChosenModels
): Promise<void> {
  const { error } = await client.rpc("set_settings", {
    p_patch: { models },
  })
  if (error) throw error
}

/** The month's share of the dollar plan of "Power", counted as oai-chat does. */
export function powerPercent({ tokens, monthly_usd_plan }: FamilyMember) {
  const spent = tokens.reduce(
    (sum, t) => sum + claudeMicroUsd(t.model, t.tokens_in, t.tokens_out),
    0
  )
  return Math.floor((spent * 100) / Math.round(monthly_usd_plan * 1_000_000))
}
