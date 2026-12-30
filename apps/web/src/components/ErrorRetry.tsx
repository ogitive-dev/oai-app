import { Button } from "@/components/ui/button"
import { useT } from "../i18n/index.ts"

/** What did not arrive, and "try again". The caller lays the two out. */
export function ErrorRetry({
  text,
  onRetry,
  disabled,
}: {
  text: string
  onRetry: () => void
  disabled?: boolean
}) {
  const t = useT()
  return (
    <>
      <p role="alert" className="text-sm text-muted-foreground">
        {text}
      </p>
      <Button variant="outline" size="sm" disabled={disabled} onClick={onRetry}>
        {t("chat.retry")}
      </Button>
    </>
  )
}
