// The admin's own words in a kid's age group prompt (#88,
// design/tekst-profila/PROMPT.md): "how you write" and "homework" are edited, the
// intro and the safety rules are only shown. The texts come from the same
// generated file as the server's, loaded when the panel opens.

import { KID_PROMPT_MAX_CHARS, type AgeGroup } from "@oai/shared"
import { Lock } from "lucide-react"
import { useEffect, useId, useRef, useState } from "react"
import { toast } from "sonner"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Label } from "@/components/ui/label"
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet"
import { Skeleton } from "@/components/ui/skeleton"
import { Spinner } from "@/components/ui/spinner"
import { Textarea } from "@/components/ui/textarea"
import { cn } from "@/lib/utils"
import { useLocale, useT } from "../i18n/index.ts"
import type { OaiClient } from "../lib/supabase.ts"
import { useLoad } from "../review/useLoad.ts"
import { MODAL } from "../threads/modal.ts"
import { getKidPrompt, resetKidPrompt, setKidPrompt } from "./api.ts"
import { unbroken } from "./unbroken.ts"

const ENTRY = "oaiKidText"

// A reload closes the panel but stays on its history entry: step off it, or the
// next "back" would seem to do nothing.
if (window.history.state?.[ENTRY]) window.history.back()

interface Kid {
  id: string
  display_name: string
}

export function KidText({
  client,
  kid,
  group,
  edited,
  disabled,
  onEdited,
}: {
  client: OaiClient
  kid: Kid
  /** The saved age group of the kid; null has no text to edit. */
  group: AgeGroup | null
  edited: boolean
  /** Why the text cannot be opened now. */
  disabled: string | null
  onEdited: (edited: boolean) => void
}) {
  const t = useT()
  const [open, setOpen] = useState(false)
  const [discarding, setDiscarding] = useState(false)
  // What the panel says about itself, read by the events that would close it.
  const stateRef = useRef({ dirty: false, busy: false })
  const hint = useId()

  function close() {
    stateRef.current = { dirty: false, busy: false }
    setDiscarding(false)
    setOpen(false)
    // Takes away the history entry that "back" would have used.
    if (window.history.state?.[ENTRY]) window.history.back()
  }

  /** "Cancel", Esc and a tap outside. */
  function askToClose() {
    if (stateRef.current.busy) return
    if (stateRef.current.dirty) setDiscarding(true)
    else close()
  }

  useEffect(() => {
    if (!open) return
    // The back button of a phone closes the panel, not the app.
    const back = () => {
      if (stateRef.current.busy || stateRef.current.dirty) {
        window.history.pushState({ [ENTRY]: true }, "")
        if (!stateRef.current.busy) setDiscarding(true)
      } else {
        setOpen(false)
      }
    }
    const leave = (event: BeforeUnloadEvent) => {
      if (stateRef.current.dirty) event.preventDefault()
    }
    window.addEventListener("popstate", back)
    window.addEventListener("beforeunload", leave)
    return () => {
      window.removeEventListener("popstate", back)
      window.removeEventListener("beforeunload", leave)
    }
  }, [open])

  return (
    <Sheet
      open={open}
      onOpenChange={(next) => {
        if (!next) return askToClose()
        window.history.pushState({ [ENTRY]: true }, "")
        setOpen(true)
      }}
    >
      <div className="flex flex-wrap items-center gap-2">
        <SheetTrigger asChild>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={disabled !== null}
            aria-describedby={disabled ? hint : undefined}
          >
            {t("family.text.edit")}
          </Button>
        </SheetTrigger>
        {edited && <Badge variant="secondary">{t("family.text.edited")}</Badge>}
      </div>
      {disabled && (
        <p id={hint} className="text-sm text-muted-foreground">
          {disabled}
        </p>
      )}
      {group && (
        <SheetContent className="gap-0 data-[side=right]:w-full data-[side=right]:sm:max-w-xl">
          <Editor
            client={client}
            kid={kid}
            group={group}
            edited={edited}
            stateRef={stateRef}
            onEdited={onEdited}
            onCancel={askToClose}
            onSaved={close}
          />
          <Confirm
            open={discarding}
            title={t("family.text.discard_title")}
            body={t("family.text.discard_body")}
            cancel={t("family.text.keep_editing")}
            action={t("family.text.discard")}
            onCancel={() => setDiscarding(false)}
            onAction={close}
          />
        </SheetContent>
      )}
    </Sheet>
  )
}

