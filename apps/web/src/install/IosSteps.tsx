// The way to the home screen of an iPhone or iPad (D-042).

import { Share, SquarePlus } from "lucide-react"
import { useT } from "../i18n/index.ts"

const STEPS = [
  { key: "install.ios.step1", icon: Share },
  { key: "install.ios.step2", icon: SquarePlus },
  { key: "install.ios.step3", icon: null },
] as const

export function IosSteps() {
  const t = useT()
  return (
    <ol className="flex list-decimal flex-col gap-1.5 pl-5">
      {STEPS.map(({ key, icon: Icon }) => (
        <li key={key}>
          {t(key)}
          {Icon && (
            <Icon
              aria-hidden
              className="ml-1.5 inline size-4 align-text-bottom"
            />
          )}
        </li>
      ))}
    </ol>
  )
}
