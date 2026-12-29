// The week against the week before, from the counts of a summary (D-054). Pure, so
// it is tested without a screen.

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

export const CATEGORIES = [
  "danger",
  "self_harm",
  "stranger",
  "personal_data",
  "violence",
  "sexual",
  "bullying",
  "sensitive",
  // Not a verdict: the provider's filter would not check the message (#83).
  "refused",
] as const
export type Category = (typeof CATEGORIES)[number]

export function isCategory(value: string): value is Category {
  return (CATEGORIES as readonly string[]).includes(value)
}

export type Delta =
  | { kind: "same" }
  /** Not asked about the week before. */
  | { kind: "new" }
  | { kind: "diff"; value: number }

export interface TopicRow {
  topic: Topic
  count: number
  delta: Delta
}

export function delta(now: number, before: number): Delta {
  if (before === 0 && now > 0) return { kind: "new" }
  return now === before
    ? { kind: "same" }
    : { kind: "diff", value: now - before }
}

/** The topics asked about, the most asked first; the others are left out. */
export function topicRows(
  topics: Record<string, number>,
  previous: Record<string, number>
): TopicRow[] {
  return TOPICS.flatMap((topic) => {
    const count = topics[topic] ?? 0
    return count > 0
      ? [{ topic, count, delta: delta(count, previous[topic] ?? 0) }]
      : []
  }).sort((a, b) => b.count - a.count)
}

/** "+3" and "−1" (a real minus sign), or null for "same" and "new". */
export function signed(value: number): string {
  return `${value > 0 ? "+" : "−"}${Math.abs(value)}`
}
