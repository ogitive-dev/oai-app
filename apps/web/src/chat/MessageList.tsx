// The messages of the open conversation (docs/design: chat-waiting,
// chat-streaming, chat-done, chat-error).

import {
  CircleAlert,
  ImageOff,
  RotateCcw,
  Volume2,
  WifiOff,
} from "lucide-react"
import { useLayoutEffect, useRef, useState } from "react"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { useT } from "../i18n/index.ts"
import type { OaiClient } from "../lib/supabase.ts"
import { CopyButton } from "./CopyButton.tsx"
import { failureView } from "./errors.ts"
import { Markdown } from "./Markdown.tsx"
import { DrawingPicture, Picture } from "./Picture.tsx"
import { ThinkingMark } from "./ThinkingMark.tsx"
import type { ChatMessage, Failure } from "./useChat.ts"

/** How close to the end still counts as reading the end, in pixels. */
const NEAR_END = 80

export function MessageList({
  client,
  messages,
  stopped,
  failure,
  checking,
  kid,
  onRetry,
}: {
  client: OaiClient
  messages: ChatMessage[]
  stopped: boolean
  failure: Failure | null
  checking: boolean
  kid: boolean
  onRetry: () => void
}) {
  const t = useT()
  const scroller = useRef<HTMLDivElement>(null)
  /** Off once the user scrolls up to read, so the answer does not pull away. */
  const follow = useRef(true)
  const asked = useRef<string>(undefined)
  const question = messages.findLast((m) => m.role === "user")
  const last = messages.at(-1)
  // Said once, when an answer that was arriving is all there.
  const streaming = last?.status === "streaming"
  const [arrival, setArrival] = useState({ streaming: false, done: false })
  if (arrival.streaming !== streaming) {
    setArrival({
      streaming,
      done: arrival.streaming && last?.status === "complete",
    })
  }

  const scrollToEnd = () => {
    const element = scroller.current
    if (element && follow.current) element.scrollTop = element.scrollHeight
  }

  useLayoutEffect(() => {
    // A new question is always shown.
    if (asked.current !== question?.id) follow.current = true
    asked.current = question?.id
    scrollToEnd()
  })

  return (
    <div
      ref={scroller}
      className="min-h-0 flex-1 overflow-y-auto"
      // A picture grows the page when it arrives.
      onLoadCapture={scrollToEnd}
      onScroll={({ currentTarget: el }) => {
        follow.current =
          el.scrollHeight - el.scrollTop - el.clientHeight < NEAR_END
      }}
    >
      <ol className="mx-auto flex w-full max-w-190 flex-col gap-5 px-4 py-3 md:pt-6">
        {messages.map((message, index) => (
          <li key={message.id} className="flex flex-col">
            {message.role === "user" ? (
              <Card
                size="sm"
                className="max-w-[85%] self-end rounded-2xl bg-card px-3.5 py-2 text-sm wrap-break-word whitespace-pre-wrap shadow-none dark:bg-muted dark:ring-0"
              >
                {message.text}
              </Card>
            ) : (
              <Answer
                client={client}
                message={message}
                prompt={messages[index - 1]?.text ?? ""}
              />
            )}
          </li>
        ))}
        {/* Stopped before the first word, so there is no answer to mark. */}
        {stopped && messages.at(-1)?.role === "user" && (
          <li>
            <Stopped />
          </li>
        )}
        {failure && (
          <li>
            <FailureAlert
              failure={failure}
              kid={kid}
              checking={checking}
              onRetry={onRetry}
            />
          </li>
        )}
      </ol>
      {/* Always here: a screen reader hears only what changes inside it. */}
      {/* `top-0`: at the end of a long list it would stretch the page. */}
      <p role="status" className="sr-only top-0" data-slot="answer-status">
        {arrival.done ? t("chat.answered") : ""}
      </p>
      {checking && (
        <p role="status" className="sr-only">
          {t("chat.thinking")}
        </p>
      )}
    </div>
  )
}

function Answer({
  client,
  message: { text, imagePath, status, drawing },
  prompt,
}: {
  client: OaiClient
  message: ChatMessage
  prompt: string
}) {
  const t = useT()
  const streaming = status === "streaming"

  if (streaming && !text && !imagePath) {
    if (drawing) return <DrawingPicture />

    return (
      <div role="status" className="flex items-center gap-2.5 text-sm">
        <ThinkingMark />
        <span className="thinking-text">{t("chat.thinking")}</span>
      </div>
    )
  }

  const readAloud = `${t("chat.read_aloud")}, ${t("mode.soon")}`

  return (
    <div className="flex min-w-0 flex-col gap-2" aria-busy={streaming}>
      {text && <Markdown text={text} streaming={streaming} />}
      {imagePath && <Picture client={client} path={imagePath} alt={prompt} />}
      {status === "stopped" && <Stopped />}
      {text && (status === "complete" || status === "stopped") && (
        <div className="-ml-2 flex gap-0.5">
          <CopyButton text={text} />
          {/* Reading aloud comes later. */}
          <Button
            variant="ghost"
            size="icon"
            className="text-muted-foreground disabled:opacity-40"
            disabled
            aria-label={readAloud}
          >
            <Volume2 />
          </Button>
        </div>
      )}
    </div>
  )
}

function Stopped() {
  const t = useT()
  return <p className="text-xs text-muted-foreground">{t("chat.stopped")}</p>
}

function FailureAlert({
  failure,
  kid,
  checking,
  onRetry,
}: {
  failure: Failure
  kid: boolean
  checking: boolean
  onRetry: () => void
}) {
  const t = useT()
  const view = failureView(failure.reason, { mode: failure.mode, kid })

  // Signing in again or losing access changes the screen; until then, and if the
  // session could be renewed, this is an ordinary failure. So is a used-up plan
  // once it has renewed: while it lasts, nothing is shown here.
  const error =
    view.type === "error"
      ? view
      : failureView("UPSTREAM", { mode: "write", kid })
  if (error.type !== "error") return null

  // Only a broken connection is shown as one.
  const Icon =
    error.bodyKey === "draw.error"
      ? ImageOff
      : error.titleKey === "chat.error.title"
        ? WifiOff
        : CircleAlert

  return (
    <Alert variant="destructive" className="px-3.5 py-2.5">
      <Icon />
      {error.titleKey && <AlertTitle>{t(error.titleKey)}</AlertTitle>}
      <AlertDescription className="col-start-2">
        {t(error.bodyKey)}
        {error.retryKey && (
          <Button
            variant="outline"
            size="lg"
            className="mt-2 flex hover:text-destructive"
            disabled={checking}
            onClick={onRetry}
          >
            <RotateCcw />
            {t(error.retryKey)}
          </Button>
        )}
      </AlertDescription>
    </Alert>
  )
}
