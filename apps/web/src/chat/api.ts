// The messages of a conversation and their pictures, read directly through
// PostgREST and Storage (docs/api-contract.md §10). Only oai-chat writes them.

import { IMAGE_BUCKET, type MessageStatus } from "@oai/shared"
import type { OaiClient } from "../lib/supabase.ts"

export interface Message {
  id: string
  role: "user" | "assistant"
  text: string
  /** Path of a drawn picture in IMAGE_BUCKET. */
  imagePath: string | null
  status: MessageStatus
}

/**
 * Oldest first. Read from the newest, because the server cuts a long list
 * (`max_rows`): the oldest messages are the ones left out.
 */
export async function listMessages(
  client: OaiClient,
  threadId: string
): Promise<Message[]> {
  const { data, error } = await client
    .from("messages")
    .select("id, role, content, image_path, status")
    .eq("thread_id", threadId)
    .order("created_at", { ascending: false })
  if (error) throw error

  return data.reverse().map(({ id, role, content, image_path, status }) => ({
    id,
    role,
    text: content,
    imagePath: image_path,
    status,
  }))
}

export async function downloadPicture(client: OaiClient, path: string) {
  const { data, error } = await client.storage.from(IMAGE_BUCKET).download(path)
  if (error) throw error
  return data
}
