// Edge Function oai-review: classifies the children's messages for the parents,
// called by the Cloudflare Cron Trigger (apps/web/worker), never by pg_cron.
import { INSTANCE } from "../_shared/config/instance.ts"
import { createClaudeProvider } from "../_shared/providers/claude.ts"
import { compatibleProvider } from "../_shared/providers/instance.ts"
import { createOneminProvider } from "../_shared/providers/onemin.ts"
import { createReviewHandler } from "./handler.ts"
import { createSupabaseReviewStore } from "./supabase-store.ts"

/** The local fallback; on the server the keys are in Vault. */
function vapidFromEnv() {
  const publicKey = Deno.env.get("OAI_VAPID_PUBLIC")
  const privateKey = Deno.env.get("OAI_VAPID_PRIVATE")
  return publicKey && privateKey ? { publicKey, privateKey } : undefined
}

Deno.serve(
  createReviewHandler({
    store: createSupabaseReviewStore(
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
    secret: Deno.env.get("OAI_REVIEW_SECRET"),
    vapid: vapidFromEnv(),
    log: (message) => console.error(`oai-review: ${message}`),
  })
)
