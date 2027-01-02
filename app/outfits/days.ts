// Days, as they're kept (convex/wears.ts): "2026-06-15", where you are.

/** A date's day, where you are: "2026-06-15". */
export function dayOf(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0")
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

/** "SATURDAY, JUNE 13", or "SAT, JUN 13", and the year when it isn't this one. */
export function dayTitle(day: string, length: "long" | "short" = "long"): string {
  const [year, month, date] = day.split("-").map(Number)
  const at = new Date(year, month - 1, date)
  return at
    .toLocaleDateString(undefined, {
      weekday: length,
      month: length,
      day: "numeric",
      ...(year === new Date().getFullYear() ? {} : { year: "numeric" }),
    })
    .toUpperCase()
}
