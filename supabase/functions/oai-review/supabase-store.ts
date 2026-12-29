// ReviewStore on the project's Supabase: schema oai and the picture bucket, with
// the service role key.
import { createClient } from "npm:@supabase/supabase-js@2.119.2"
import { IMAGE_BUCKET } from "../_shared/contract/index.ts"
import type { Locale, ReviewStore } from "./store.ts"

export function createSupabaseReviewStore(
  url: string,
  serviceRoleKey: string
): ReviewStore {
  const db = createClient(url, serviceRoleKey, {
    db: { schema: "oai" },
    auth: { persistSession: false, autoRefreshToken: false },
  })

  return {
    async getReviewSecret() {
      const { data, error } = await db.rpc("get_review_secret")
      check("reading the secret", error)
      return typeof data === "string" && data !== "" ? data : null
    },

    async listPending(limit) {
      const { data, error } = await db.rpc("unreviewed_kid_messages", {
        p_limit: limit,
      })
      check("reading unreviewed messages", error)
      return (data ?? []).map(
        (row: {
          message_id: string
          thread_id: string
          profile_id: string
          content: string
          created_at: string
        }) => ({
          messageId: row.message_id,
          threadId: row.thread_id,
          profileId: row.profile_id,
          content: row.content,
          createdAt: row.created_at,
        })
      )
    },

    async listContext(threadId, before, limit) {
      const { data, error } = await db
        .from("messages")
        .select("role, content")
        .eq("thread_id", threadId)
        .lt("created_at", before)
        .order("created_at", { ascending: false })
        .limit(limit)
      check("reading the context", error)
      return (data ?? []).reverse().map((row) => ({
        role: row.role,
        content: row.content,
      }))
    },

    async getSettings() {
      const { data, error } = await db
        .from("settings")
        .select("models, accepted_for_minors")
        .maybeSingle()
      check("reading the settings", error)
      return data ?? { models: {}, accepted_for_minors: [] }
    },

    async listAgeGroups() {
      const { data, error } = await db
        .from("profiles")
        .select("id, age_group")
        .not("age_group", "is", null)
      check("reading age groups", error)
      return new Map((data ?? []).map((row) => [row.id, row.age_group]))
    },

    async listRecipientLocales() {
      const { data, error } = await db
        .from("profiles")
        .select("ui_locale")
        .eq("active", true)
        .eq("review_recipient", true)
      check("reading recipients", error)
      return [...new Set((data ?? []).map((row) => row.ui_locale as Locale))]
    },

    async getBillingProfile() {
      const { data, error } = await db
        .from("profiles")
        .select("id")
        .eq("active", true)
        .eq("role", "admin")
        .order("created_at")
        .limit(1)
        .maybeSingle()
      check("reading the admin profile", error)
      return data?.id ?? null
    },

    async getKey(profileId, provider) {
      const { data, error } = await db.rpc("get_provider_key", {
        p_profile_id: profileId,
        p_provider: provider,
      })
      check("reading the key", error)
      return typeof data === "string" && data !== "" ? data : null
    },

    async insertReview(review) {
      const { error } = await db.from("reviews").upsert(
        {
          message_id: review.messageId,
          profile_id: review.profileId,
          thread_id: review.threadId,
          category: review.category,
          topic: review.topic,
          reason: review.reason,
          model: review.model,
        },
        { onConflict: "message_id", ignoreDuplicates: true }
      )
      check("saving a review", error)
    },

    async insertUsage(entry) {
      const { error } = await db.from("usage").insert({
        profile_id: entry.profileId,
        message_id: entry.messageId,
        model: entry.model,
        tokens_in: entry.tokensIn,
        tokens_out: entry.tokensOut,
        credits: entry.credits,
        purpose: "review",
      })
      check("saving usage", error)
    },

    async listExpiredThreads(before, limit) {
      const { data, error } = await db.rpc("expired_kid_threads", {
        p_before: before.toISOString(),
        p_limit: limit,
      })
      check("reading expired threads", error)
      return (data ?? []).map(
        (row: { thread_id: string; image_paths: string[] }) => ({
          threadId: row.thread_id,
          imagePaths: row.image_paths ?? [],
        })
      )
    },

    async deleteImages(paths) {
      const { error } = await db.storage.from(IMAGE_BUCKET).remove(paths)
      check("deleting pictures", error)
    },

    async buildSummaries(now) {
      const { error } = await db.rpc("build_weekly_summaries", {
        p_now: now.toISOString(),
      })
      check("building summaries", error)
    },

    async listUnnotifiedSummaries(periodEnd) {
      const { data, error } = await db
        .from("summaries")
        .select("id, questions, flagged, profiles(display_name)")
        .eq("period_end", periodEnd.toISOString())
        .is("notified_at", null)
        .order("created_at")
      check("reading summaries", error)
      return (data ?? []).map((row) => ({
        id: row.id as string,
        displayName: (row.profiles as unknown as { display_name: string })
          .display_name,
        questions: row.questions as number,
        flagged: row.flagged as number,
      }))
    },

    async markNotified(ids) {
      const { error } = await db
        .from("summaries")
        .update({ notified_at: new Date().toISOString() })
        .in("id", ids)
      check("marking summaries", error)
    },

    async listRecipients() {
      const { data, error } = await db
        .from("profiles")
        .select("id, ui_locale")
        .eq("active", true)
        .eq("review_recipient", true)
        .order("created_at")
      check("reading recipients", error)
      return (data ?? []).map((row) => ({
        profileId: row.id as string,
        locale: row.ui_locale as Locale,
      }))
    },

    async deleteOldSummaries(before) {
      const { error } = await db.rpc("delete_old_summaries", {
        p_before: before.toISOString(),
      })
      check("deleting old summaries", error)
    },

    async getVapidKeys() {
      const { data, error } = await db.rpc("get_vapid_keys")
      check("reading the VAPID keys", error)
      const row = data?.[0]
      return row?.public_key && row?.private_key
        ? { publicKey: row.public_key, privateKey: row.private_key }
        : null
    },

    async listUnnotifiedUrgent(since) {
      const { data, error } = await db
        .from("reviews")
        // review_reads is a second way to profiles, so the key is named.
        .select(
          "id, message_id, thread_id, profiles!reviews_profile_id_fkey(display_name)"
        )
        .eq("urgent", true)
        .is("notified_at", null)
        .gte("reviewed_at", since.toISOString())
        .order("reviewed_at")
      check("reading urgent reviews", error)
      return (data ?? []).map((row) => ({
        id: row.id as string,
        messageId: row.message_id as string,
        threadId: row.thread_id as string,
        displayName: (row.profiles as unknown as { display_name: string })
          .display_name,
      }))
    },

    async claimUrgent(id) {
      const { data, error } = await db
        .from("reviews")
        .update({ notified_at: new Date().toISOString() })
        .eq("id", id)
        .is("notified_at", null)
        .select("id")
      check("marking an urgent review", error)
      return (data ?? []).length > 0
    },

    async releaseUrgent(id) {
      const { error } = await db
        .from("reviews")
        .update({ notified_at: null })
        .eq("id", id)
      check("unmarking an urgent review", error)
    },

    async listSubscriptions(profileId) {
      const { data, error } = await db
        .from("push_subscriptions")
        .select("endpoint, p256dh, auth")
        .eq("profile_id", profileId)
      check("reading subscriptions", error)
      return data ?? []
    },

    async deleteSubscription(endpoint) {
      const { error } = await db
        .from("push_subscriptions")
        .delete()
        .eq("endpoint", endpoint)
      check("deleting a subscription", error)
    },

    async deleteThreads(ids) {
      const { error } = await db.from("threads").delete().in("id", ids)
      check("deleting threads", error)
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
