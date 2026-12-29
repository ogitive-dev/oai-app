// A thin bar over the chat of an app that runs in a browser tab (D-042).

import { Download } from "lucide-react"
import { useState } from "react"
import { Alert } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import { useT } from "../i18n/index.ts"
import { readStored, writeStored } from "../lib/storage.ts"
import { IosSteps } from "./IosSteps.tsx"
import { useInstall } from "./useInstall.ts"
import { DISMISSED_KEY, isDismissed } from "./variant.ts"

export function InstallBanner() {
  const t = useT()
  const { variant, install } = useInstall()
  // In the state too: the storage of a private window may not keep it.
  const [dismissed, setDismissed] = useState(() =>
    isDismissed(readStored(DISMISSED_KEY), Date.now())
  )
  if (!variant || dismissed) return null
  const steps = variant === "ios"

  function later() {
    writeStored(DISMISSED_KEY, String(Date.now()))
    setDismissed(true)
  }

  return (
    <div className="mx-auto w-full max-w-190 shrink-0 px-3 pt-1">
      <Alert
        // Not an alert: nothing went wrong and nothing has to be read out.
        role="region"
        aria-label={t("install.title")}
        // The icon stays level with a line that has the buttons beside it.
        className={cn(!steps && "sm:*:[svg]:translate-y-1.5")}
      >
        <Download aria-hidden />
        <div
          className={cn(
            "col-start-2 flex flex-col gap-2",
            !steps && "sm:flex-row sm:items-center sm:justify-between"
          )}
        >
          <p>{t(variant === "mac" ? "install.mac" : "install.title")}</p>
          {steps && <IosSteps />}
          {/* A ghost button alone lines its label up with the text above. */}
          <div
            className={cn(
              "flex shrink-0 gap-1",
              variant !== "prompt" && "-ml-2.5"
            )}
          >
            {variant === "prompt" && (
              <Button variant="outline" size="sm" onClick={install}>
                {t("install.button")}
              </Button>
            )}
            <Button variant="ghost" size="sm" onClick={later}>
              {t("install.later")}
            </Button>
          </div>
        </div>
      </Alert>
    </div>
  )
}
