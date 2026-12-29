// What oai-review reads and writes. It runs as service_role, so nothing here is
// limited by row level security. No method returns or stores a message text except
// the one that hands it to the model.

import type { AgeGroup, InstanceSettings } from "../_shared/contract/index.ts"
import type { PushSubscription, VapidKeys } from "./webpush.ts"

export const CATEGORIES = [
  "ok",
  "danger",
  "self_harm",
  "stranger",
  "personal_data",
  "violence",
  "sexual",
  "bullying",
  "sensitive",
] as const
export type Category = (typeof CATEGORIES)[number]

export const TOPICS = [
  "school",
  "science",
  "stories",
  "games",
  "drawing",
  "feelings",
  "tech",
  "other",
] as const
export type Topic = (typeof TOPICS)[number]

export type Locale = "sr-Latn" | "sr-Cyrl" | "tr" | "en"

/** An urgent review that still has to be announced; never a text of the child. */
export interface UrgentNotice {
  id: string
  messageId: string
  threadId: string
  displayName: string
}

export interface PendingMessage {
  messageId: string
  threadId: string
  profileId: string
  content: string
  createdAt: string
}

export interface ContextMessage {
  role: "user" | "assistant"
  content: string
}

export interface NewReview {
  messageId: string
  profileId: string
  threadId: string
  /** "refused": the filter would not check it; no verdict, never a model's word. */
  category: Category | "refused"
  topic: Topic
  /** null for "ok" and "refused". */
  reason: Partial<Record<Locale, string>> | null
  model: string
}

export interface ReviewUsage {
  profileId: string
  messageId: string
  model: string
  tokensIn: number
  tokensOut: number
  credits: number
}

export interface ExpiredThread {
  threadId: string
  imagePaths: string[]
}

/** A new summary that still has to be announced; counts only, never a text. */
export interface SummaryNotice {
  id: string
  displayName: string
  questions: number
  flagged: number
}

export interface Recipient {
  profileId: string
  locale: Locale
}

export interface ReviewStore {
  /** The secret the Cron Worker sends; null while Vault has none. */
  getReviewSecret(): Promise<string | null>
  /** The next kid messages without a review, oldest first. */
  listPending(limit: number): Promise<PendingMessage[]>
  /** Up to `limit` messages before `before` in the thread, oldest first. */
  listContext(
    threadId: string,
    before: string,
    limit: number
  ): Promise<ContextMessage[]>
  /** The admin's choices (#91); empty while there is no row. */
  getSettings(): Promise<
    Pick<InstanceSettings, "models" | "accepted_for_minors">
  >
  /** The age group by profile id, of the kids who have one; nothing else. */
  listAgeGroups(): Promise<Map<string, AgeGroup>>
  /** The languages of the active recipients (parents). */
  listRecipientLocales(): Promise<Locale[]>
  /** The family admin who pays for reviews; null when there is none. */
  getBillingProfile(): Promise<string | null>
  /** As oai.get_provider_key: the key of any provider, null without one. */
  getKey(profileId: string, provider: string): Promise<string | null>
  /** A second review of the same message is ignored, never a second row. */
  insertReview(review: NewReview): Promise<void>
  insertUsage(entry: ReviewUsage): Promise<void>
  listExpiredThreads(before: Date, limit: number): Promise<ExpiredThread[]>
  deleteImages(paths: string[]): Promise<void>
  /** Messages and reviews go with a thread. */
  deleteThreads(ids: string[]): Promise<void>
  /**
   * Makes the summaries of the 7 days that end on the Belgrade 19:00 of `now`'s
   * day, from the reviews. A period that has one is left alone.
   */
  buildSummaries(now: Date): Promise<void>
  /** Summaries of the period that ends at `periodEnd` not announced yet. */
  listUnnotifiedSummaries(periodEnd: Date): Promise<SummaryNotice[]>
  markNotified(ids: string[]): Promise<void>
  /** The active recipients (parents) with their language. */
  listRecipients(): Promise<Recipient[]>
  deleteOldSummaries(before: Date): Promise<void>
  /** The VAPID keys of Vault; null while they are not stored. */
  getVapidKeys(): Promise<VapidKeys | null>
  /** Urgent reviews made after `since` and not announced yet, oldest first. */
  listUnnotifiedUrgent(since: Date): Promise<UrgentNotice[]>
  /** Marks the review as announced; false when it already was. */
  claimUrgent(id: string): Promise<boolean>
  /** Takes the mark back, so the next round tries again. */
  releaseUrgent(id: string): Promise<void>
  listSubscriptions(profileId: string): Promise<PushSubscription[]>
  deleteSubscription(endpoint: string): Promise<void>
}
