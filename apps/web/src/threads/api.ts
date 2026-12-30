// The member's conversations, read and changed directly through PostgREST and
// Storage (docs/api-contract.md §10).
// New ones are created by oai-chat with the first message (§8).

import { IMAGE_BUCKET } from "@oai/shared"
import type { OaiClient } from "../lib/supabase.ts"

export interface Thread {
  id: string
  /** null until oai-chat has named the conversation. */
  title: string | null
  /** Time of the last message. */
  updatedAt: Date
  /** Holds at least one drawn picture. */
  hasImage: boolean
}

/**
 * The signed-in member's own, newest first. Row level security alone is not
 * enough: it also lets a review recipient read the kids' conversations.
 */
export async function listThreads(client: OaiClient): Promise<Thread[]> {
  const { data: auth } = await client.auth.getSession()
  if (!auth.session) throw new Error("signed out")

  const { data, error } = await client
    .from("threads")
    // At most one picture message per conversation, to mark those with one.
    .select("id, title, updated_at, messages(image_path)")
    .eq("owner_id", auth.session.user.id)
    .not("messages.image_path", "is", null)
    .limit(1, { referencedTable: "messages" })
    .order("updated_at", { ascending: false })
  if (error) throw error

  return data.map((row) => ({
    id: row.id,
    title: row.title,
    updatedAt: new Date(row.updated_at),
    hasImage: row.messages.length > 0,
  }))
}

export async function renameThread(
  client: OaiClient,
  id: string,
  title: string
) {
  const { error } = await client.from("threads").update({ title }).eq("id", id)
  if (error) throw error
}

/**
 * `soft` (a kid, D-049) only hides the conversation: the row, its messages and
 * its pictures stay for a parent. Otherwise it is deleted for good.
 */
export async function deleteThread(
  client: OaiClient,
  id: string,
  soft = false
) {
  if (soft) {
    const { error } = await client.rpc("hide_thread", { p_thread_id: id })
    if (error) throw error
    return
  }

  const pictures = await client
    .from("messages")
    .select("image_path")
    .eq("thread_id", id)
    .not("image_path", "is", null)
  if (pictures.error) throw pictures.error

  // Files first: deleting the rows does not delete them (ADR-004).
  const paths = pictures.data.flatMap((message) => message.image_path ?? [])
  if (paths.length > 0) {
    const { error } = await client.storage.from(IMAGE_BUCKET).remove(paths)
    if (error) throw error
  }

  const { error } = await client.from("threads").delete().eq("id", id)
  if (error) throw error
}
