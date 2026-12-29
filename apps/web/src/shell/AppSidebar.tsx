// The sidebar: new chat, threads, quota and a plain user row (D-024, D-034). On a phone it is a sheet.

import { ShieldCheck, SquarePen, Users, type LucideIcon } from "lucide-react"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarTrigger,
  useSidebar,
} from "@/components/ui/sidebar"
import { useT } from "../i18n/index.ts"
import type { Profile } from "../lib/supabase.ts"
import { QuotaBars } from "../quota/QuotaBars.tsx"
import type { QuotaState } from "../quota/useQuota.ts"
import type { Theme } from "../theme/theme.ts"
import { ThemeToggle } from "../theme/ThemeToggle.tsx"
import { ThreadList } from "../threads/ThreadList.tsx"
import type { Threads } from "../threads/useThreads.ts"

export function AppSidebar({
  profile,
  theme,
  onThemeChange,
  threads,
  quota,
  activeId,
  onOpen,
  onDelete,
  canReview,
  reviewing,
  urgent,
  onReview,
  canFamily,
  family,
  onFamily,
}: {
  profile: Profile
  theme: Theme
  onThemeChange: (theme: Theme) => void
  threads: Threads
  quota: QuotaState
  activeId: string | null
  /** null starts a new conversation. */
  onOpen: (id: string | null) => void
  onDelete: (id: string) => Promise<void>
  /** A parent who reads the children's overview (V3-03); never a kid. */
  canReview: boolean
  reviewing: boolean
  /** Unread urgent flags (V3-04). */
  urgent: number
  onReview: () => void
  /** The admin's "Family" screen (P01). */
  canFamily: boolean
  family: boolean
  onFamily: () => void
}) {
  const t = useT()
  const { setOpenMobile } = useSidebar()
  // Every choice also closes the sheet on a phone.
  const choose = (action: () => void) => () => {
    action()
    setOpenMobile(false)
  }
  const nav: NavEntry[] = [
    {
      key: "new",
      icon: SquarePen,
      label: t("drawer.new"),
      onClick: choose(() => onOpen(null)),
    },
    ...(canReview
      ? [
          {
            key: "review",
            icon: ShieldCheck,
            label: t("review.nav"),
            active: reviewing,
            badge: urgent,
            onClick: choose(onReview),
          },
        ]
      : []),
    ...(canFamily
      ? [
          {
            key: "family",
            icon: Users,
            label: t("family.title"),
            active: family,
            onClick: choose(onFamily),
          },
        ]
      : []),
  ]

  return (
    <Sidebar mobileTitle={t("drawer.title")}>
      {/* Safe areas of a phone, in the sheet and in the fixed sidebar. */}
      <div className="flex min-h-0 flex-1 flex-col pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)]">
        <SidebarHeader>
          <div className="flex h-9 items-center justify-between pl-1.5">
            <div className="flex items-center gap-2">
              <img src="/oai-app-icon.svg" alt="OAI" className="size-8" />
              <span className="text-xs text-muted-foreground group-data-[collapsible=icon]:hidden">
                {__APP_VERSION__}
              </span>
            </div>
            <SidebarTrigger size="icon" aria-label={t("drawer.close")} />
          </div>
          <SidebarMenu>
            {nav.map(({ key, icon: Icon, label, active, badge, onClick }) => (
              <SidebarMenuItem key={key}>
                <SidebarMenuButton isActive={active} onClick={onClick}>
                  <Icon />
                  <span>{label}</span>
                </SidebarMenuButton>
                {badge ? (
                  <SidebarMenuBadge className="rounded-full bg-destructive text-white peer-hover/menu-button:text-white peer-data-active/menu-button:text-white">
                    {badge}
                  </SidebarMenuBadge>
                ) : null}
              </SidebarMenuItem>
            ))}
          </SidebarMenu>
        </SidebarHeader>
        <SidebarContent>
          <ThreadList
            threads={threads}
            activeId={activeId}
            onOpen={(id) => choose(() => onOpen(id))()}
            onDelete={onDelete}
          />
        </SidebarContent>
        <SidebarFooter className="gap-2.5 border-t px-3 py-2.5">
          {quota.offer?.quota !== "off" && (
            <QuotaBars quota={quota.quota} blockedUntil={quota.blockedUntil} />
          )}
          {/* A plain row: no menu and no way to sign out (D-034). */}
          <div className="flex items-center gap-2.5">
            <Avatar className="rounded-lg after:hidden">
              <AvatarFallback className="rounded-lg text-xs font-semibold">
                {[...profile.display_name][0]?.toUpperCase()}
              </AvatarFallback>
            </Avatar>
            <div className="grid min-w-0 flex-1 text-sm leading-tight">
              <span className="truncate font-medium">
                {profile.display_name}
              </span>
              <span className="truncate text-xs text-muted-foreground">
                {profile.email}
              </span>
            </div>
            <ThemeToggle theme={theme} onChange={onThemeChange} />
          </div>
        </SidebarFooter>
      </div>
    </Sidebar>
  )
}

interface NavEntry {
  key: string
  icon: LucideIcon
  label: string
  active?: boolean
  badge?: number
  onClick: () => void
}