/** The panel is as tall as what a phone's keyboard leaves of the screen. */
function useVisibleHeight() {
  const [height, setHeight] = useState(() => window.visualViewport?.height)
  useEffect(() => {
    const viewport = window.visualViewport
    if (!viewport) return
    const update = () => setHeight(viewport.height)
    viewport.addEventListener("resize", update)
    return () => viewport.removeEventListener("resize", update)
  }, [])
  return height
}

function Editor({
  client,
  kid,
  group,
  edited,
  stateRef,
  onEdited,
  onCancel,
  onSaved,
}: {
  client: OaiClient
  kid: Kid
  group: AgeGroup
  edited: boolean
  stateRef: React.RefObject<{ dirty: boolean; busy: boolean }>
  onEdited: (edited: boolean) => void
  onCancel: () => void
  onSaved: () => void
}) {
  const t = useT()
  const locale = useLocale()
  const height = useVisibleHeight()
  const loaded = useLoad(async () => {
    const [prompt, texts] = await Promise.all([
      getKidPrompt(client, kid.id),
      import("../../../../config/personas.ts"),
    ])
    return { prompt, texts }
  }, kid.id)
  // Null shows what is stored; typing makes a draft over it.
  const [draft, setDraft] = useState<{
    style: string
    homework: string
  } | null>(null)
  // The stored text after "restore", before the panel is opened again.
  const [restored, setRestored] = useState(false)
  const [restoring, setRestoring] = useState(false)
  const [busy, setBusy] = useState(false)

  const data = loaded.status === "ready" ? loaded.data : null
  // The kid's language for what is sent to the model, the admin's for the rules.
  const pack = data && data.texts.PACKS[group][data.prompt.locale]
  const stored =
    data && pack
      ? {
          style: (!restored && data.prompt.style) || pack.style,
          homework: (!restored && data.prompt.homework) || pack.homework,
        }
      : null
  const text = draft ?? stored
  const dirty =
    !!text &&
    !!stored &&
    (text.style !== stored.style || text.homework !== stored.homework)
  const valid = !!text && !problem(text.style) && !problem(text.homework)

  useEffect(() => {
    stateRef.current = { dirty, busy }
  }, [stateRef, dirty, busy])

  async function run(change: () => Promise<void>, done: () => void) {
    setBusy(true)
    try {
      await change()
      toast.success(t("family.saved"))
      done()
    } catch {
      toast.error(t("family.save_failed"))
    } finally {
      setBusy(false)
    }
  }

  function save() {
    if (!text || !pack) return
    // The text of the pack typed back is not an edit.
    const original =
      text.style === pack.style && text.homework === pack.homework
    run(
      () =>
        original
          ? resetKidPrompt(client, kid.id, group)
          : setKidPrompt(client, kid.id, group, text),
      () => {
        onEdited(!original)
        onSaved()
      }
    )
  }

  function restore() {
    setRestoring(false)
    run(
      () => resetKidPrompt(client, kid.id, group),
      () => {
        setRestored(true)
        setDraft(null)
        onEdited(false)
      }
    )
  }

  const packName = unbroken(t(`family.pack.${group}`))

  return (
    <div
      className="flex h-full min-h-0 flex-col pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]"
      style={{ maxHeight: height }}
    >
      <SheetHeader className="border-b">
        <SheetTitle className="wrap-anywhere">
          {t("family.text.title", { name: kid.display_name })}
        </SheetTitle>
        <div className="flex flex-wrap items-center gap-2">
          <SheetDescription>
            {t("family.text.pack", { pack: packName })}
          </SheetDescription>
          {edited && (
            <Badge variant="secondary">{t("family.text.edited")}</Badge>
          )}
        </div>
      </SheetHeader>
      <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-4">
        {loaded.status === "loading" && (
          <div className="flex flex-col gap-3" aria-busy>
            <Skeleton className="h-10" />
            <Skeleton className="h-32" />
            <Skeleton className="h-32" />
          </div>
        )}
        {loaded.status === "error" && (
          <div className="flex flex-col items-center gap-2 py-6">
            <p role="alert" className="text-sm text-muted-foreground">
              {t("family.retry")}
            </p>
            <Button variant="outline" size="sm" onClick={loaded.retry}>
              {t("chat.retry")}
            </Button>
          </div>
        )}
        {data && pack && text && (
          <>
            {data.prompt.locale !== locale && (
              <p className="text-sm text-muted-foreground">
                {t("family.text.language", {
                  language:
                    new Intl.DisplayNames([locale], { type: "language" }).of(
                      data.prompt.locale
                    ) ?? data.prompt.locale,
                })}
              </p>
            )}
            <p
              lang={data.prompt.locale}
              className="rounded-lg bg-muted px-3 py-2 text-muted-foreground"
            >
              {pack.intro}
            </p>
            <Field
              label={t("family.text.style")}
              lang={data.prompt.locale}
              value={text.style}
              disabled={busy}
              onChange={(style) => setDraft({ ...text, style })}
            />
            <Field
              label={t("family.text.homework")}
              lang={data.prompt.locale}
              value={text.homework}
              disabled={busy}
              onChange={(homework) => setDraft({ ...text, homework })}
            />
            <section className="flex flex-col gap-1.5">
              <h3 className="flex items-center gap-1.5 font-medium">
                <Lock aria-hidden className="size-4" />
                {t("family.text.safety")}
              </h3>
              <p className="text-muted-foreground">
                {t("family.text.safety_note")}
              </p>
              <p className="rounded-lg bg-muted px-3 py-2">
                {data.texts.PERSONAS[
                  group === "13-17" ? "safety-13-17" : "safety-6-12"
                ][locale].replace(/^\*\*[^*]+\*\*\s*/, "")}
              </p>
              <p className="text-muted-foreground">{t("family.text.auto")}</p>
            </section>
          </>
        )}
      </div>
      {/* A phone: "restore" on its own row, the other two halves of one. */}
      <SheetFooter className="grid grid-cols-2 border-t sm:flex sm:flex-row sm:justify-end">
        {data && (
          <Button
            variant="ghost"
            className="col-span-2 sm:mr-auto"
            disabled={busy || restored || !edited}
            onClick={() => setRestoring(true)}
          >
            {t("family.text.restore")}
          </Button>
        )}
        <Button
          variant="outline"
          className="only:col-span-2"
          disabled={busy}
          onClick={onCancel}
        >
          {t("dialog.cancel")}
        </Button>
        {data && (
          <Button disabled={busy || !dirty || !valid} onClick={save}>
            {busy && <Spinner aria-hidden />}
            {t("rename.save")}
          </Button>
        )}
      </SheetFooter>
      <Confirm
        open={restoring}
        title={t("family.text.restore_title")}
        body={t("family.text.restore_body", { pack: packName })}
        cancel={t("dialog.cancel")}
        action={t("family.text.restore_confirm")}
        onCancel={() => setRestoring(false)}
        onAction={restore}
      />
    </div>
  )
}

