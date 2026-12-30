// UTILIZATION, on the analytics page: how much of the closet has been worn in
// the last 60 days, off the calendar (convex/utilization.ts). Worked out here,
// apart from the page, so it can be tested (tests/utilization.test.ts).
//
//   pieces that count, worn at least once in the period / pieces that count
//
// A piece counts a week after it's added, unless it's been marked OUT OF
// SEASON: nobody's guessed at. One that's been deleted isn't here at all.
//
// It has a grade once there's a period's worth to go by: 60 days since the
// first day anything was logged worn, in a closet that's been there as long.
// Till then it only says how far along it is, and with nothing logged at all,
// how to start.
//
// The demo's wears are made up, as so many days ago (convex/demoNumbers.ts),
// and go through the same sums. With one piece of your own, only your own
// count, from nothing.
//
// It's kept apart from the wardrobe rating (./wardrobeRating.ts): that's how
// well the closet goes together, and this is how much of it gets worn.

import { PERIOD } from "../../convex/period"

export { PERIOD }
/** Days from when a piece is added till it counts. */
export const GRACE = 7

export type Grade = "A" | "B" | "C" | "D"
// The least of each. An A isn't 100: some things are for a season, or an occasion.
const GRADES: [Grade, number][] = [
  ["A", 80],
  ["B", 60],
  ["C", 40],
  ["D", 0],
]
export const gradeOf = (percent: number): Grade => GRADES.find(([, least]) => percent >= least)![0]

export type WearPiece = {
  _id: string
  category: string
  createdAt?: number
  timesWorn?: number
  outOfSeason?: boolean
  example?: boolean
  demoWears?: number[]
}
/** What the server says was worn (convex/utilization.ts worn). */
export type Log = { first: string | null; pieces: { id: string; wears: number; last: string }[] }

// ——— Days, "YYYY-MM-DD" as the calendar has them ———

const DAY_MS = 24 * 60 * 60 * 1000
const utc = (day: string) => Date.parse(`${day}T00:00:00Z`)

/** The day a time falls on, here. */
export function dayAt(time: number): string {
  const date = new Date(time)
  const pad = (n: number) => String(n).padStart(2, "0")
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}
export const addDays = (day: string, by: number) => new Date(utc(day) + by * DAY_MS).toISOString().slice(0, 10)
export const daysBetween = (from: string, to: string) => Math.round((utc(to) - utc(from)) / DAY_MS)
/** "DEC 28" */
export const dayText = (day: string) => new Date(utc(day)).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" }).toUpperCase()

/** The first day of the period that ends today. */
export const periodStart = (today: string) => addDays(today, 1 - PERIOD)

// ——— What's been worn ———

export type Worn<T> = { piece: T; wears: number; last: string | null }

export type Use<T> = {
  state: "NO PIECES" | "NOT STARTED" | "NONE COUNT" | "BUILDING" | "GRADED"
  demo: boolean
  // Of the pieces that count: the ones worn in the period, most first, and the
  // ones that weren't, least worn ever and longest here first.
  worn: Worn<T>[]
  unworn: Worn<T>[]
  // The ones that don't: new, and from when they will; and out of season.
  fresh: (Worn<T> & { from: string })[]
  outOfSeason: Worn<T>[]
  /** Every one of them worn in the period, whether it counts or not, for MOST WORN. */
  lately: Worn<T>[]
  /** How many count. */
  of: number
  // Null till there's something to say.
  percent: number | null
  grade: Grade | null
  /** While it's BUILDING: the day it'll have a grade. */
  gradedFrom: string | null
}

const added = (piece: WearPiece) => (piece.createdAt === undefined ? null : dayAt(piece.createdAt))
const longestFirst = (a: Worn<WearPiece>, b: Worn<WearPiece>) => (a.piece.createdAt ?? 0) - (b.piece.createdAt ?? 0)
const mostFirst = (a: Worn<WearPiece>, b: Worn<WearPiece>) => b.wears - a.wears || longestFirst(a, b)

