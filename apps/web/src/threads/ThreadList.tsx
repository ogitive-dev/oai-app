// The conversations in the sidebar, by date, each with rename and delete
// (docs/design: drawer, rename-dialog, delete-dialog).

import { Ellipsis, Image, MessageSquare, Pencil, Trash2 } from "lucide-react"
import { memo, useCallback, useLayoutEffect, useRef, useState } from "react"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import {
  Empty,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty"
import {
  SidebarGroup,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuAction,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarMenuSkeleton,
  useSidebar,
} from "@/components/ui/sidebar"
import { cn } from "@/lib/utils"
import { ErrorRetry } from "../components/ErrorRetry.tsx"
import { useT } from "../i18n/index.ts"
import type { Thread } from "./api.ts"
import { DeleteDialog } from "./DeleteDialog.tsx"
import { groupByDate } from "./group.ts"
import { RenameDialog } from "./RenameDialog.tsx"
import type { Threads } from "./useThreads.ts"

interface ThreadListProps {
  threads: Threads
  activeId: string | null
  onOpen: (id: string) => void
  onDelete: (id: string) => Promise<void>
}

export function ThreadList({
  threads: { threads, failed, busy, reload, rename },
  activeId,
  onOpen,
  onDelete,
}: ThreadListProps) {
  const t = useT()
  const [dialog, setDialog] = useState<{
    kind: "rename" | "delete"
    thread: Thread
  } | null>(null)
  const close = () => setDialog(null)
  // The same functions on every render, so that only a changed row is drawn
  // again: this list is rendered with each piece of an arriving answer.
  const latestOpen = useRef(onOpen)
  useLayoutEffect(() => {
    latestOpen.current = onOpen
  })
  const open = useCallback((id: string) => latestOpen.current(id), [])
  const act = useCallback(
    (kind: "rename" | "delete", thread: Thread) => setDialog({ kind, thread }),
    []
  )

  if (!threads) {
    return failed ? (
      <SidebarGroup className="items-start gap-2 px-4">
        <ErrorRetry
          text={t("chat.error.title")}
          onRetry={reload}
          disabled={busy}
        />
      </SidebarGroup>
    ) : (
      <SidebarGroup aria-busy="true">
        <SidebarMenuSkeleton />
        <SidebarMenuSkeleton />
        <SidebarMenuSkeleton />
      </SidebarGroup>
    )
  }

  if (threads.length === 0) {
    return (
      <Empty className="flex-none">
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <MessageSquare />
          </EmptyMedia>
          <EmptyTitle>{t("drawer.empty")}</EmptyTitle>
        </EmptyHeader>
      </Empty>
    )
  }

  return (
    <>
      {groupByDate(threads).map((group) => (
        <SidebarGroup key={group.group} className="py-1.5">
          <SidebarGroupLabel>{t(`drawer.${group.group}`)}</SidebarGroupLabel>
          <SidebarMenu>
            {group.threads.map((thread) => (
              <ThreadItem
                key={thread.id}
                thread={thread}
                active={thread.id === activeId}
                onOpen={open}
                onAction={act}
              />
            ))}
          </SidebarMenu>
        </SidebarGroup>
      ))}
      {dialog?.kind === "rename" && (
        <RenameDialog
          title={dialog.thread.title ?? ""}
          onSave={(title) => rename(dialog.thread.id, title)}
          onClose={close}
        />
      )}
      {dialog?.kind === "delete" && (
        <DeleteDialog
          title={dialog.thread.title ?? t("chat.new_title")}
          onDelete={() => onDelete(dialog.thread.id)}
          onClose={close}
        />
      )}
    </>
  )
}

const ThreadItem = memo(function ThreadItem({
  thread,
  active,
  onOpen,
  onAction,
}: {
  thread: Thread
  active: boolean
  onOpen: (id: string) => void
  onAction: (kind: "rename" | "delete", thread: Thread) => void
}) {
  const t = useT()
  const { isMobile } = useSidebar()
  /** The modal to open once the menu has closed. */
  const chosen = useRef<"rename" | "delete">(null)

  return (
    <SidebarMenuItem>
      <SidebarMenuButton
        isActive={active}
        aria-current={active ? "page" : undefined}
        onClick={() => onOpen(thread.id)}
      >
        {thread.hasImage && <Image aria-hidden />}
        <span>{thread.title ?? t("chat.new_title")}</span>
      </SidebarMenuButton>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <SidebarMenuAction
            aria-label={t("drawer.more")}
            // Shown on the open conversation, and elsewhere under a mouse or
            // the keyboard. A hidden one must not catch a tap.
            className={cn(
              !active &&
                "pointer-events-none opacity-0 group-focus-within/menu-item:pointer-events-auto group-focus-within/menu-item:opacity-100 group-hover/menu-item:pointer-events-auto group-hover/menu-item:opacity-100 aria-expanded:pointer-events-auto aria-expanded:opacity-100"
            )}
          >
            <Ellipsis />
          </SidebarMenuAction>
        </DropdownMenuTrigger>
        <DropdownMenuContent
          className="w-45"
          side={isMobile ? "bottom" : "right"}
          align={isMobile ? "end" : "start"}
          // Runs before the menu gives the focus back to its button. A modal
          // opened earlier would lose it to that, and the first letters typed.
          onCloseAutoFocus={() => {
            if (chosen.current) onAction(chosen.current, thread)
            chosen.current = null
          }}
        >
          <DropdownMenuItem
            className="gap-2 px-2 py-1.5"
            onSelect={() => {
              chosen.current = "rename"
            }}
          >
            <Pencil />
            {t("drawer.rename")}
          </DropdownMenuItem>
          <DropdownMenuItem
            className="gap-2 px-2 py-1.5"
            variant="destructive"
            onSelect={() => {
              chosen.current = "delete"
            }}
          >
            <Trash2 />
            {t("drawer.delete")}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </SidebarMenuItem>
  )
})
