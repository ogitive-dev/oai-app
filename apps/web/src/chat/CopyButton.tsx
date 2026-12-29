import { Check, Copy } from "lucide-react"
import { useEffect, useState } from "react"
import { Button } from "@/components/ui/button"
import { useT } from "../i18n/index.ts"

export function CopyButton({ text }: { text: string }) {
  const t = useT()
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    if (!copied) return
    const timer = setTimeout(() => setCopied(false), 2000)
    return () => clearTimeout(timer)
  }, [copied])

  const label = t(copied ? "chat.copied" : "chat.copy")

  return (
    <Button
      variant="ghost"
      size="icon"
      className="text-muted-foreground"
      aria-label={label}
      title={label}
      onClick={() => {
        // Missing on an insecure address; then nothing is copied.
        void navigator.clipboard?.writeText(text).then(
          () => setCopied(true),
          () => {}
        )
      }}
    >
      {copied ? <Check /> : <Copy />}
    </Button>
  )
}
