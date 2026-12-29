// ChatStore on the project's Supabase: schema oai and the picture bucket, with
// the service role key.
import { createClient } from "npm:@supabase/supabase-js@2.119.2"
import { IMAGE_BUCKET } from "../_shared/contract/index.ts"
import type { ChatStore } from "./store.ts"

/** PostgREST's usual row limit; longer lists are read page by page. */
const PAGE_SIZE = 1000

export function createSupabaseStore(
  url: string,
  serviceRoleKey: string
): ChatStore {
  const db = createClient(url, serviceRoleKey, {
    db: { schema: "oai" },
    auth: { persistSession: false, autoRefreshToken: false },
  })

  return {
    async getUserId(jwt) {
      const { data, error } = await db.auth.getUser(jwt)
      if (!error) return data.user?.id ?? null
      // A 4xx is a bad token; anything else means Auth itself is not working.
      if (error.status && error.status >= 400 && error.status < 500) return null
      throw new Error(`getUser failed: ${error.message}`)
    },

    async getProfile(userId) {
      const { data, error } = await db
        .from("profiles")
        .select(
          "id, role, ui_locale, monthly_plan, monthly_usd_plan, fixed_strength, age_group, active"
        )
        .eq("id", userId)
        .maybeSingle()
      check("reading the profile", error)
      return (
        data && {
          id: data.id,
          role: data.role,
          locale: data.ui_locale,
          monthlyPlan: Number(data.monthly_plan),
          monthlyUsdPlan: Number(data.monthly_usd_plan),
          fixedStrength: data.fixed_strength,
          ageGroup: data.age_group,
          active: data.active,
        }
      )
    },

    async getSettings() {
      const { data, error } = await db
        .from("settings")
        .select("country, models, accepted_for_minors")
        .maybeSingle()
      check("reading the settings", error)
      return data ?? { country: {}, models: {}, accepted_for_minors: [] }
    },

    async getPromptOverride(profileId, ageGroup, locale) {
      const { data, error } = await db
        .from("kid_prompts")
        .select("style, homework")
        .eq("profile_id", profileId)
        .eq("age_group", ageGroup)
        .eq("locale", locale)
        .maybeSingle()
      check("reading the edited prompt", error)
      return data
    },

    async getOneminKey(profileId) {
      const { data, error } = await db.rpc("get_onemin_key", {
        p_profile_id: profileId,
      })
      check("reading the key", error)
      return typeof data === "string" && data !== "" ? data : null
    },

    async getClaudeKey(profileId) {
      const { data, error } = await db.rpc("get_claude_key", {
        p_profile_id: profileId,
      })
      check("reading the Claude key", error)
      return typeof data === "string" && data !== "" ? data : null
    },

    async getProviderKey(profileId, provider) {
      const { data, error } = await db.rpc("get_provider_key", {
        p_profile_id: profileId,
        p_provider: provider,
      })
      check("reading a provider key", error)
      return typeof data === "string" && data !== "" ? data : null
    },

    async getThread(threadId, ownerId) {
      const { data, error } = await db
        .from("threads")
        .select("id, title")
        .eq("id", threadId)
        .eq("owner_id", ownerId)
        .maybeSingle()
      check("reading the thread", error)
      return data && { id: data.id, title: data.title }
    },

    async createThread(ownerId) {
      const { data, error } = await db
        .from("threads")
        .insert({ owner_id: ownerId })
        .select("id")
        .single()
      check("creating a thread", error)
      return data!.id
    },

    async deleteThread(threadId) {
      const { error } = await db.from("threads").delete().eq("id", threadId)
      check("deleting a thread", error)
    },

    async listRecentMessages(threadId, limit) {
      const { data, error } = await db
        .from("messages")
        .select("id, role, content, status")
        .eq("thread_id", threadId)
        .order("created_at", { ascending: false })
        .limit(limit)
      check("reading messages", error)
      return (data ?? []).reverse().map((row) => ({
        id: row.id,
        role: row.role,
        content: row.content,
        status: row.status,
      }))
    },

    async insertMessage(message) {
      const { id, threadId, role, content, status, imagePath } = message
      const { data, error } = await db
        .from("messages")
        .insert({
          id,
          thread_id: threadId,
          role,
          content,
          status,
          image_path: imagePath,
        })
        .select("id")
        .single()
      check("saving a message", error)
      return data!.id
    },

    async deleteMessages(ids) {
      const { error } = await db.from("messages").delete().in("id", ids)
      check("deleting messages", error)
    },

    async saveImage(path, picture) {
      const { error } = await db.storage
        .from(IMAGE_BUCKET)
        .upload(path, picture, { contentType: "image/webp" })
      check("saving a picture", error)
    },

    async deleteImage(path) {
      const { error } = await db.storage.from(IMAGE_BUCKET).remove([path])
      check("deleting a picture", error)
    },

    async insertUsage(entry) {
      const { error } = await db.from("usage").insert({
        profile_id: entry.profileId,
        message_id: entry.messageId,
        model: entry.model,
        tokens_in: entry.tokensIn,
        tokens_out: entry.tokensOut,
        credits: entry.credits,
      })
      check("saving usage", error)
    },

    async listUsageSince(profileId, since) {
      const rows = []
      for (;;) {
        const { data, error, count } = await db
          .from("usage")
          .select("model, tokens_in, tokens_out, credits, created_at", {
            count: "exact",
          })
          .eq("profile_id", profileId)
          .gte("created_at", since)
          .order("created_at")
          .order("id")
          .range(rows.length, rows.length + PAGE_SIZE - 1)
        check("reading usage", error)
        for (const row of data ?? []) {
          rows.push({
            model: String(row.model),
            tokensIn: Number(row.tokens_in),
            tokensOut: Number(row.tokens_out),
            credits: Number(row.credits),
            createdAt: String(row.created_at),
          })
        }
        if (!data?.length || rows.length >= (count ?? 0)) return rows
      }
    },

    async setThreadTitle(threadId, title) {
      const { error } = await db
        .from("threads")
        .update({ title })
        .eq("id", threadId)
        .is("title", null)
      check("saving the title", error)
    },
  }
}

/** PostgREST's code and message only: `details` can quote row data. */
function check(
  what: string,
  error: { code?: string; message: string } | null
): void {
  if (error) {
    throw new Error(`${what} failed: ${error.code ?? ""} ${error.message}`)
  }
}
