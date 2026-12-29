// What the parent's screen reads, directly through PostgREST (docs/api-contract.md
// §10). Row level security shows it only to a recipient; a kid gets nothing.

import type {
  FlaggedRow,
  OaiClient,
  PushSubscriptionRow,
  SummaryRow,
  UnreadRow,
} from "../lib/supabase.ts"

export interface Child {
  id: string
  name: string
}

/** The weeks the picker offers. */
export const WEEKS = 8

export async function listChildren(client: OaiClient): Promise<Child[]> {
  const { data, error } = await client.rpc("review_children")
  if (error) throw error
  return data.map(({ id, display_name }) => ({ id, name: display_name }))
}

/** Newest first. */
export async function listSummaries(
  client: OaiClient,
  childId: string
): Promise<SummaryRow[]> {
  const { data, error } = await client
    .from("summaries")
    .select(
      "id, profile_id, period_start, period_end, questions, flagged, urgent, unreviewed, topics, categories, previous"
    )
    .eq("profile_id", childId)
    .order("period_start", { ascending: false })
    .limit(WEEKS)
  if (error) throw error
  return data
}

/** Urgent first, then newest. */
export async function listFlagged(
  client: OaiClient,
  childId: string,
  start: string,
  end: string
): Promise<FlaggedRow[]> {
  const { data, error } = await client.rpc("flagged_messages", {
    p_child: childId,
    p_start: start,
    p_end: end,
  })
  if (error) throw error
  return data
}

export interface ThreadInfo {
  title: string | null
  /** When the child deleted it; null while visible. */
  deletedAt: string | null
}

export async function getThreadInfo(
  client: OaiClient,
  threadId: string
): Promise<ThreadInfo | null> {
  const { data, error } = await client
    .from("threads")
    .select("title, deleted_at")
    .eq("id", threadId)
    .maybeSingle()
  if (error) throw error
  return data && { title: data.title, deletedAt: data.deleted_at }
}

/** Newest first. */
export async function listUnread(client: OaiClient): Promise<UnreadRow[]> {
  const { data, error } = await client.rpc("unread_urgent")
  if (error) throw error
  return data
}

/** For this parent only; the other one keeps their own state. */
export async function markThreadRead(
  client: OaiClient,
  threadId: string
): Promise<void> {
  const { error } = await client.rpc("mark_thread_read", {
    p_thread_id: threadId,
  })
  if (error) throw error
}

export async function getCategory(
  client: OaiClient,
  messageId: string
): Promise<string | null> {
  const { data, error } = await client
    .from("reviews")
    .select("category")
    .eq("message_id", messageId)
    .maybeSingle()
  if (error) throw error
  return data?.category ?? null
}

/** Replaces what is stored for this device. */
export async function saveSubscription(
  client: OaiClient,
  subscription: PushSubscriptionRow
): Promise<void> {
  const table = () => client.from("push_subscriptions")
  const removed = await table().delete().eq("endpoint", subscription.endpoint)
  if (removed.error) throw removed.error
  const { error } = await table().insert(subscription)
  // 23505: the same device stored by a parallel call.
  if (error && error.code !== "23505") throw error
}
