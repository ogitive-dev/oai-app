// Edge Function oai-chat: the family's proxy to 1min.ai and, for "Power", to the
// Claude API (docs/api-contract.md).
import { createAdapters } from "../_shared/providers/instance.ts"
import { createChatHandler } from "./handler.ts"
import { createSupabaseStore } from "./supabase-store.ts"

Deno.serve(
  createChatHandler({
    store: createSupabaseStore(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!
    ),
    ...createAdapters((name) => Deno.env.get(name)),
    log: (message) => console.error(`oai-chat: ${message}`),
    keepAlive: (work) => EdgeRuntime.waitUntil(work),
  })
)
