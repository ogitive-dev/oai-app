// The frame of the app (plain shadcn/ui sidebar, D-047), laid out by docs/design.

import { ArrowLeft, Eye, SquarePen } from "lucide-react"
import { useEffect, useState, type ReactNode } from "react"
import { Button } from "@/components/ui/button"
import {
  SidebarInset,
  SidebarProvider,
  SidebarTrigger,
  useSidebar,
} from "@/components/ui/sidebar"
import { Toaster } from "@/components/ui/sonner"
import { cn } from "@/lib/utils"
import { ChatView } from "../chat/ChatView.tsx"
import type { ChatClientConfig } from "../chat/stream.ts"
import { useChat } from "../chat/useChat.ts"
import { useCompose } from "../chat/useCompose.ts"
import { FamilyScreen } from "../family/FamilyScreen.tsx"
import { useT } from "../i18n/index.ts"
import { InstallBanner } from "../install/InstallBanner.tsx"
import type { OaiClient, Profile } from "../lib/supabase.ts"
import { useQuota } from "../quota/useQuota.ts"
import { ReviewScreen } from "../review/ReviewScreen.tsx"
import { ReviewThread, ThreadTitle } from "../review/ReviewThread.tsx"
import { reviewView, type ReviewView } from "../review/target.ts"
import { useUnread } from "../review/useUnread.ts"
import type { Theme } from "../theme/theme.ts"
import { useThreads } from "../threads/useThreads.ts"
import { AppSidebar } from "./AppSidebar.tsx"

interface AppShellProps {
  client: OaiClient
  chatConfig: ChatClientConfig
  profile: Profile
  theme: Theme
  onThemeChange: (theme: Theme) => void
  /** The server says that the profile was turned off. */
  onAccessLost: () => void
}

const TOAST_OFFSET = {
  top: "calc(env(safe-area-inset-top) + 12px)",
  left: 12,
  right: 12,
}