/** Counted as the database does, in characters and not in UTF-16 units. */
const length = (value: string) => [...value].length

function problem(value: string) {
  if (value.trim() === "") return "empty" as const
  return length(value) > KID_PROMPT_MAX_CHARS ? ("too_long" as const) : null
}

function Field({
  label,
  lang,
  value,
  disabled,
  onChange,
}: {
  label: string
  lang: string
  value: string
  disabled: boolean
  onChange: (value: string) => void
}) {
  const t = useT()
  const id = useId()
  const error = problem(value)

  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Textarea
        id={id}
        lang={lang}
        value={value}
        disabled={disabled}
        aria-invalid={!!error}
        aria-describedby={`${error ? `${id}-error ` : ""}${id}-count`}
        onChange={(event) => onChange(event.target.value)}
      />
      {error && (
        <p id={`${id}-error`} role="alert" className="text-destructive">
          {t(`family.text.${error}`)}
        </p>
      )}
      <p
        id={`${id}-count`}
        className={cn(
          "text-right text-xs",
          error === "too_long" ? "text-destructive" : "text-muted-foreground"
        )}
      >
        {t("family.text.counter", { count: String(length(value)) })}
      </p>
    </div>
  )
}

function Confirm({
  open,
  title,
  body,
  cancel,
  action,
  onCancel,
  onAction,
}: {
  open: boolean
  title: string
  body: string
  cancel: string
  action: string
  onCancel: () => void
  onAction: () => void
}) {
  return (
    <AlertDialog open={open} onOpenChange={(next) => !next && onCancel()}>
      <AlertDialogContent
        className={cn(
          MODAL.content,
          "data-[size=default]:max-w-[calc(100%-2rem)] data-[size=default]:sm:max-w-sm"
        )}
      >
        <AlertDialogTitle className={MODAL.title}>{title}</AlertDialogTitle>
        <AlertDialogDescription>{body}</AlertDialogDescription>
        <AlertDialogFooter className={MODAL.footer}>
          <AlertDialogCancel size="lg" className={MODAL.cancel}>
            {cancel}
          </AlertDialogCancel>
          <AlertDialogAction size="lg" onClick={onAction}>
            {action}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
