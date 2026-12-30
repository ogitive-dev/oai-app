// A child's whole conversation for a parent (docs/design: review-thread): read only,
// the flagged message framed, no composer.

import { Eye, TriangleAlert, Trash2 } from "lucide-react"
import { useEffect, useLayoutEffect, useRef } from "react"
import { Spinner } from "@/components/ui/spinner"
import { ErrorRetry } from "../components/ErrorRetry.tsx"
import { listMessages } from "../chat/api.ts"
import { Markdown } from "../chat/Markdown.tsx"
import { Picture } from "../chat/Picture.tsx"
import { formatWeekday } from "../i18n/date.ts"
import { useLocale, useT, type MessageKey } from "../i18n/index.ts"
import type { OaiClient } from "../lib/supabase.ts"
import { getCategory, getThreadInfo } from "./api.ts"
import { isCategory } from "./compare.ts"
import type { ThreadTarget } from "./ReviewScreen.tsx"
import { useLoad } from "../lib/useLoad.ts"

function useThreadTitle(client: OaiClient, threadId: string) {
  return useLoad(() => getThreadInfo(client, threadId), `info:${threadId}`)
}

/** The title of the page header: the name of the conversation. */
export function ThreadTitle({
  client,
  threadId,
}: {
  client: OaiClient
  threadId: string
}) {
  const info = useThreadTitle(client, threadId)
  const title = info.status === "ready" ? info.data?.title : null
  return (
    <span className="min-w-0 truncate px-1 text-[15px] font-medium">
      {title}
    </span>
  )
}

export function ReviewThread({
  client,
  target,
  onRead,
}: {
  client: OaiClient
  target: ThreadTarget
  /** The conversation is on the screen: its urgent flags are read. */
  onRead: (threadId: string) => void
}) {
  const t = useT()
  const locale = useLocale()
  const info = useThreadTitle(client, target.threadId)
  const messages = useLoad(
    () => listMessages(client, target.threadId),
    `messages:${target.threadId}`
  )
  // A tapped notification knows the message, not its category.
  const flag = useLoad(
    async () =>
      target.category ?? (await getCategory(client, target.messageId)),
    `category:${target.messageId}`
  )
  const marked = useRef<HTMLDivElement>(null)
  const ready = messages.status === "ready"
  useEffect(() => {
    if (ready) onRead(target.threadId)
  }, [ready, onRead, target.threadId])

  const code = flag.status === "ready" ? flag.data : null
  const category =
    code && isCategory(code) ? t(`review.cat.${code}` as MessageKey) : code
  const deletedAt = info.status === "ready" ? info.data?.deletedAt : null
  // The notice can arrive after the messages and take height from them.
  useLayoutEffect(() => {
    marked.current?.scrollIntoView?.({ block: "center" })
  }, [ready, deletedAt])

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {/* Outside the scrolling column: opening scrolls to the flagged message. */}
      {deletedAt && (
        <div className="mx-auto w-full max-w-190 shrink-0 px-4 pt-3">
          <p className="rounded-lg bg-notice px-3.5 py-2.5 text-center text-sm font-semibold text-balance text-notice-foreground">
            <Trash2 className="mr-2 inline size-4 align-[-3px]" />
            {t("review.hidden")} · {formatWeekday(locale, deletedAt)}
          </p>
        </div>
      )}
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto flex w-full max-w-190 flex-col gap-5.5 px-4 py-3">
          {messages.status === "loading" && (
            <Spinner
              className="mx-auto size-5 text-muted-foreground"
              aria-label={t("status.loading")}
            />
          )}
          {messages.status === "error" && (
            <div className="flex flex-col items-center gap-2">
              <ErrorRetry text={t("review.retry")} onRetry={messages.retry} />
            </div>
          )}
          {messages.status === "ready" &&
            messages.data.map((message) =>
              message.role === "user" ? (
                <div
                  key={message.id}
                  ref={message.id === target.messageId ? marked : undefined}
                  className="flex flex-col items-end gap-1.5"
                >
                  {message.id === target.messageId && category && (
                    <span className="flex items-center gap-1.5 text-sm text-destructive">
                      <TriangleAlert className="size-4" />
                      {code === "refused"
                        ? t("review.refused")
                        : t("review.marked", {
                            category: category.toLocaleLowerCase(locale),
                          })}
                    </span>
                  )}
                  <div
                    className={
                      "max-w-[85%] rounded-[18px] border bg-card px-3.5 py-2 text-sm break-words whitespace-pre-wrap dark:border-transparent dark:bg-muted" +
                      (message.id === target.messageId
                        ? " ring-2 ring-destructive"
                        : "")
                    }
                  >
                    {message.text}
                  </div>
                </div>
              ) : (
                <div key={message.id} className="flex min-w-0 flex-col gap-2">
                  {message.text && <Markdown text={message.text} />}
                  {message.imagePath && (
                    <Picture client={client} path={message.imagePath} alt="" />
                  )}
                </div>
              )
            )}
        </div>
      </div>
      <p className="flex shrink-0 items-center justify-center gap-2 border-t px-4 py-3 text-sm text-muted-foreground">
        <Eye className="size-4" />
        {t("review.readonly.note")}
      </p>
    </div>
  )
}
