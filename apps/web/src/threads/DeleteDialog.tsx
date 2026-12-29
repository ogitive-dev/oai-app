import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { Spinner } from "@/components/ui/spinner"
import { cn } from "@/lib/utils"
import { useT } from "../i18n/index.ts"
import { MODAL } from "./modal.ts"
import { ModalError } from "./ModalError.tsx"
import { useModalAction } from "./useModalAction.ts"

export function DeleteDialog({
  title,
  onDelete,
  onClose,
}: {
  title: string
  onDelete: () => Promise<void>
  onClose: () => void
}) {
  const t = useT()
  const { busy, failed, run, onOpenChange } = useModalAction(onClose)

  return (
    <AlertDialog open onOpenChange={onOpenChange}>
      <AlertDialogContent
        className={cn(
          MODAL.content,
          "data-[size=default]:max-w-[calc(100%-2rem)] data-[size=default]:sm:max-w-sm"
        )}
      >
        <AlertDialogTitle className={MODAL.title}>
          {t("delete.title")}
        </AlertDialogTitle>
        <AlertDialogDescription className="wrap-anywhere">
          {t("delete.body", { title })}
        </AlertDialogDescription>
        {failed && <ModalError />}
        <AlertDialogFooter className={MODAL.footer}>
          <AlertDialogCancel size="lg" className={MODAL.cancel} disabled={busy}>
            {t("dialog.cancel")}
          </AlertDialogCancel>
          <AlertDialogAction
            size="lg"
            className="bg-destructive text-white hover:bg-destructive/90 dark:bg-destructive dark:hover:bg-destructive/90"
            disabled={busy}
            onClick={(event) => {
              // It stays open until the server has answered.
              event.preventDefault()
              run(onDelete)
            }}
          >
            {busy && <Spinner aria-hidden />}
            {t("delete.confirm")}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
