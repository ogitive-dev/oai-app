// The two bars above the user in the sidebar (D-027, D-030; docs/design:
// drawer, quota-bars). Shares of the plan only, never credits or percents.

import { useContext, useId } from "react"
import { Progress } from "@/components/ui/progress"
import { cn } from "@/lib/utils"
import { formatDay } from "../i18n/date.ts"
import { LocaleContext, useT } from "../i18n/index.ts"
import type { QuotaState } from "./useQuota.ts"

type Level = "normal" | "warn" | "crit"

/** Yellow from 80%, red from 95%. */
const levelOf = (percent: number): Level =>
  percent >= 95 ? "crit" : percent >= 80 ? "warn" : "normal"

const TEXT: Record<Level, string> = {
  normal: "text-muted-foreground",
  warn: "text-warning",
  crit: "text-destructive",
}

const BAR: Record<Level, string> = {
  normal: "bg-primary/18",
  warn: "bg-warning/22 *:data-[slot=progress-indicator]:bg-warning",
  crit: "bg-destructive/22 *:data-[slot=progress-indicator]:bg-destructive",
}

export function QuotaBars({ quota, blockedUntil }: QuotaState) {
  const t = useT()
  const locale = useContext(LocaleContext)
  /** In lower case, like the other words on the right. */
  const renews = (day: string) => {
    const text = t("quota.renews", { date: formatDay(locale, day) })
    return text.charAt(0).toLocaleLowerCase(locale) + text.slice(1)
  }

  // Used up: only the month is left to talk about.
  if (blockedUntil) {
    return (
      <QuotaBar
        label={t("quota.month")}
        percent={100}
        status={renews(blockedUntil)}
      />
    )
  }
  if (!quota) return null

  const { day_percent: day, month_percent: month, renews_on } = quota
  const today = {
    normal: day < 50 ? "quota.today.high" : "quota.today.mid",
    warn: "quota.today.warn",
    crit: "quota.today.crit",
  } as const

  return (
    <>
      <QuotaBar
        label={t("quota.today")}
        percent={day}
        status={t(today[levelOf(day)])}
      />
      <QuotaBar
        label={t("quota.month")}
        percent={month}
        status={
          levelOf(month) === "normal"
            ? renews(renews_on)
            : t(
                levelOf(month) === "warn"
                  ? "quota.month.warn"
                  : "quota.month.crit"
              )
        }
      />
    </>
  )
}

export function QuotaBar({
  label,
  percent,
  status,
}: {
  label: string
  percent: number
  status: string
}) {
  const id = useId()
  const level = levelOf(percent)

  return (
    <div className="flex flex-col gap-1.5 text-xs">
      <div className="flex justify-between gap-2">
        <span id={id} className="font-medium text-sidebar-foreground">
          {label}
        </span>
        <span className={cn("truncate", TEXT[level])}>{status}</span>
      </div>
      <Progress
        value={Math.min(percent, 100)}
        aria-labelledby={id}
        // The words, so that no number is read out.
        aria-valuetext={status}
        className={cn(
          "h-1.5 *:data-[slot=progress-indicator]:rounded-full",
          BAR[level]
        )}
      />
    </div>
  )
}
