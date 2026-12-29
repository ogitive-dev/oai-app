// Above the login form, outside the installed app (D-042). On iOS the sign-in
// belongs in the installed app, which does not share the session of Safari.

import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { useT } from "../i18n/index.ts"
import { IosSteps } from "./IosSteps.tsx"
import { useInstall } from "./useInstall.ts"

export function InstallCard() {
  const t = useT()
  const { variant, install } = useInstall()
  if (!variant) return null

  return (
    <Card
      role="region"
      aria-labelledby="install-title"
      className="w-full max-w-sm border py-5 shadow-xs ring-0"
    >
      <CardContent className="flex flex-col gap-4 px-6">
        <div className="flex gap-3">
          <img src="/oai-app-icon.svg" alt="" className="size-10 shrink-0" />
          <div>
            <h2 id="install-title" className="text-[15px] font-semibold">
              {t("install.title")}
            </h2>
            <p className="mt-0.5 text-[13.5px] text-muted-foreground">
              {t("install.body")}
            </p>
          </div>
        </div>
        {variant === "prompt" && (
          <Button size="lg" className="w-full" onClick={install}>
            {t("install.button")}
          </Button>
        )}
        {variant === "ios" && (
          <>
            <IosSteps />
            <p className="font-medium">{t("install.ios.loginNote")}</p>
          </>
        )}
        {variant === "mac" && <p>{t("install.mac")}</p>}
      </CardContent>
    </Card>
  )
}
