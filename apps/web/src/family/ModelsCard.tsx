// Which 1min model answers each strength (#91), for every member. Without a
// choice a strength has the model of config/instance.ts.

import { STRENGTHS, type ChosenModels, type Strength } from "@oai/shared"
import { useId, useState } from "react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Skeleton } from "@/components/ui/skeleton"
import {
  CHOOSABLE_MODELS,
  MODEL_PRICES,
  STRENGTH_MODELS,
  type ModelId,
} from "../../../../config/models.ts"
import { useLocale, useT } from "../i18n/index.ts"
import type { OaiClient } from "../lib/supabase.ts"
import { useLoad } from "../review/useLoad.ts"
import { getModels, setModels } from "./api.ts"

/** The select has no empty value: this one stands for "no choice". */
const DEFAULT = "default"

export function ModelsCard({ client }: { client: OaiClient }) {
  const t = useT()
  const loaded = useLoad(() => getModels(client), "models")
  // A database from before #91 has nothing to choose.
  if (loaded.status === "ready" && !loaded.data) return null

  return (
    <Card role="group" aria-label={t("family.models.title")}>
      <CardHeader>
        <CardTitle>{t("family.models.title")}</CardTitle>
        <CardDescription>{t("family.models.body")}</CardDescription>
      </CardHeader>
      <CardContent>
        {loaded.status === "loading" && <Skeleton className="h-32" />}
        {loaded.status === "error" && (
          <div className="flex flex-col items-center gap-2">
            <p role="alert" className="text-sm text-muted-foreground">
              {t("family.retry")}
            </p>
            <Button variant="outline" size="sm" onClick={loaded.retry}>
              {t("chat.retry")}
            </Button>
          </div>
        )}
        {loaded.status === "ready" && (
          <ModelsForm client={client} stored={loaded.data!} />
        )}
      </CardContent>
    </Card>
  )
}

function ModelsForm({
  client,
  stored,
}: {
  client: OaiClient
  stored: ChosenModels
}) {
  const t = useT()
  const locale = useLocale()
  const id = useId()
  const [saved, setSaved] = useState(stored)
  const [models, setDraft] = useState(stored)
  const [busy, setBusy] = useState(false)
  const changed = STRENGTHS.some((s) => models[s] !== saved[s])

  /** A model by name and by its price beside the default one (per output token). */
  function option(model: ModelId, base: ModelId) {
    const ratio = MODEL_PRICES[model].output / MODEL_PRICES[base].output
    const times = new Intl.NumberFormat(locale, {
      maximumFractionDigits: 1,
    }).format(ratio < 1 ? 1 / ratio : ratio)
    if (times === "1") return t("family.models.same", { model })
    return t(ratio < 1 ? "family.models.cheaper" : "family.models.dearer", {
      model,
      times,
    })
  }

  function choose(strength: Strength, value: string) {
    const next = { ...models }
    if (value === DEFAULT) delete next[strength]
    else next[strength] = value
    setDraft(next)
  }

  async function save(event: React.FormEvent) {
    event.preventDefault()
    setBusy(true)
    try {
      await setModels(client, models)
      setSaved(models)
      toast.success(t("family.saved"))
    } catch {
      toast.error(t("family.save_failed"))
    } finally {
      setBusy(false)
    }
  }

  return (
    <form className="flex flex-col gap-3" onSubmit={save}>
      {STRENGTHS.map((strength) => {
        const base = STRENGTH_MODELS[strength]
        return (
          <div
            key={strength}
            className="flex flex-wrap items-center justify-between gap-2"
          >
            <span id={`${id}-${strength}`} className="text-sm font-medium">
              {t(`strength.${strength}`)}
            </span>
            <Select
              value={models[strength] ?? DEFAULT}
              onValueChange={(value) => choose(strength, value)}
            >
              <SelectTrigger aria-labelledby={`${id}-${strength}`}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={DEFAULT}>
                  {t("family.models.default", { model: base })}
                </SelectItem>
                {CHOOSABLE_MODELS.filter((model) => model !== base).map(
                  (model) => (
                    <SelectItem key={model} value={model}>
                      {option(model, base)}
                    </SelectItem>
                  )
                )}
              </SelectContent>
            </Select>
          </div>
        )
      })}
      <Button type="submit" disabled={busy || !changed}>
        {t("rename.save")}
      </Button>
    </form>
  )
}
