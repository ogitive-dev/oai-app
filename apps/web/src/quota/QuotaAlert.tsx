// What stands above the composer (D-027; docs/design: quota-80,
// quota-exhausted).

import { Calendar, Info } from "lucide-react"
import { useContext } from "react"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { formatDay } from "../i18n/date.ts"
import { LocaleContext, useT } from "../i18n/index.ts"
import type { QuotaState } from "./useQuota.ts"

export function QuotaAlert({
  quota,
  blockedUntil,
  kid,
}: QuotaState & { kid: boolean }) {
  const t = useT()
  const locale = useContext(LocaleContext)

  if (blockedUntil) {
    return (
      <Alert className="px-3.5 py-2.5 *:[svg]:text-destructive">
        <Calendar />
        <AlertTitle>{t("limit.title")}</AlertTitle>
        <AlertDescription className="text-wrap">
          {t(kid ? "limit.body.kid" : "limit.body.adult", {
            date: formatDay(locale, blockedUntil),
          })}
        </AlertDescription>
      </Alert>
    )
  }
  if (quota?.month_warning !== "near") return null

  return (
    <Alert className="px-3.5 py-2.5 *:[svg]:text-warning">
      <Info />
      <AlertTitle>{t("quota.80.title")}</AlertTitle>
      <AlertDescription className="text-wrap">
        {t("quota.80.body")}
      </AlertDescription>
    </Alert>
  )
}
