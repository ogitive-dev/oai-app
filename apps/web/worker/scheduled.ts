// The Cron Triggers of the Worker (D-049, D-054): each one calls the Edge Function
// oai-review with a mode. Never pg_cron: the database server is shared.
export type ReviewMode = "classify" | "summary" | "retention"

/** The crons in wrangler.jsonc and the mode each one runs. */
export const CRON_MODES: Record<string, ReviewMode> = {
  "*/15 * * * *": "classify",
  // Sunday 17:00 to 20:00 UTC: the function runs from 19:00 in Belgrade, and a
  // later hour retries a push that did not get through.
  "0 17-20 * * SUN": "summary",
  "0 3 * * *": "retention",
}

export interface ReviewEnv {
  /** Full address of the function, e.g. https://<supabase host>/functions/v1/oai-review. */
  OAI_REVIEW_URL?: string
  /** Same value as the Supabase secret OAI_REVIEW_SECRET. */
  OAI_REVIEW_SECRET?: string
}

/** Throws when the call does not succeed, so Cloudflare shows the run as failed. */
export async function runScheduled(
  cron: string,
  env: ReviewEnv,
  send: typeof fetch = fetch
): Promise<void> {
  const mode = CRON_MODES[cron]
  if (!mode) throw new Error(`No review mode for cron "${cron}"`)
  if (!env.OAI_REVIEW_URL || !env.OAI_REVIEW_SECRET) {
    throw new Error("OAI_REVIEW_URL and OAI_REVIEW_SECRET must both be set")
  }
  const response = await send(env.OAI_REVIEW_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-oai-review-secret": env.OAI_REVIEW_SECRET,
    },
    body: JSON.stringify({ mode }),
  })
  if (!response.ok) {
    throw new Error(`oai-review ${mode} answered HTTP ${response.status}`)
  }
}
