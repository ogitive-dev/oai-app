// The weekly summary (V3-03): makes the summaries in SQL, then tells each recipient
// once. Nothing here reads or writes a message text.
import { PUSH_TEXTS } from "../_shared/config/review-push.ts"
import type { Push, SendPush } from "./push.ts"
import type { Locale, ReviewStore, SummaryNotice } from "./store.ts"

/** Summaries are kept this long (D-054). */
export const SUMMARY_MONTHS = 24

/** The Belgrade 19:00 that ends the period `now` belongs to. */
export function periodEnd(now: Date): Date {
  const local = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Belgrade",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now)
  const [year, month, day] = local.split("-").map(Number)
  // 19:00 wall clock in Belgrade: try both offsets, keep the one that reads 19:00.
  for (const offset of [1, 2]) {
    const candidate = new Date(Date.UTC(year, month - 1, day, 19 - offset))
    const hour = Number(
      new Intl.DateTimeFormat("en-GB", {
        timeZone: "Europe/Belgrade",
        hour: "2-digit",
        hourCycle: "h23",
      }).format(candidate)
    )
    if (hour === 19) return candidate
  }
  return new Date(Date.UTC(year, month - 1, day, 18))
}

function fill(text: string, values: Record<string, string | number>): string {
  return text.replace(/\{(\w+)\}/g, (hole, name: string) =>
    String(values[name] ?? hole)
  )
}

function counted(
  locale: Locale,
  forms: { one: string; few: string; other: string },
  n: number
): string {
  const rule = new Intl.PluralRules(locale).select(n)
  const form = rule === "one" || rule === "few" ? rule : "other"
  return fill(forms[form], { n })
}

/** One push for all the children, in the language of the recipient. */
export function weeklyPush(locale: Locale, notices: SummaryNotice[]): Push {
  const texts = PUSH_TEXTS[locale]
  const body = notices
    .map((child) => {
      const questions = counted(locale, texts.questions, child.questions)
      return child.flagged === 0
        ? fill(texts.childOk, { name: child.displayName, questions })
        : fill(texts.child, {
            name: child.displayName,
            questions,
            flagged: counted(locale, texts.flagged, child.flagged),
          })
    })
    .join(texts.sep)
  return {
    title: texts.title,
    body,
    url: "/?review=summary",
    tag: "weekly",
    urgency: "normal",
  }
}

export async function runWeekly(
  store: ReviewStore,
  now: Date,
  send?: SendPush
): Promise<{ summaries: number; pushed: number }> {
  await store.buildSummaries(now)
  // Without a sender nothing is marked, so the announcement is not lost.
  if (!send) return { summaries: 0, pushed: 0 }
  const notices = await store.listUnnotifiedSummaries(periodEnd(now))
  if (notices.length === 0) return { summaries: 0, pushed: 0 }

  let pushed = 0
  let sent = 0
  let failed = 0
  for (const recipient of await store.listRecipients()) {
    // One recipient's failure does not keep the push from the other.
    const result = await send(
      recipient.profileId,
      weeklyPush(recipient.locale, notices)
    ).catch(() => ({ sent: 0, failed: 1 }))
    sent += result.sent
    failed += result.failed
    pushed += 1
  }
  // Nothing got through: not marked, so the next run of this Sunday tries again.
  if (sent > 0 || failed === 0) {
    await store.markNotified(notices.map((n) => n.id))
  }
  return { summaries: notices.length, pushed }
}
