// Edge Function oai-review: classifies the children's messages for the parents,
// called by the Cloudflare Cron Trigger (apps/web/worker), never by pg_cron.
import { createAdapters } from "../_shared/providers/instance.ts"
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
    ...createAdapters((name) => Deno.env.get(name)),
    secret: Deno.env.get("OAI_REVIEW_SECRET"),
    vapid: vapidFromEnv(),
    log: (message) => console.error(`oai-review: ${message}`),
  })
)
