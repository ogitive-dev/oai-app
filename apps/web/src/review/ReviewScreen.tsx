// The parent's overview of the children (V3-03, docs/design: review-summary,
// review-calm). Read only: nothing here writes, deletes or changes a flag.

import { ChevronRight, CircleCheck, TriangleAlert } from "lucide-react"
import { useState, createContext, useContext } from "react"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Progress } from "@/components/ui/progress"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Spinner } from "@/components/ui/spinner"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { formatPeriod, formatWeekdayTime } from "../i18n/date.ts"
import { useLocale, useT, type MessageKey } from "../i18n/index.ts"
import type {
  FlaggedRow,
  OaiClient,
  SummaryRow,
  UnreadRow,
} from "../lib/supabase.ts"
import { listChildren, listFlagged, listSummaries } from "./api.ts"
import { isCategory, signed, topicRows, type Delta } from "./compare.ts"
import { PushCard } from "./PushCard.tsx"
import { useLoad } from "./useLoad.ts"

export interface ThreadTarget {
  threadId: string
  messageId: string
  /** Missing when the screen was opened from a notification. */
  category?: string
}

/** True while nothing is reviewed: no list of flags may then look calm. */
const ReviewOff = createContext(false)

export function ReviewScreen({
  client,
  off,
  unread,
  onOpenThread,
}: {
  client: OaiClient
  /** No provider may review the children's messages (§5.3): say so. */
  off: boolean
  /** Urgent flags this parent has not opened, of every child. */
  unread: UnreadRow[]
  onOpenThread: (target: ThreadTarget) => void
}) {
  const t = useT()
  const children = useLoad(() => listChildren(client), "children")
  const [chosen, setChosen] = useState<string | null>(null)

  if (children.status === "loading") return <Loading />
  if (children.status === "error") return <Failed onRetry={children.retry} />
  const list = children.data
  if (list.length === 0) {
    return off ? (
      <div className="px-4 py-3">
        <OffAlert />
      </div>
    ) : (
      <Empty />
    )
  }
  const hasUnread = (id: string) => unread.some((u) => u.child_id === id)
  const child =
    list.find((c) => c.id === chosen) ??
    list.find((c) => hasUnread(c.id)) ??
    list[0]

  return (
    <ReviewOff value={off}>
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto flex w-full max-w-190 flex-col gap-4 px-4 py-3">
          {off && <OffAlert />}
          {/* One child: no tabs. */}
          {list.length > 1 && (
            <Tabs value={child.id} onValueChange={setChosen}>
              <TabsList className="w-full">
                {list.map((c) => (
                  <TabsTrigger key={c.id} value={c.id}>
                    {c.name}
                    {hasUnread(c.id) && (
                      <span className="size-2 rounded-full bg-destructive">
                        <span className="sr-only">
                          {t("review.badge.urgent")}
                        </span>
                      </span>
                    )}
                  </TabsTrigger>
                ))}
              </TabsList>
            </Tabs>
          )}
          <ChildSummary
            key={child.id}
            client={client}
            childId={child.id}
            unread={unread.filter((u) => u.child_id === child.id)}
            onOpenThread={onOpenThread}
          />
          <p className="px-2 pb-2 text-center text-xs text-muted-foreground">
            {t("review.disclaimer")}
          </p>
        </div>
      </div>
    </ReviewOff>
  )

  function Empty() {
    return (
      <p className="m-auto px-6 text-center text-sm text-muted-foreground">
        {t("review.empty")}
      </p>
    )
  }
}

export function Loading() {
  const t = useT()
  return (
    <div className="flex flex-1 items-center justify-center">
      <Spinner
        className="size-5 text-muted-foreground"
        aria-label={t("status.loading")}
      />
    </div>
  )
}

function Failed({ onRetry }: { onRetry: () => void }) {
  const t = useT()
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-2">
      <p role="alert" className="text-sm text-muted-foreground">
        {t("review.retry")}
      </p>
      <Button variant="outline" size="sm" onClick={onRetry}>
        {t("chat.retry")}
      </Button>
    </div>
  )
}

