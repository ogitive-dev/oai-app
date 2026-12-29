// The message box: text, then one row with camera (D-032), the modes (D-026),
// the strength and send/stop. Built on shadcn InputGroup and ToggleGroup.

import {
  MAX_MESSAGE_LENGTH,
  type ChatMode,
  type RequestStrength,
} from "@oai/shared"
import {
  ArrowUp,
  Camera,
  Image,
  MessageCircle,
  Mic,
  Square,
} from "lucide-react"
import type { Ref } from "react"
import { Button } from "@/components/ui/button"
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupTextarea,
} from "@/components/ui/input-group"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { cn } from "@/lib/utils"
import { useT } from "../i18n/index.ts"
import { StrengthPicker } from "./StrengthPicker.tsx"

// One pill look for the modes and the strength, so the row reads as one.
const PILL =
  "h-8 gap-1.5 rounded-full bg-secondary px-2.5 text-[13px] font-medium text-secondary-foreground hover:bg-secondary [&_svg:not([class*='size-'])]:size-3.5 disabled:opacity-45 max-sm:data-[tight=true]:gap-1 max-sm:data-[tight=true]:px-2"
const PILL_ON =
  "data-[state=on]:bg-primary data-[state=on]:text-primary-foreground"
// The select brings its own border and chevron; a phone has no room for it.
const PILL_SELECT =
  "border-0 py-0 dark:bg-secondary dark:hover:bg-secondary max-sm:[&>svg:last-child]:hidden"

export function Composer({
  ref,
  value,
  onChange,
  mode,
  onModeChange,
  strength,
  strengths,
  onStrengthChange,
  draw,
  busy,
  ready,
  locked,
  onSend,
  onStop,
}: {
  ref: Ref<HTMLTextAreaElement>
  value: string
  onChange: (value: string) => void
  mode: ChatMode
  onModeChange: (mode: ChatMode) => void
  strength: RequestStrength
  /** What the list of strengths shows. */
  strengths: readonly RequestStrength[]
  /** False: nobody draws, so there is no "Nacrtaj". */
  draw: boolean
  /** Missing for a child (D-015) and for a fixed strength (V06): no choice. */
  onStrengthChange?: (strength: RequestStrength) => void
  /** An answer is on its way: the button stops it. */
  busy: boolean
  /** False while the conversation cannot take a message. */
  ready: boolean
  /** The plan is used up: nothing can be typed or chosen (D-027). */
  locked: boolean
  onSend: () => void
  onStop: () => void
}) {
  const t = useT()
  const canSend = ready && !locked && !busy && value.trim() !== ""
  const placeholder = t(
    mode === "draw" ? "composer.placeholder.draw" : "composer.placeholder.adult"
  )
  const soon = (label: string) => `${label}, ${t("mode.soon")}`
  // The strength is for written answers only.
  const withStrength = Boolean(onStrengthChange) && mode === "write"
  // With the strength in the row, a phone shows only the chosen mode's name.
  const label = (name: ChatMode | "voice") => (
    <span className={cn(withStrength && name !== mode && "max-sm:sr-only")}>
      {t(`mode.${name}`)}
    </span>
  )
  const pill = (extra?: string) => cn(PILL, extra)

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault()
        if (canSend) onSend()
      }}
    >
      <InputGroup
        className={cn(
          "rounded-3xl bg-card shadow-xs has-disabled:bg-card has-disabled:opacity-100 dark:bg-input/30 dark:has-disabled:bg-input/30",
          locked && "has-disabled:opacity-55"
        )}
      >
        <InputGroupTextarea
          ref={ref}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          onKeyDown={(event) => {
            // Enter sends, Shift+Enter breaks the line, IME keeps its Enter.
            if (
              event.key === "Enter" &&
              !event.shiftKey &&
              !event.nativeEvent.isComposing
            ) {
              event.preventDefault()
              event.currentTarget.form?.requestSubmit()
            }
          }}
          placeholder={placeholder}
          aria-label={placeholder}
          disabled={locked}
          maxLength={MAX_MESSAGE_LENGTH}
          rows={1}
          enterKeyHint="send"
          className="max-h-40 min-h-11 px-4 pt-3.5 pb-1"
        />
        <InputGroupAddon
          align="block-end"
          className={cn("gap-1.5 px-2.5 pb-2", withStrength && "max-sm:px-2")}
        >
          <InputGroupButton
            type="button"
            variant="secondary"
            size="icon-sm"
            className="rounded-full"
            disabled
            aria-label={soon(t("composer.camera"))}
          >
            <Camera />
          </InputGroupButton>
          <div
            className={cn("flex items-center gap-1", withStrength && "min-w-0")}
          >
            <ToggleGroup
              type="single"
              spacing={1}
              value={mode}
              disabled={locked}
              // Tapping the chosen mode again must not leave none.
              onValueChange={(next) => {
                if (next === "write" || next === "draw") onModeChange(next)
              }}
              aria-label={t("mode.label")}
            >
              <ToggleGroupItem
                value="write"
                data-tight={withStrength}
                className={pill(PILL_ON)}
              >
                <MessageCircle />
                {label("write")}
              </ToggleGroupItem>
              {draw && (
                <ToggleGroupItem
                  value="draw"
                  data-tight={withStrength}
                  className={pill(PILL_ON)}
                >
                  <Image />
                  {label("draw")}
                </ToggleGroupItem>
              )}
              <ToggleGroupItem
                value="voice"
                data-tight={withStrength}
                className={pill(PILL_ON)}
                disabled
                aria-label={soon(t("mode.voice"))}
              >
                <Mic />
                {label("voice")}
              </ToggleGroupItem>
            </ToggleGroup>
            {withStrength && onStrengthChange && (
              <StrengthPicker
                value={strength}
                options={strengths}
                onChange={onStrengthChange}
                disabled={locked}
                className={cn(PILL, PILL_SELECT, "max-sm:gap-1 max-sm:px-2")}
              />
            )}
          </div>
          {busy ? (
            // Never the submit button, so that Enter cannot stop an answer.
            <Button
              key="stop"
              type="button"
              size="icon-lg"
              className="ml-auto rounded-full"
              aria-label={t("chat.stop")}
              onClick={onStop}
            >
              <Square className="size-3 fill-current" />
            </Button>
          ) : (
            <Button
              key="send"
              type="submit"
              size="icon-lg"
              className="ml-auto rounded-full disabled:opacity-40"
              disabled={!canSend}
              aria-label={t("composer.send")}
            >
              <ArrowUp />
            </Button>
          )}
        </InputGroupAddon>
      </InputGroup>
    </form>
  )
}
