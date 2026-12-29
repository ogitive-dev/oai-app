// The main area of the app: the open conversation and the composer under it.

import {
  REQUEST_STRENGTHS,
  type ChatMode,
  type RequestStrength,
} from "@oai/shared"
import { Info } from "lucide-react"
import { useRef, useState } from "react"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Spinner } from "@/components/ui/spinner"
import { useT } from "../i18n/index.ts"
import type { OaiClient, Profile } from "../lib/supabase.ts"
import { QuotaAlert } from "../quota/QuotaAlert.tsx"
import type { QuotaState } from "../quota/useQuota.ts"
import { Composer } from "./Composer.tsx"
import { EmptyChat } from "./EmptyChat.tsx"
import { MessageList } from "./MessageList.tsx"
import { openFailure, type Chat } from "./useChat.ts"

export function ChatView({
  client,
  profile,
  chat,
  quota: { quota, blockedUntil, offer },
}: {
  client: OaiClient
  profile: Profile
  chat: Chat
  quota: QuotaState
}) {
  const t = useT()
  const [draft, setDraft] = useState("")
  const [picked, setMode] = useState<ChatMode>("write")
  // Kept until the app is closed. A child cannot change it, so it never sends
  // "power", the one strength the server refuses a child. A fixed strength
  // (V06) is the server's to apply, whatever is sent.
  const [wanted, setStrength] = useState<RequestStrength>("normal")
  // Only what the instance has a key for (#92).
  const offered = offer?.strengths ?? REQUEST_STRENGTHS
  const strength = offered.includes(wanted) ? wanted : (offered[0] ?? wanted)
  const offersDraw = offer?.draw !== false
  const mode = offersDraw ? picked : "write"
  const nobody = offered.length === 0
  const kid = profile.role === "kid"
  const choosesStrength = !kid && !profile.fixed_strength && offered.length > 1
  const input = useRef<HTMLTextAreaElement>(null)
  const { conversation } = chat
  const { messages, busy, checking, stopped, loadFailed } = conversation
  /** The plan is used up: nothing can be sent until it renews. */
  const locked = blockedUntil !== null
  const over = !locked && quota?.month_warning === "over"

  // No "try again" while sending is blocked.
  const open = locked ? null : openFailure(conversation, mode)
  // Nobody may answer a child (§5.3), so a question left without an answer, such
  // as a refused one opened again, was not cut off: no "try again".
  const barred = kid && nobody && open !== null
  const failure = barred
    ? { ...open, reason: "MINORS_NOT_ALLOWED" as const }
    : open

  async function send() {
    setDraft("")
    const restore = await chat.send(draft, mode, strength)
    // Unless something new has been typed meanwhile.
    if (restore) setDraft((current) => current || restore)
  }

  function conversationArea() {
    if (!messages) {
      return (
        <div className="flex flex-1 flex-col items-center justify-center gap-2">
          {loadFailed ? (
            <>
              <p role="alert" className="text-sm text-muted-foreground">
                {t("chat.error.title")}
              </p>
              <Button variant="outline" size="sm" onClick={chat.reload}>
                {t("chat.retry")}
              </Button>
            </>
          ) : (
            <Spinner
              className="size-5 text-muted-foreground"
              aria-label={t("status.loading")}
            />
          )}
        </div>
      )
    }

    if (messages.length === 0 && !failure) {
      return (
        <EmptyChat
          profile={profile}
          mode={mode}
          offersDraw={offersDraw}
          offersSuggestions={!nobody}
          onSuggestion={(text, suggestion) => {
            // Filled in, not sent: some of them need something added.
            setDraft(text)
            setMode(suggestion.draw ? "draw" : "write")
            input.current?.focus()
          }}
        />
      )
    }
    return (
      <MessageList
        // Another conversation starts at its end.
        key={chat.activeId}
        client={client}
        messages={messages}
        stopped={stopped}
        failure={failure}
        checking={checking}
        kid={kid}
        onRetry={() => void chat.retry(mode, strength)}
      />
    )
  }

  return (
    <>
      {conversationArea()}
      <div className="mx-auto flex w-full max-w-190 shrink-0 flex-col gap-2 px-3 pt-2 pb-1.5">
        <QuotaAlert quota={quota} blockedUntil={blockedUntil} kid={kid} />
        {/* Not two reasons at once: the conversation already gives one. */}
        {nobody && !barred && (
          <Alert className="px-3.5 py-2.5">
            <Info />
            <AlertTitle>
              {t(kid ? "chat.nominors.title" : "chat.nobody.title")}
            </AlertTitle>
            <AlertDescription className="text-wrap">
              {t(kid ? "chat.nominors.body" : "chat.nobody.body")}
            </AlertDescription>
          </Alert>
        )}
        <Composer
          ref={input}
          value={draft}
          onChange={setDraft}
          mode={mode}
          onModeChange={setMode}
          strength={strength}
          strengths={offered}
          draw={offersDraw}
          onStrengthChange={choosesStrength ? setStrength : undefined}
          busy={busy}
          ready={messages !== null && !checking}
          locked={locked || nobody}
          onSend={() => void send()}
          onStop={chat.stop}
        />
        {over ? (
          // A gentle sign that stays, in place of the disclaimer (D-027).
          <p className="flex items-center justify-center gap-1.5 text-center text-[11.5px] text-muted-foreground">
            <span
              aria-hidden
              className="size-1.5 shrink-0 rounded-full bg-destructive"
            />
            {t("quota.over")}
          </p>
        ) : (
          <p className="text-center text-[11.5px] text-muted-foreground">
            <span className="hidden md:inline">
              {t("chat.keyboard_hint")} ·{" "}
            </span>
            {t("chat.disclaimer")}
          </p>
        )}
      </div>
    </>
  )
}
