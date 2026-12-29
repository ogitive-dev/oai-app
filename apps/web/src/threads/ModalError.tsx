import { CircleAlert } from "lucide-react"
import { Alert, AlertTitle } from "@/components/ui/alert"
import { useT } from "../i18n/index.ts"

export function ModalError() {
  const t = useT()

  return (
    <Alert variant="destructive">
      <CircleAlert />
      <AlertTitle>{t("chat.error.title")}</AlertTitle>
    </Alert>
  )
}