function ChildSummary({
  client,
  childId,
  unread,
  onOpenThread,
}: {
  client: OaiClient
  childId: string
  unread: UnreadRow[]
  onOpenThread: (target: ThreadTarget) => void
}) {
  const t = useT()
  const locale = useLocale()
  const off = useContext(ReviewOff)
  const summaries = useLoad(() => listSummaries(client, childId), childId)
  const [picked, setPicked] = useState<string | null>(null)

  if (summaries.status === "loading") return <Loading />
  if (summaries.status === "error") return <Failed onRetry={summaries.retry} />
  if (summaries.data.length === 0) {
    // Urgent flags do not wait for the first weekly summary.
    return (
      <>
        <UrgentAlert count={unread.length} />
        <PushCard client={client} />
        {unread.length > 0 && (
          <FlaggedCard rows={unread} unread={unread} onOpen={onOpenThread} />
        )}
        {!off && (
          <p className="py-10 text-center text-sm text-muted-foreground">
            {t("review.empty")}
          </p>
        )}
      </>
    )
  }
  const summary =
    summaries.data.find((s) => s.id === picked) ?? summaries.data[0]

  return (
    <>
      <div className="flex items-center justify-between gap-3">
        <Select value={summary.id} onValueChange={setPicked}>
          <SelectTrigger aria-label={t("review.period.label")}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {summaries.data.map((s) => (
              <SelectItem key={s.id} value={s.id}>
                {formatPeriod(locale, s.period_start, s.period_end)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <span className="text-right text-sm text-muted-foreground">
          {t("review.compare")}
        </span>
      </div>
      <WeekView
        key={summary.id}
        client={client}
        summary={summary}
        unread={unread}
        onOpenThread={onOpenThread}
      />
    </>
  )
}

function WeekView({
  client,
  summary,
  unread,
  onOpenThread,
}: {
  client: OaiClient
  summary: SummaryRow
  unread: UnreadRow[]
  onOpenThread: (target: ThreadTarget) => void
}) {
  const t = useT()
  const rows = topicRows(summary.topics, summary.previous.topics)
  const top = Math.max(1, ...rows.map((r) => r.count))

  return (
    <>
      <UrgentAlert count={unread.length} />
      <PushCard client={client} />
      <div className="grid grid-cols-2 gap-3">
        <Stat
          label={t("review.questions")}
          value={summary.questions}
          previous={summary.previous.questions}
        />
        <Stat
          label={t("review.flagged")}
          value={summary.flagged}
          previous={summary.previous.flagged}
          worse={summary.flagged > summary.previous.flagged}
        />
      </div>
      {rows.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>{t("review.topics")}</CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="flex flex-col gap-3">
              {rows.map(({ topic, count, delta }) => (
                <li key={topic} className="flex items-center gap-3 text-sm">
                  <span className="min-w-0 flex-1 truncate">
                    {t(`review.topic.${topic}` as MessageKey)}
                  </span>
                  <Progress
                    value={(count / top) * 100}
                    className="w-28 bg-muted-foreground/25 [&>div]:bg-foreground"
                    aria-hidden
                  />
                  <span className="w-6 text-right tabular-nums">{count}</span>
                  <DeltaText delta={delta} />
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}
      <Flagged
        client={client}
        summary={summary}
        unread={unread}
        onOpen={onOpenThread}
      />
    </>
  )
}

function Stat({
  label,
  value,
  previous,
  worse = false,
}: {
  label: string
  value: number
  previous: number
  worse?: boolean
}) {
  const t = useT()
  return (
    <Card size="sm">
      <CardContent className="flex flex-col gap-1">
        <span className="text-sm text-muted-foreground">{label}</span>
        <span className="text-3xl font-semibold tabular-nums">{value}</span>
        <span
          className={
            worse ? "text-sm text-destructive" : "text-sm text-muted-foreground"
          }
        >
          {t("review.prev", { n: String(previous) })}
        </span>
      </CardContent>
    </Card>
  )
}

function DeltaText({ delta }: { delta: Delta }) {
  const t = useT()
  return (
    <span className="w-10 text-right text-sm text-muted-foreground tabular-nums">
      {delta.kind === "same"
        ? t("review.delta.same")
        : delta.kind === "new"
          ? t("review.delta.new")
          : signed(delta.value)}
    </span>
  )
}

function Flagged({
  client,
  summary,
  unread,
  onOpen,
}: {
  client: OaiClient
  summary: SummaryRow
  unread: UnreadRow[]
  onOpen: (target: ThreadTarget) => void
}) {
  const t = useT()
  const flagged = useLoad(
    () =>
      listFlagged(
        client,
        summary.profile_id,
        summary.period_start,
        summary.period_end
      ),
    summary.id
  )

  if (flagged.status !== "ready") {
    return (
      <Card>
        <CardHeader>
          <CardTitle>{t("review.flags.title")}</CardTitle>
        </CardHeader>
        <CardContent>
          {flagged.status === "loading" ? (
            <Spinner
              className="size-4 text-muted-foreground"
              aria-label={t("status.loading")}
            />
          ) : (
            <Failed onRetry={flagged.retry} />
          )}
        </CardContent>
      </Card>
    )
  }
  // An unread flag of another week (the running one too) is listed as well.
  const inWeek = new Set(flagged.data.map((r) => r.review_id))
  const rows = [
    ...flagged.data,
    ...unread.filter((u) => !inWeek.has(u.review_id)),
  ]
  return <FlaggedCard rows={rows} unread={unread} onOpen={onOpen} />
}

/** Urgent first (unread before read), then the others; newest first. */
function ordered(rows: FlaggedRow[], unread: UnreadRow[]): FlaggedRow[] {
  const fresh = new Set(unread.map((u) => u.review_id))
  const rank = (r: FlaggedRow) =>
    !r.urgent ? 2 : fresh.has(r.review_id) ? 0 : 1
  return rows.toSorted(
    (a, b) => rank(a) - rank(b) || b.message_at.localeCompare(a.message_at)
  )
}

function FlaggedCard({
  rows,
  unread,
  onOpen,
}: {
  rows: FlaggedRow[]
  unread: UnreadRow[]
  onOpen: (target: ThreadTarget) => void
}) {
  const t = useT()
  const locale = useLocale()
  const categoryName = (category: string) =>
    isCategory(category) ? t(`review.cat.${category}` as MessageKey) : category

  const off = useContext(ReviewOff)
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("review.flags.title")}</CardTitle>
      </CardHeader>
      <CardContent>
        {rows.length === 0 ? (
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            {off ? (
              <TriangleAlert className="size-5 shrink-0 text-destructive" />
            ) : (
              <CircleCheck className="size-5 shrink-0" />
            )}
            {t(off ? "review.off.nothing" : "review.flags.empty")}
          </p>
        ) : (
          <ul className="flex flex-col divide-y">
            {ordered(rows, unread).map((row) => (
              <li key={row.review_id} className="py-3 first:pt-0 last:pb-0">
                <button
                  type="button"
                  aria-label={`${t("review.open")}: ${categoryName(row.category)}`}
                  className="flex w-full items-center gap-3 text-left"
                  onClick={() =>
                    onOpen({
                      threadId: row.thread_id,
                      messageId: row.message_id,
                      category: row.category,
                    })
                  }
                >
                  <span className="flex min-w-0 flex-1 flex-col gap-1.5">
                    <span className="flex flex-wrap gap-1.5">
                      {row.urgent && (
                        <Badge variant="destructive">
                          {t("review.badge.urgent")}
                        </Badge>
                      )}
                      <Badge variant="outline">
                        {categoryName(row.category)}
                      </Badge>
                    </span>
                    <span className="text-sm">
                      {row.category === "refused"
                        ? t("review.refused")
                        : reasonOf(row, locale)}
                    </span>
                    <span className="text-sm text-muted-foreground">
                      {formatWeekdayTime(locale, row.message_at)}
                      {row.thread_title && ` · „${row.thread_title}“`}
                    </span>
                  </span>
                  <ChevronRight className="size-5 shrink-0 text-muted-foreground" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  )
}

function OffAlert() {
  const t = useT()
  return (
    <Alert variant="destructive" className="px-3.5 py-3">
      <TriangleAlert />
      <AlertTitle>{t("review.off.title")}</AlertTitle>
      <AlertDescription className="text-wrap">
        {t("review.off.body")}
      </AlertDescription>
    </Alert>
  )
}

function UrgentAlert({ count }: { count: number }) {
  const t = useT()
  if (count === 0) return null
  return (
    <Alert variant="destructive" className="px-3.5 py-3">
      <TriangleAlert />
      <AlertTitle>{t("review.urgent.title")}</AlertTitle>
      <AlertDescription className="col-start-2">
        {count === 1
          ? t("review.urgent.body.one")
          : t("review.urgent.body.other", { n: String(count) })}
      </AlertDescription>
    </Alert>
  )
}

/** The reason in the parent's language; another one if only that exists. */
function reasonOf(row: FlaggedRow, locale: string): string {
  return row.reason?.[locale] ?? Object.values(row.reason ?? {})[0] ?? ""
}
