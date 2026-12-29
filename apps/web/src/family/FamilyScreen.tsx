// The admin's overview of the family (P01): this month's spending of everyone,
// the review of the kids' messages apart, and the settings of each kid. Built
// like "Credit usage" and the parent's overview.

import { AGE_GROUPS, type AgeGroup, type Offer } from "@oai/shared"
import { useId, useState } from "react"
import { toast } from "sonner"
import { answeredInDollars } from "../../../../config/models.ts"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { formatDay } from "../i18n/date.ts"
import { useLocale, useT } from "../i18n/index.ts"
import type { FamilyMember, KidSettings, OaiClient } from "../lib/supabase.ts"
import { QuotaBar } from "../quota/QuotaBars.tsx"
import { nextRenewal } from "../quota/renewal.ts"
import { Loading } from "../review/ReviewScreen.tsx"
import { useLoad } from "../review/useLoad.ts"
import { listFamily, powerPercent, updateKid } from "./api.ts"
import { KidText } from "./KidText.tsx"
import { ModelsCard } from "./ModelsCard.tsx"
import { unbroken } from "./unbroken.ts"

const KID_STRENGTHS = ["fast", "normal", "smart"] as const
type KidStrength = (typeof KID_STRENGTHS)[number]
/** What a kid without a saved pack gets. */
const DEFAULT_PACK: AgeGroup = "9-12"

export function FamilyScreen({
  client,
  offer,
}: {
  client: OaiClient
  offer?: Offer
}) {
  const t = useT()
  const locale = useLocale()
  const family = useLoad(() => listFamily(client), "family")

  if (family.status === "loading") return <Loading />
  if (family.status === "error") {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-2">
        <p role="alert" className="text-sm text-muted-foreground">
          {t("family.retry")}
        </p>
        <Button variant="outline" size="sm" onClick={family.retry}>
          {t("chat.retry")}
        </Button>
      </div>
    )
  }
  const members = family.data
  const reviewCredits = members.reduce((sum, m) => sum + m.review_credits, 0)
  // The review is charged to the admin's plan (V3-02).
  const adminPlan = members.find((m) => m.role === "admin")!.monthly_plan
  // What the month is counted in (#71).
  const quota = offer?.quota ?? "credits"
  const reviewPercent = Math.floor((reviewCredits * 100) / adminPlan)

  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <div className="mx-auto flex w-full max-w-190 flex-col gap-4 px-4 py-3">
        {quota !== "off" && (
          <p className="px-1 text-sm text-muted-foreground">
            {t("quota.month")} ·{" "}
            {t("quota.renews", {
              date: formatDay(locale, nextRenewal(new Date())),
            })}
          </p>
        )}
        {members.map((member) => (
          <MemberCard
            key={member.id}
            client={client}
            member={member}
            offer={offer}
          />
        ))}
        {offer?.models !== false && <ModelsCard client={client} />}
        {/* Counted in 1min credits only. */}
        {quota === "credits" && (
          <Card>
            <CardHeader>
              <CardTitle>{t("family.review.title")}</CardTitle>
              <CardDescription>{t("family.review.body")}</CardDescription>
            </CardHeader>
            <CardContent>
              <QuotaBar
                label={t("quota.month")}
                percent={reviewPercent}
                status={
                  // Cheap, but not nothing.
                  reviewCredits > 0 && reviewPercent === 0
                    ? t("family.used.little")
                    : t("family.used", { percent: String(reviewPercent) })
                }
              />
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  )
}

function MemberCard({
  client,
  member,
  offer,
}: {
  client: OaiClient
  member: FamilyMember
  offer?: Offer
}) {
  const t = useT()
  // Follows a saved change without reading the whole list again.
  const [saved, setSaved] = useState(member)
  const quota = offer?.quota ?? "credits"
  const power = powerPercent(saved)
  // In "usd" every call is priced in dollars, so this share is the whole month.
  const credits = Math.floor((saved.credits * 100) / saved.monthly_plan)
  const models = saved.tokens.map((row) => row.model)
  const percent =
    quota === "usd"
      ? power
      : answeredInDollars(saved.role, models)
        ? Math.max(credits, power)
        : credits
  const used = (value: number) => t("family.used", { percent: String(value) })

  return (
    <Card role="group" aria-label={saved.display_name}>
      <CardHeader className="flex items-center justify-between gap-2">
        <CardTitle className="truncate">{saved.display_name}</CardTitle>
        <Badge variant="outline">{t(`family.role.${saved.role}`)}</Badge>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {quota !== "off" && (
          <QuotaBar
            label={t("family.plan.used")}
            percent={percent}
            status={used(percent)}
          />
        )}
        {/* "Power" is never a kid's (D-015). */}
        {quota === "credits" && saved.role !== "kid" && (
          <QuotaBar
            label={t("strength.power")}
            percent={power}
            status={used(power)}
          />
        )}
        {saved.role === "kid" && (
          <KidForm
            client={client}
            offer={offer}
            kid={saved}
            onSaved={(changes) => setSaved((now) => ({ ...now, ...changes }))}
          />
        )}
      </CardContent>
    </Card>
  )
}

