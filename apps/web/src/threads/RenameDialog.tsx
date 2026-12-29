import { useState } from "react"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogFooter,
  DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Spinner } from "@/components/ui/spinner"
import { useT } from "../i18n/index.ts"
import { MODAL } from "./modal.ts"
import { ModalError } from "./ModalError.tsx"
import { useModalAction } from "./useModalAction.ts"

/** Longer than any title oai-chat makes (3–6 words). */
const MAX_TITLE_LENGTH = 100

export function RenameDialog({
  title,
  onSave,
  onClose,
}: {
  title: string
  onSave: (title: string) => Promise<void>
  onClose: () => void
}) {
  const t = useT()
  const [value, setValue] = useState(title)
  const { busy, failed, run, onOpenChange } = useModalAction(onClose)
  const next = value.trim()

  function submit(event: React.FormEvent) {
    event.preventDefault()
    if (!next || busy) return
    if (next === title) onClose()
    else run(() => onSave(next))
  }

  return (
    <Dialog open onOpenChange={onOpenChange}>
      <DialogContent className={MODAL.content} aria-describedby={undefined}>
        <DialogTitle className={MODAL.title}>{t("rename.title")}</DialogTitle>
        <form className="mt-2 grid gap-2" onSubmit={submit}>
          {/* The dialog focuses and selects it. */}
          <Input
            className="h-9 bg-card dark:bg-background"
            aria-label={t("rename.title")}
            placeholder={t("chat.new_title")}
            maxLength={MAX_TITLE_LENGTH}
            autoComplete="off"
            enterKeyHint="done"
            readOnly={busy}
            value={value}
            onChange={(event) => setValue(event.target.value)}
          />
          {failed && <ModalError />}
          <DialogFooter className={MODAL.footer}>
            <DialogClose asChild>
              <Button
                type="button"
                variant="outline"
                size="lg"
                className={MODAL.cancel}
                disabled={busy}
              >
                {t("dialog.cancel")}
              </Button>
            </DialogClose>
            <Button type="submit" size="lg" disabled={!next || busy}>
              {busy && <Spinner aria-hidden />}
              {t("rename.save")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
