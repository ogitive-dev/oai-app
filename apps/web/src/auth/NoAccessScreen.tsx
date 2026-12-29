// No access (docs/design: no-access): a big code, a short explanation and the
// only way to sign out in the whole app (D-034). Built on shadcn Empty.

import { Button } from "@/components/ui/button"
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
} from "@/components/ui/empty"
import { Spinner } from "@/components/ui/spinner"
import { useT } from "../i18n/index.ts"

export function NoAccessScreen({
  kid,
  busy,
  onRetry,
  onSignOut,
}: {
  kid: boolean
  busy: boolean
  onRetry: () => void
  onSignOut: () => void
}) {
  const t = useT()

  return (
    <main className="screen-padding flex min-h-svh items-center justify-center">
      <Empty className="max-w-xs flex-none gap-5 border-0 p-0">
        <EmptyHeader className="gap-2.5">
          <p className="text-[64px] leading-none font-bold tracking-tight">
            {t("noaccess.code")}
          </p>
          <h1 className="text-lg font-semibold">{t("noaccess.title")}</h1>
          <EmptyDescription className="max-w-70 text-wrap leading-5">
            {t(kid ? "noaccess.body.kid" : "noaccess.body.adult")}
          </EmptyDescription>
        </EmptyHeader>
        <EmptyContent className="max-w-none flex-row flex-wrap justify-center gap-2">
          <Button
            variant="outline"
            size="lg"
            className="bg-card px-4"
            onClick={onSignOut}
          >
            {t("noaccess.logout")}
          </Button>
          <Button size="lg" className="px-4" disabled={busy} onClick={onRetry}>
            {busy && <Spinner aria-hidden data-icon="inline-start" />}
            {t("noaccess.retry")}
          </Button>
        </EmptyContent>
      </Empty>
    </main>
  )
}
