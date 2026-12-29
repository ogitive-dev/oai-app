// Two states the design does not draw, built from the same parts as its error
// page.

import { Button } from "@/components/ui/button"
import { Spinner } from "@/components/ui/spinner"
import { useT } from "../i18n/index.ts"

export function LoadingScreen() {
  const t = useT()
  return (
    <main className="screen-padding flex min-h-svh items-center justify-center">
      <Spinner
        className="size-6 text-muted-foreground"
        aria-label={t("login.submitting")}
      />
    </main>
  )
}

export function LoadErrorScreen({
  busy,
  onRetry,
}: {
  busy: boolean
  onRetry: () => void
}) {
  const t = useT()
  return (
    <main className="screen-padding flex min-h-svh flex-col items-center justify-center gap-5 text-center">
      <h1 className="text-lg font-semibold">{t("chat.error.title")}</h1>
      <Button size="lg" className="px-4" disabled={busy} onClick={onRetry}>
        {busy && <Spinner aria-hidden data-icon="inline-start" />}
        {t("chat.retry")}
      </Button>
    </main>
  )
}
