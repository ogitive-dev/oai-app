// Edge Function oai-chat: the family's proxy to 1min.ai and, for "Power", to the
// Claude API (docs/api-contract.md).
import { INSTANCE } from "../_shared/config/instance.ts"
import { createClaudeProvider } from "../_shared/providers/claude.ts"
import { compatibleProvider } from "../_shared/providers/instance.ts"
import { createOneminProvider } from "../_shared/providers/onemin.ts"
import { createChatHandler } from "./handler.ts"
import { createSupabaseStore } from "./supabase-store.ts"

Deno.serve(
  createChatHandler({
    store: createSupabaseStore(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!
    ),
    provider: createOneminProvider({
      // Set only on the local stack, to reach a mock instead of 1min.
      baseUrl: Deno.env.get("ONEMIN_BASE_URL"),
    }),
    claude: createClaudeProvider({
      effort: INSTANCE.strengths.admin.power.effort,
      // Set only on the local stack, to reach a mock instead of Claude.
      baseUrl: Deno.env.get("CLAUDE_BASE_URL"),
    }),
    compatible: (id) => compatibleProvider(id),
    log: (message) => console.error(`oai-chat: ${message}`),
    keepAlive: (work) => EdgeRuntime.waitUntil(work),
  })
)