export function utilizationOf<T extends WearPiece>(all: T[], log: Log, today: string): Use<T> {
  const demo = all.length > 0 && all.every((piece) => piece.example === true)
  const pieces = demo ? all : all.filter((piece) => piece.example !== true)

  const logged = new Map(log.pieces.map((one) => [one.id, one]))
  const wearsOf = (piece: T): Worn<T> => {
    const real = logged.get(piece._id)
    const made = demo ? (piece.demoWears ?? []).filter((ago) => ago < PERIOD) : []
    const lasts = [...(real ? [real.last] : []), ...(made.length > 0 ? [addDays(today, -Math.min(...made))] : [])].sort()
    return { piece, wears: (real?.wears ?? 0) + made.length, last: lasts.at(-1) ?? null }
  }

  // How long there's been a record to go by. For your own, no longer than the
  // closet's been there, however far back a day's been filled in.
  const starts = demo
    ? all.flatMap((piece) => piece.demoWears ?? []).reduce<string[]>((days, ago) => [...days, addDays(today, -ago)], log.pieces.map(({ last }) => last))
    : log.first === null
      ? []
      : [log.first]
  const first = starts.length > 0 ? starts.reduce((a, b) => (b < a ? b : a)) : null
  const oldest = demo ? null : pieces.map(added).reduce<string | null>((a, b) => (a === null || (b !== null && b < a) ? b : a), null)
  const started = first !== null && oldest !== null && oldest > first ? oldest : first

  const use: Pick<Use<T>, "worn" | "unworn" | "fresh" | "outOfSeason" | "lately"> = { worn: [], unworn: [], fresh: [], outOfSeason: [], lately: [] }
  for (const piece of pieces) {
    const one = wearsOf(piece)
    if (one.wears > 0) use.lately.push(one)
    const from = demo ? null : added(piece)
    if (piece.outOfSeason) use.outOfSeason.push(one)
    else if (from !== null && daysBetween(from, today) < GRACE) use.fresh.push({ ...one, from: addDays(from, GRACE) })
    else (one.wears > 0 ? use.worn : use.unworn).push(one)
  }
  use.worn.sort(mostFirst)
  use.lately.sort(mostFirst)
  use.unworn.sort((a, b) => (a.piece.timesWorn ?? 0) - (b.piece.timesWorn ?? 0) || longestFirst(a, b))
  use.fresh.sort((a, b) => (a.from < b.from ? -1 : a.from > b.from ? 1 : 0))

  const of = use.worn.length + use.unworn.length
  const state =
    pieces.length === 0 ? "NO PIECES" : started === null ? "NOT STARTED" : of === 0 ? "NONE COUNT" : daysBetween(started, today) < PERIOD ? "BUILDING" : "GRADED"
  const percent = state === "BUILDING" || state === "GRADED" ? percentOf(use.worn.length, of) : null
  return {
    ...use,
    state,
    demo,
    of,
    percent,
    grade: state === "GRADED" && percent !== null ? gradeOf(percent) : null,
    gradedFrom: state === "BUILDING" && started !== null ? addDays(started, PERIOD) : null,
  }
}

/** To the nearest whole one, which is what's graded, so that the two always agree. */
const percentOf = (worn: number, of: number): number | null => (of === 0 ? null : Math.round((worn / of) * 100))

/** The same for each category, in the closet's order. */
export function byCategory(use: Use<WearPiece>, categories: readonly string[]): { category: string; worn: number; of: number; percent: number | null }[] {
  return categories.map((category) => {
    const count = (some: Worn<WearPiece>[]) => some.filter(({ piece }) => piece.category === category).length
    const [worn, of] = [count(use.worn), count(use.worn) + count(use.unworn)]
    return { category, worn, of, percent: percentOf(worn, of) }
  })
}

const isIn = (category: string) => ({ piece }: Worn<WearPiece>) => category === "ALL" || piece.category === category

/**
 * UNDERUTILIZED: the ones that count and weren't worn in the period, and after
 * those, if there's room, any that only were once.
 */
export function underutilized<T extends WearPiece>(use: Use<T>, category: string, most: number): Worn<T>[] {
  return [...use.unworn, ...use.worn.filter(({ wears }) => wears === 1)].filter(isIn(category)).slice(0, most)
}

/** MOST WORN, in the period or ever: of the categories that are `in` it, or one of them. */
export function mostWorn<T extends WearPiece>(all: T[], use: Use<T>, { category, ever, included, most }: { category: string; ever: boolean; included: readonly string[]; most: number }): Worn<T>[] {
  const worn = ever
    ? all
        .filter((piece) => (piece.timesWorn ?? 0) > 0 && (use.demo || piece.example !== true))
        .map((piece) => ({ piece, wears: piece.timesWorn ?? 0, last: null }))
        .sort(mostFirst)
    : use.lately
  return worn.filter((one) => isIn(category)(one) && included.includes(one.piece.category)).slice(0, most)
}
