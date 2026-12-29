// The strength of the answers, in the row of the modes of the composer (R14b).
// A child does not get it (D-015), so "power" is for adult and admin only
// (ADR-005); the function checks that, not this list.

import type { RequestStrength } from "@oai/shared"
import { Gauge } from "lucide-react"
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { cn } from "@/lib/utils"
import { useT } from "../i18n/index.ts"

export function StrengthPicker({
  value,
  options,
  onChange,
  disabled,
  className,
}: {
  value: RequestStrength
  options: readonly RequestStrength[]
  onChange: (strength: RequestStrength) => void
  disabled: boolean
  /** The look of a mode button, so that the row reads as one. */
  className: string
}) {
  const t = useT()

  return (
    <Select
      value={value}
      disabled={disabled}
      onValueChange={(next) => onChange(next as RequestStrength)}
    >
      <SelectTrigger
        // The name gives way before the row gets wider than the phone.
        className={cn("min-w-0 shrink", className)}
        aria-label={`${t("strength.label")}: ${t(`strength.${value}`)}`}
      >
        <Gauge />
        {/* Only the name; the list shows the descriptions too. */}
        <SelectValue>
          <span className="truncate">{t(`strength.${value}`)}</span>
        </SelectValue>
      </SelectTrigger>
      <SelectContent
        position="popper"
        side="top"
        align="end"
        collisionPadding={16}
        className="w-70 max-w-[calc(100vw-2rem)]"
      >
        <SelectGroup>
          <SelectLabel>{t("strength.label")}</SelectLabel>
          {options.map((strength) => (
            <SelectItem
              key={strength}
              value={strength}
              className="py-1.5 data-[state=checked]:bg-accent"
            >
              <span className="flex flex-col">
                <span>{t(`strength.${strength}`)}</span>
                <span className="text-xs text-muted-foreground!">
                  {t(`strength.${strength}.desc`)}
                </span>
              </span>
            </SelectItem>
          ))}
        </SelectGroup>
      </SelectContent>
    </Select>
  )
}
