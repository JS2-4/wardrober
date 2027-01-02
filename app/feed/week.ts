import { dayOf } from "../outfits/days"

// The feed's week of your outfits (./YourWeek.tsx): SUNDAY to SATURDAY, as the
// calendar's rows are.

/** A week, by its first day, or the one that's `by` after it. */
export function weekOf(day: string, by = 0) {
  const [year, month, date] = day.split("-").map(Number)
  const first = date - new Date(year, month - 1, date).getDay() + by * 7
  const days = Array.from({ length: 7 }, (_, i) => dayOf(new Date(year, month - 1, first + i)))
  return { name: days[0], days, from: days[0], to: days[6], isThisWeek: days.includes(dayOf(new Date())) }
}
export type Week = ReturnType<typeof weekOf>

/** "DEC 27 – JAN 2", or "JAN 3 – 9", and the year once it could be taken for another's. */
export function weekTitle({ from, to }: Pick<Week, "from" | "to">, now = new Date()): string {
  const [first, last] = [from, to].map((day) => {
    const [year, month, date] = day.split("-").map(Number)
    return { year, month, date, at: new Date(year, month - 1, date) }
  })
  const named = (at: Date) => at.toLocaleDateString(undefined, { month: "short" })
  const long = last.year !== now.getFullYear() && now.getTime() - last.at.getTime() > 300 * 24 * 60 * 60 * 1000
  const end = first.month === last.month ? `${last.date}` : `${named(last.at)} ${last.date}`
  return `${named(first.at)} ${first.date} – ${end}${long ? ` ’${String(last.year).slice(2)}` : ""}`.toUpperCase()
}

// The most of an outfit there's room for on a tile as small as these.
const MOST = 4

/**
 * What of an outfit its tile shows: its clothes and shoes, up to four, and not
 * its accessories. With more than that on, a long sleeve that's under a shirt
 * goes first, and then the shirt, under two layers.
 */
export function mainPieces<T extends { slot?: string | null; frontImageUrl: string | null }>(pieces: T[]): T[] {
  const seen = pieces.filter((piece) => piece.frontImageUrl)
  let main = seen.filter((piece) => piece.slot !== "ACCESSORY")
  for (const under of ["LONG SLEEVE", "SHIRT"]) if (main.length > MOST) main = main.filter((piece) => piece.slot !== under)
  return main.length > 0 ? main : seen.slice(0, MOST)
}
