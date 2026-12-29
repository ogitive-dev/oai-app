/**
 * The 1st of the next month in Belgrade as "YYYY-MM-DD", counted as the server
 * counts `renews_on` (api-contract §5.2). For the rare limit before any quota.
 */
export function nextRenewal(now: Date): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Europe/Belgrade",
    year: "numeric",
    month: "numeric",
  }).formatToParts(now)
  const read = (type: "year" | "month") =>
    Number(parts.find((part) => part.type === type)!.value)
  const month = read("month")
  const year = read("year") + (month === 12 ? 1 : 0)
  return `${year}-${String((month % 12) + 1).padStart(2, "0")}-01`
}
