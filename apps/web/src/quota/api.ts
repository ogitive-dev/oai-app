// The current quota, from `GET` on oai-chat (docs/api-contract.md §3).

import {
  CHAT_FUNCTION_PATH,
  type Offer,
  type Quota,
  type QuotaResponse,
} from "@oai/shared"
import type { ChatClientConfig } from "../chat/stream.ts"

/** Spends nothing. null: it cannot be read now, so what is shown stays. */
export async function fetchQuota(
  config: ChatClientConfig,
  accessToken: string
): Promise<{ quota: Quota; offer?: Offer } | null> {
  try {
    const send = config.fetch ?? fetch
    const response = await send(config.supabaseUrl + CHAT_FUNCTION_PATH, {
      headers: {
        Authorization: `Bearer ${accessToken}`,
        apikey: config.anonKey,
      },
      cache: "no-store",
    })
    if (!response.ok) return null
    const body = (await response.json()) as Partial<QuotaResponse> | null
    const quota = body?.quota
    return typeof quota?.month_percent === "number"
      ? { quota, offer: body?.offer }
      : null
  } catch {
    return null
  }
}