export function AppShell({
  client,
  chatConfig,
  onAccessLost,
  ...props
}: AppShellProps) {
  const t = useT()
  const threads = useThreads(client, props.profile.role === "kid")
  const quota = useQuota(client, chatConfig)
  const chat = useChat({
    client,
    config: chatConfig,
    threadIds: threads.threads?.map((thread) => thread.id) ?? [],
    onSaved: threads.reload,
    onQuota: quota.receive,
    onUnfinished: quota.unfinished,
    onAccessLost,
  })
  const compose = useCompose()
  // The parent's overview (V3-03) or the admin's "Family" (P01): null is the chat.
  // Only a recipient has the first, and a kid never is one.
  const canReview =
    props.profile.review_recipient && props.profile.role !== "kid"
  // A tapped notification opens the app with the screen in the address.
  const [view, setView] = useState<ReviewView | { kind: "family" } | null>(() =>
    reviewView(window.location.href)
  )
  const canFamily = props.profile.role === "admin"
  const family = canFamily && view?.kind === "family"
  const reviewing = canReview && view?.kind !== "family" ? view : null
  const unread = useUnread(client, canReview)
  const reloadUnread = unread.reload
  useEffect(() => {
    if (reviewView(window.location.href)) {
      window.history.replaceState(null, "", window.location.pathname)
    }
    // The app was already open: the service worker says where to go.
    const worker = navigator.serviceWorker
    const onMessage = (event: MessageEvent) => {
      if (event.data?.type !== "oai-open") return
      const view = reviewView(String(event.data.url))
      if (!view) return
      setView(view)
      reloadUnread()
    }
    worker?.addEventListener("message", onMessage)
    return () => worker?.removeEventListener("message", onMessage)
  }, [reloadUnread])
  const { activeId } = chat
  const title =
    threads.threads?.find((thread) => thread.id === activeId)?.title ??
    t("chat.new_title")
  /** Empty only before the first message of a new conversation. */
  const started =
    activeId !== null || (chat.conversation.messages?.length ?? 0) > 0

  async function deleteThread(id: string) {
    await threads.remove(id)
    chat.remove(id)
  }

  return (
    <SidebarProvider
      // 260 px, as designed, plus the notch of a phone held sideways.
      style={
        {
          "--sidebar-width": "calc(16.25rem + env(safe-area-inset-left))",
        } as React.CSSProperties
      }
    >
      <AppSidebar
        {...props}
        threads={threads}
        quota={quota}
        activeId={activeId}
        onOpen={(id) => {
          setView(null)
          chat.open(id)
        }}
        onDelete={deleteThread}
        canReview={canReview}
        reviewing={reviewing !== null}
        urgent={unread.rows.length}
        onReview={() => {
          setView({ kind: "summary" })
          reloadUnread()
        }}
        canFamily={canFamily}
        family={family}
        onFamily={() => setView({ kind: "family" })}
      />
      {/* Safe areas of a phone; an open sidebar already covers the left one. */}
      <SidebarInset className="h-svh min-w-0 pt-[env(safe-area-inset-top)] pr-[env(safe-area-inset-right)] pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)] md:peer-data-[state=expanded]:pl-0">
        <Header
          onNew={() => {
            setView(null)
            chat.open(null)
          }}
          trailing={
            reviewing?.kind === "thread" && (
              <span className="mr-2 ml-auto flex items-center gap-1.5 text-sm">
                <Eye className="size-4" />
                {t("review.readonly")}
              </span>
            )
          }
          bare={reviewing !== null || family}
        >
          {reviewing?.kind === "thread" ? (
            <>
              <Button
                variant="ghost"
                size="icon-lg"
                aria-label={t("review.title")}
                onClick={() => setView({ kind: "summary" })}
              >
                <ArrowLeft />
              </Button>
              <ThreadTitle
                client={client}
                threadId={reviewing.target.threadId}
              />
            </>
          ) : reviewing ? (
            <h1 className="min-w-0 truncate px-1 text-[15px] font-medium">
              {t("review.title")}
            </h1>
          ) : family ? (
            <h1 className="min-w-0 truncate px-1 text-[15px] font-medium">
              {t("family.title")}
            </h1>
          ) : (
            started && (
              <span className="min-w-0 truncate px-1 text-[15px] font-medium">
                {title}
              </span>
            )
          )}
        </Header>
        <InstallBanner />
        {family ? (
          <FamilyScreen client={client} offer={quota.offer} />
        ) : reviewing?.kind === "summary" ? (
          <ReviewScreen
            client={client}
            off={quota.offer?.review === false}
            unread={unread.rows}
            onOpenThread={(target) => setView({ kind: "thread", target })}
          />
        ) : reviewing ? (
          <ReviewThread
            // A second notification replaces the open conversation.
            key={reviewing.target.messageId}
            client={client}
            target={reviewing.target}
            onRead={unread.read}
          />
        ) : (
          <ChatView
            client={client}
            profile={props.profile}
            chat={chat}
            compose={compose}
            quota={quota}
          />
        )}
      </SidebarInset>
      {/* Over the header, below a notch (docs/design: quota-daily). */}
      <Toaster
        position="top-center"
        offset={TOAST_OFFSET}
        mobileOffset={TOAST_OFFSET}
        // Long enough for a child to read two sentences.
        duration={8000}
        containerAriaLabel={t("toast.region")}
      />
    </SidebarProvider>
  )
}

function Header({
  children,
  onNew,
  trailing,
  bare,
}: {
  children: ReactNode
  onNew: () => void
  /** Replaces the new-conversation button (the parent's overview). */
  trailing?: ReactNode
  bare?: boolean
}) {
  const t = useT()
  const { open, setOpenMobile } = useSidebar()

  return (
    <header className="flex h-[52px] shrink-0 items-center gap-1 px-2">
      {/* An open sidebar on a desktop has its own trigger. */}
      <SidebarTrigger
        size="icon-lg"
        className={cn("[&_svg]:size-[18px]", open && "md:hidden")}
        aria-label={t("drawer.title")}
      />
      {children}
      {bare ? (
        trailing
      ) : (
        <Button
          variant="ghost"
          size="icon-lg"
          className="ml-auto [&_svg:not([class*='size-'])]:size-[18px]"
          aria-label={t("chat.new_title")}
          onClick={() => {
            onNew()
            setOpenMobile(false)
          }}
        >
          <SquarePen />
        </Button>
      )}
    </header>
  )
}
