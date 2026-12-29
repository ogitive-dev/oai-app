// Where a tap on a notification leads (public/push-sw.js): "/?review=summary" or
// "/?review=thread&thread=<id>&message=<id>". The app has no router.

import type { ThreadTarget } from "./ReviewScreen.tsx"

export type ReviewView =
  { kind: "summary" } | { kind: "thread"; target: ThreadTarget }

export function reviewView(url: string): ReviewView | null {
  const params = new URL(url, "http://app").searchParams
  const review = params.get("review")
  if (review === "summary") return { kind: "summary" }
  const threadId = params.get("thread")
  const messageId = params.get("message")
  if (review !== "thread" || !threadId || !messageId) return null
  return { kind: "thread", target: { threadId, messageId } }
}
