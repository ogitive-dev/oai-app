// Entry of the Worker (`worker` in config/instance.ts). The PWA is served from static assets; the only
// code that runs is the scheduled handler (worker/scheduled.ts).
import { runScheduled, type ReviewEnv } from "./scheduled.ts"

export default {
  async scheduled(
    controller: { cron: string },
    env: ReviewEnv,
    ctx: { waitUntil(promise: Promise<unknown>): void }
  ) {
    // waitUntil keeps the run alive and reports its failure to Cloudflare.
    ctx.waitUntil(runScheduled(controller.cron, env))
  },
}
