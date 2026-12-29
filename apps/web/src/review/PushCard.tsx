// "Turn on notifications" (docs/design: review-calm), while this device has no
// subscription.

import { Bell } from "lucide-react"
import { useEffect, useState } from "react"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { useT } from "../i18n/index.ts"
import type { OaiClient } from "../lib/supabase.ts"
import { enablePush, isIos, pushState, type PushState } from "./push.ts"

export function PushCard({ client }: { client: OaiClient }) {
  const t = useT()
  const [state, setState] = useState<PushState>("none")
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let active = true
    pushState(client).then(
      (next) => active && setState(next),
      // It could not be stored: the button tries again.
      () => active && setState("prompt")
    )
    return () => {
      active = false
    }
  }, [client])

  if (state === "none") return null

  async function enable() {
    setBusy(true)
    try {
      setState(await enablePush(client))
    } catch {
      // The card stays, so it can be pressed again.
    }
    setBusy(false)
  }

  return (
    <Card>
      <CardContent className="flex gap-3">
        <Bell className="mt-0.5 size-4 shrink-0" />
        <div className="flex min-w-0 flex-col items-start gap-1">
          <p className="text-base font-medium">
            {t("review.push.enable.title")}
          </p>
          <p className="text-muted-foreground">
            {state === "denied"
              ? t("review.push.denied")
              : t("review.push.enable.body")}
            {state !== "denied" && isIos() && ` ${t("review.push.enable.ios")}`}
          </p>
          {state === "prompt" && (
            <Button className="mt-2" disabled={busy} onClick={enable}>
              {t("review.push.enable.button")}
            </Button>
          )}
        </div>
      </CardContent>
    </Card>
  )
}
