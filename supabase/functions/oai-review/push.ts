// Who gets which push (V3-04): the urgent one right after the classification, once
// per message, and the sender both kinds use. A push carries no category, no
// reason and no word of the child (D-054).
import { PUSH_TEXTS, VAPID_SUBJECT } from "../_shared/config/review-push.ts"
import type { Locale, ReviewStore, UrgentNotice } from "./store.ts"
import { sendWebPush, type VapidKeys } from "./webpush.ts"

/** An urgent flag older than this is not pushed any more; the app still shows it. */
const URGENT_WINDOW_MS = 24 * 60 * 60 * 1000

export interface Push {
  title: string
  body: string
  /** What the app opens on a tap. */
  url: string
  /** A newer push with the same tag replaces the shown one. */
  tag: string
  urgency: "high" | "normal"
}

/** To every device of one member. */
export type SendPush = (
  recipientId: string,
  push: Push
) => Promise<{ sent: number; failed: number }>

export function createSender(
  store: ReviewStore,
  keys: VapidKeys,
  now: Date,
  send?: typeof fetch
): SendPush {
  return async (recipientId, { urgency, ...payload }) => {
    const result = { sent: 0, failed: 0 }
    for (const subscription of await store.listSubscriptions(recipientId)) {
      const outcome = await sendWebPush(subscription, JSON.stringify(payload), {
        keys,
        subject: VAPID_SUBJECT,
        urgency,
        now,
        fetch: send,
      })
      // The device unsubscribed (404 or 410).
      if (outcome === "gone") {
        await store.deleteSubscription(subscription.endpoint)
      } else result[outcome] += 1
    }
    return result
  }
}

export function urgentPush(locale: Locale, notice: UrgentNotice): Push {
  const texts = PUSH_TEXTS[locale]
  return {
    title: texts.urgentTitle.replace("{name}", () => notice.displayName),
    body: texts.urgentBody,
    url: `/?review=thread&thread=${notice.threadId}&message=${notice.messageId}`,
    tag: notice.messageId,
    urgency: "high",
  }
}

/**
 * Tells every recipient about each new urgent review, once. The review is marked
 * before sending, and unmarked only when nothing got through, so a later round
 * never repeats a push that arrived.
 */
export async function notifyUrgent(
  store: ReviewStore,
  now: Date,
  sender: () => Promise<SendPush | undefined>
): Promise<void> {
  const notices = await store.listUnnotifiedUrgent(
    new Date(now.getTime() - URGENT_WINDOW_MS)
  )
  if (notices.length === 0) return
  const send = await sender()
  if (!send) return
  const recipients = await store.listRecipients()

  for (const notice of notices) {
    if (!(await store.claimUrgent(notice.id))) continue
    let sent = 0
    let failed = 0
    for (const { profileId, locale } of recipients) {
      // One recipient's failure does not keep the push from the other.
      const result = await send(profileId, urgentPush(locale, notice)).catch(
        () => ({ sent: 0, failed: 1 })
      )
      sent += result.sent
      failed += result.failed
    }
    if (sent === 0 && failed > 0) await store.releaseUrgent(notice.id)
  }
}