function KidForm({
  client,
  offer,
  kid,
  onSaved,
}: {
  client: OaiClient
  offer?: Offer
  kid: FamilyMember
  onSaved: (changes: Partial<FamilyMember>) => void
}) {
  const t = useT()
  const id = useId()
  const [review, setReview] = useState(kid.review_enabled)
  const [plan, setPlan] = useState(String(kid.monthly_plan))
  const [strength, setStrength] = useState<KidStrength>(
    kid.fixed_strength ?? "normal"
  )
  const [pack, setPack] = useState<AgeGroup>(kid.age_group ?? DEFAULT_PACK)
  const [busy, setBusy] = useState(false)
  const strengths = KID_STRENGTHS.filter(
    (value) => offer?.strengths.includes(value) ?? true
  )
  // A credit plan limits nothing where the month is not counted in credits.
  const hasPlan = (offer?.quota ?? "credits") === "credits"
  // A database without the column sends none, and takes none back.
  const hasPacks = kid.age_group !== undefined
  const edited =
    !!kid.age_group && !!kid.edited_age_groups?.includes(kid.age_group)

  const credits = Number(plan)
  const valid = Number.isSafeInteger(credits) && credits > 0
  const changed =
    review !== kid.review_enabled ||
    credits !== kid.monthly_plan ||
    strength !== (kid.fixed_strength ?? "normal") ||
    // A kid without a pack: saving writes the one on the screen.
    (hasPacks && pack !== kid.age_group)

  async function save(event: React.FormEvent) {
    event.preventDefault()
    const settings: KidSettings = {
      review_enabled: review,
      monthly_plan: credits,
      // null is the default of the server: "normal".
      fixed_strength: strength === "normal" ? null : strength,
      ...(hasPacks && { age_group: pack }),
    }
    setBusy(true)
    try {
      await updateKid(client, kid.id, settings)
      onSaved(settings)
      toast.success(t("family.saved"))
    } catch {
      toast.error(t("family.save_failed"))
    } finally {
      setBusy(false)
    }
  }

  return (
    <form
      className="flex flex-col gap-3 border-t pt-4"
      noValidate
      onSubmit={save}
    >
      {hasPacks && (
        <div className="flex flex-col gap-1.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span id={`${id}-pack`} className="text-sm font-medium">
              {t("family.pack")}
            </span>
            <Select
              value={pack}
              onValueChange={(value) => setPack(value as AgeGroup)}
            >
              <SelectTrigger
                aria-labelledby={`${id}-pack`}
                aria-describedby={`${id}-pack-hint`}
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {AGE_GROUPS.map((value) => (
                  <SelectItem key={value} value={value}>
                    {t(`family.pack.${value}`)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <p id={`${id}-pack-hint`} className="text-sm text-muted-foreground">
            {t(`family.pack.${pack}.hint`)}
          </p>
          {edited && pack !== kid.age_group && (
            <Alert>
              <AlertDescription>
                {t("family.text.pack_change", {
                  old: unbroken(t(`family.pack.${kid.age_group!}`)),
                  new: unbroken(t(`family.pack.${pack}`)),
                })}
              </AlertDescription>
            </Alert>
          )}
          {/* A database without the texts (before #88) sends no list. */}
          {kid.edited_age_groups && (
            <KidText
              client={client}
              kid={kid}
              group={kid.age_group ?? null}
              edited={edited}
              disabled={
                pack !== kid.age_group ? t("family.text.save_pack") : null
              }
              onEdited={(changed) => {
                const others = kid.edited_age_groups!.filter(
                  (group) => group !== kid.age_group
                )
                onSaved({
                  edited_age_groups: changed
                    ? [...others, kid.age_group!]
                    : others,
                })
              }}
            />
          )}
        </div>
      )}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span id={`${id}-review`} className="text-sm font-medium">
          {t("family.check")}
        </span>
        <ToggleGroup
          type="single"
          variant="outline"
          spacing={0}
          aria-labelledby={`${id}-review`}
          value={review ? "on" : "off"}
          // A second tap on the chosen one sends "".
          onValueChange={(value) => value && setReview(value === "on")}
        >
          <ToggleGroupItem value="on">{t("family.on")}</ToggleGroupItem>
          <ToggleGroupItem value="off">{t("family.off")}</ToggleGroupItem>
        </ToggleGroup>
      </div>
      {hasPlan && (
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={`${id}-plan`}>{t("family.plan")}</Label>
          <Input
            id={`${id}-plan`}
            type="number"
            inputMode="numeric"
            min={1}
            step={1}
            value={plan}
            aria-invalid={!valid}
            onChange={(event) => setPlan(event.target.value)}
          />
        </div>
      )}
      {strengths.length > 1 && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span id={`${id}-strength`} className="text-sm font-medium">
            {t("strength.label")}
          </span>
          <Select
            value={strengths.includes(strength) ? strength : strengths[0]}
            onValueChange={(value) => setStrength(value as KidStrength)}
          >
            <SelectTrigger aria-labelledby={`${id}-strength`}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {strengths.map((value) => (
                <SelectItem key={value} value={value}>
                  {t(`strength.${value}`)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      )}
      <Button type="submit" disabled={busy || !valid || !changed}>
        {t("rename.save")}
      </Button>
    </form>
  )
}
