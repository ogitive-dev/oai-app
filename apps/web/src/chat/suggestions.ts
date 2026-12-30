// The questions offered on an empty conversation (docs/copy.md, per profile).

import { DEFAULT_AGE_GROUP } from "@oai/shared"
import {
  BookOpen,
  Calculator,
  CalendarDays,
  ChefHat,
  CloudSun,
  FileCheck,
  Globe,
  Image,
  Languages,
  Mail,
  MapPin,
  Sparkles,
  Volleyball,
  type LucideIcon,
} from "lucide-react"
import type { MessageKey } from "../i18n/index.ts"
import type { Profile } from "../lib/supabase.ts"

export interface Suggestion {
  key: MessageKey
  icon: LucideIcon
  /** Opens the draw mode. */
  draw?: true
}

const KID: Suggestion[] = [
  { key: "suggest.kid.fractions", icon: BookOpen },
  { key: "suggest.kid.quiz", icon: Volleyball },
  { key: "suggest.kid.volcanoes", icon: Globe },
  { key: "suggest.kid.draw", icon: Image, draw: true },
]

const YOUNG_KID: Suggestion[] = [
  { key: "suggest.young.sky", icon: CloudSun },
  { key: "suggest.young.dragon", icon: Sparkles },
  { key: "suggest.young.math", icon: Calculator },
  { key: "suggest.young.draw", icon: Image, draw: true },
]

const TEEN: Suggestion[] = [
  { key: "suggest.teen.explain", icon: BookOpen },
  { key: "suggest.teen.plan", icon: CalendarDays },
  { key: "suggest.teen.essay", icon: FileCheck },
  { key: "suggest.teen.cover", icon: Image, draw: true },
]

const ADULT: Suggestion[] = [
  { key: "suggest.adult.dinner", icon: ChefHat },
  { key: "suggest.adult.polite", icon: Mail },
  { key: "suggest.adult.weekend", icon: MapPin },
  { key: "suggest.adult.translate", icon: Languages },
]

const BY_AGE = { "6-8": YOUNG_KID, "9-12": KID, "13-17": TEEN }

/** A kid's age group picks the set; without one it is 9-12. */
export function suggestionsFor({ role, age_group }: Profile) {
  return role === "kid" ? BY_AGE[age_group ?? DEFAULT_AGE_GROUP] : ADULT
}
