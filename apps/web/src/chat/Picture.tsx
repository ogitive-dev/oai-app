// A drawn picture (docs/design: draw-generating, draw-result): the wait while it
// is drawn, and the finished one, downloaded with the session (ADR-004), with
// the buttons to keep and to share it (D-024).

import { Download, Share } from "lucide-react"
import { useEffect, useRef, useState, type ReactNode } from "react"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { Spinner } from "@/components/ui/spinner"
import { useT } from "../i18n/index.ts"
import type { OaiClient } from "../lib/supabase.ts"
import { downloadPicture } from "./api.ts"

function Frame({ children }: { children: ReactNode }) {
  return (
    <Card className="aspect-square w-full max-w-70 items-center justify-center gap-3 py-0">
      {children}
    </Card>
  )
}

export function DrawingPicture() {
  const t = useT()

  return (
    <div role="status">
      <Frame>
        {/* A faded ring of dots, drawn with a gradient mask. */}
        <div
          aria-hidden
          className="size-24 rounded-full bg-[radial-gradient(circle,var(--muted-foreground)_1.2px,transparent_1.6px)] bg-size-[8px_8px] opacity-60 mask-[radial-gradient(circle,#000_40%,transparent_70%)]"
        />
        <p className="flex items-center gap-2 px-3 text-sm text-muted-foreground">
          <Spinner aria-hidden className="size-3.5 shrink-0" />
          {t("draw.generating")}
        </p>
      </Frame>
    </div>
  )
}

export function Picture({
  client,
  path,
  alt,
}: {
  client: OaiClient
  path: string
  /** What was asked for. */
  alt: string
}) {
  const t = useT()
  const [loaded, setLoaded] = useState<{
    path: string
    /** Missing if the download failed. */
    picture?: { url: string; file: File }
  }>()
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let active = true
    let url: string | null = null
    downloadPicture(client, path).then(
      (blob) => {
        if (!active) return
        url = URL.createObjectURL(blob)
        const name = `oai-${path.split("/").pop()}`
        const file = new File([blob], name, { type: blob.type })
        setLoaded({ path, picture: { url, file } })
      },
      () => {
        if (active) setLoaded({ path })
      }
    )
    return () => {
      active = false
      if (url) URL.revokeObjectURL(url)
    }
  }, [client, path, attempt])

  const current = loaded?.path === path ? loaded : undefined

  return (
    <>
      <Frame>
        {current?.picture ? (
          <img
            src={current.picture.url}
            alt={alt}
            className="size-full object-cover"
          />
        ) : current ? (
          <>
            <p role="alert" className="text-sm text-muted-foreground">
              {t("chat.error.title")}
            </p>
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setLoaded(undefined)
                setAttempt((n) => n + 1)
              }}
            >
              {t("chat.retry")}
            </Button>
          </>
        ) : (
          <Spinner
            className="text-muted-foreground"
            aria-label={t("status.loading")}
          />
        )}
      </Frame>
      {current?.picture && <PictureActions {...current.picture} />}
    </>
  )
}

const ACTION = "bg-card px-3 text-[13px] text-muted-foreground shadow-xs"

function PictureActions({ url, file }: { url: string; file: File }) {
  const t = useT()
  const link = useRef<HTMLAnchorElement>(null)
  // Where files cannot be shared, "Download" is what is left (D-024).
  const shareable = navigator.canShare?.({ files: [file] }) ?? false

  return (
    <div className="flex gap-1.5">
      <Button asChild variant="outline" className={ACTION}>
        <a ref={link} href={url} download={file.name}>
          <Download />
          {t("draw.download")}
        </a>
      </Button>
      {shareable && (
        <Button
          variant="outline"
          className={ACTION}
          onClick={() => {
            navigator.share({ files: [file] }).catch((error: Error) => {
              // Closing the share sheet is not a failure.
              if (error.name !== "AbortError") link.current?.click()
            })
          }}
        >
          <Share />
          {t("draw.share")}
        </Button>
      )}
    </div>
  )
}
