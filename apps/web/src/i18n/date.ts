// The `{date}` of the texts about the quota (docs/copy.md). Intl has no Serbian
// genitive ("1. decembra"), so the months are written out.

import type { Locale } from "./index.ts"

const MONTHS: Record<Locale, string> = {
  "sr-Latn":
    "januara februara marta aprila maja juna jula avgusta septembra oktobra novembra decembra",
  "sr-Cyrl":
    "јануара фебруара марта априла маја јуна јула августа септембра октобра новембра децембра",
  tr: "Ocak Şubat Mart Nisan Mayıs Haziran Temmuz Ağustos Eylül Ekim Kasım Aralık",
  en: "January February March April May June July August September October November December",
}

/** "2026-12-01" → "1. decembra", "1. децембра", "1 Aralık" or "1 December". */
export function formatDay(locale: Locale, isoDate: string): string {
  const [, month, day] = isoDate.split("-").map(Number)
  const name = MONTHS[locale].split(" ")[month - 1]
  return locale === "tr" || locale === "en"
    ? `${day} ${name}`
    : `${day}. ${name}`
}

const MONTHS_PLAIN: Record<Locale, string> = {
  "sr-Latn":
    "januar februar mart april maj jun jul avgust septembar oktobar novembar decembar",
  "sr-Cyrl":
    "јануар фебруар март април мај јун јул август септембар октобар новембар децембар",
  tr: MONTHS.tr,
  en: MONTHS.en,
}

const BELGRADE = "Europe/Belgrade"

/** The calendar day of an instant in Belgrade, as [year, month, day]. */
function belgradeDay(instant: string | Date): [number, number, number] {
  const text = new Intl.DateTimeFormat("en-CA", {
    timeZone: BELGRADE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(instant))
  const [year, month, day] = text.split("-").map(Number)
  return [year, month, day]
}

/**
 * The days of a summary period, as the week reads it: it starts on a Sunday evening
 * and ends the next Sunday, so "7–13. decembar" for Mon 7 to Sun 13.
 */
export function formatPeriod(
  locale: Locale,
  start: string,
  end: string
): string {
  const [sy, sm, sd] = belgradeDay(start)
  const first = new Date(Date.UTC(sy, sm - 1, sd + 1))
  const [, em, ed] = belgradeDay(end)
  const [fm, fd] = [first.getUTCMonth() + 1, first.getUTCDate()]
  const month = (n: number) => MONTHS_PLAIN[locale].split(" ")[n - 1]
  const dot = locale === "tr" || locale === "en" ? "" : "."
  return fm === em
    ? `${fd}–${ed}${dot} ${month(em)}`
    : `${fd}${dot} ${month(fm)} – ${ed}${dot} ${month(em)}`
}

/** "Sreda, 18:42" in the language and the time of Belgrade. */
export function formatWeekdayTime(locale: Locale, instant: string): string {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat(locale, {
      timeZone: BELGRADE,
      weekday: "long",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    })
      .formatToParts(new Date(instant))
      .map((p) => [p.type, p.value])
  )
  const weekday = parts.weekday as string
  const name = weekday.charAt(0).toLocaleUpperCase(locale) + weekday.slice(1)
  return `${name}, ${parts.hour}:${parts.minute}`
}

/** "Sreda" in the language of the reader. */
export function formatWeekday(locale: Locale, instant: string): string {
  return formatWeekdayTime(locale, instant).split(",")[0]
}
