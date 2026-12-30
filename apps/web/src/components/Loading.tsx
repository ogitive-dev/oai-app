import { Spinner } from "@/components/ui/spinner"
import { useT } from "../i18n/index.ts"

/** The spinner in the middle of a screen that is still being read. */
export function Loading() {
  const t = useT()
  return (
    <div className="flex flex-1 items-center justify-center">
      <Spinner
        className="size-5 text-muted-foreground"
        aria-label={t("status.loading")}
      />
    </div>
  )
}
