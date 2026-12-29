import { Palette } from "lucide-react"
import { useEffect, useRef, useState } from "react"
import { Button } from "@/components/ui/button"
import { Popover, PopoverAnchor, PopoverContent } from "@/components/ui/popover"
import { cn } from "@/lib/utils"
import { useT } from "../i18n/index.ts"
import { nextTheme, THEMES, type Theme } from "./theme.ts"

/** How long the popover stays after the last tap. */
const POPOVER_MS = 3000

// Literal colours: each dot shows another theme than
// the active one, so the CSS variables cannot be used.
const SWATCHES: Record<Theme, string> = {
  light: "bg-[oklch(0.97_0_0)]",
  dark: "bg-[oklch(0.145_0_0)]",
  plava: "bg-[oklch(0.32_0.088_262)]",
  zelena: "bg-[oklch(0.32_0.072_160)]",
  braon: "bg-[oklch(0.32_0.104_75)]",
  bordo: "bg-[oklch(0.32_0.096_15)]",
  ljubicasta: "bg-[oklch(0.32_0.088_300)]",
}

/** Every tap moves to the next theme; a short popover names it (D-035). */
export function ThemeToggle({
  theme,
  onChange,
}: {
  theme: Theme
  onChange: (theme: Theme) => void
}) {
  const t = useT()
  const [open, setOpen] = useState(false)
  const button = useRef<HTMLButtonElement>(null)

  // `theme` restarts the timer, so the popover stays while someone is tapping.
  useEffect(() => {
    if (!open) return
    const timer = setTimeout(() => setOpen(false), POPOVER_MS)
    return () => clearTimeout(timer)
  }, [open, theme])

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverAnchor asChild>
        <Button
          ref={button}
          variant="ghost"
          size="icon"
          aria-label={t("theme.toggle")}
          className={cn(open && "bg-sidebar-accent")}
          onClick={() => {
            onChange(nextTheme(theme))
            setOpen(true)
          }}
        >
          <Palette />
        </Button>
      </PopoverAnchor>
      <PopoverContent
        side="top"
        align="end"
        sideOffset={20}
        className="w-auto gap-2 px-3 py-2.5"
        // The focus stays on the switch, ready for the next press.
        onOpenAutoFocus={(event) => event.preventDefault()}
        onCloseAutoFocus={(event) => event.preventDefault()}
        onInteractOutside={(event) => {
          if (button.current?.contains(event.target as Node)) {
            event.preventDefault()
          }
        }}
      >
        <p role="status" className="text-[13px] font-medium">
          {t("theme.current", { name: t(`theme.${theme}`) })}
        </p>
        <div aria-hidden className="flex items-center gap-1.5">
          {THEMES.map((id) => (
            <span
              key={id}
              data-active={id === theme}
              className={cn(
                "size-[18px] rounded-full border-2 border-transparent data-[active=true]:border-foreground",
                SWATCHES[id]
              )}
            />
          ))}
        </div>
        <p className="text-xs text-muted-foreground">{t("theme.hint")}</p>
      </PopoverContent>
    </Popover>
  )
}
