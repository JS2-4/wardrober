// Made-up wears and prices for the demo's example pieces (convex/sample.ts).
// The sample closet is published from a real closet, and what its owner paid,
// how often they wear things, their sizes and the shape their clothes are in
// stay theirs: none of it is copied. So the analytics page still has
// something to show in the demo, each example piece gets invented numbers in
// their place, in a believable range for what it is. The page says they're
// made up.

import { PERIOD } from "./period"

// What a piece of each type might cost, in dollars: [least, most].
const TYPE_PRICES: Record<string, [number, number]> = {
  "SHIRTS:T-SHIRTS": [20, 60],
  "SHIRTS:LONG SLEEVE": [30, 80],
  "SHIRTS:BUTTON UP": [40, 120],
  "PANTS:SHORTS": [30, 75],
  "SHOES:SNEAKERS": [80, 220],
  "SHOES:BOOTS": [120, 320],
  "SHOES:SANDALS": [30, 90],
  "SHOES:SLIDES": [25, 70],
  "OUTERWEAR:HOODIES": [50, 150],
  "OUTERWEAR:JACKETS": [90, 300],
  "OUTERWEAR:VESTS": [50, 140],
  "OUTERWEAR:COATS": [150, 420],
  "ACCESSORIES:BELTS": [30, 90],
  "ACCESSORIES:SUNGLASSES": [60, 200],
  "ACCESSORIES:HATS": [20, 50],
  "ACCESSORIES:SCARVES": [25, 90],
  "ACCESSORIES:JEWELRY": [40, 160],
  "ACCESSORIES:BAGS": [60, 220],
  "ACCESSORIES:FRAGRANCES": [80, 220],
}
const CATEGORY_PRICES: Record<string, [number, number]> = {
  SHIRTS: [25, 90],
  PANTS: [45, 140],
  SHOES: [60, 220],
  OUTERWEAR: [70, 280],
  ACCESSORIES: [25, 120],
}

// About this share of example pieces starts without a price, so ADD PRICES has
// something to show too.
const UNPRICED = 0.15

/** An invented price, or none, for one example piece. */
export function demoPrice(piece: { category: string; subcategory?: string }, random: () => number = Math.random): string | undefined {
  if (random() < UNPRICED) return undefined
  const [least, most] = TYPE_PRICES[`${piece.category}:${piece.subcategory}`] ?? CATEGORY_PRICES[piece.category] ?? [25, 100]
  // To the nearest $5, as a price tag would be.
  return `$${Math.round((least + random() * (most - least)) / 5) * 5}`
}

// This share of a demo's pieces has been worn in the last PERIOD days: an A
// (80% or more), with some left for UNDERUTILIZED.
const WORN = 0.83
const LEAST_WORN = 0.8
// The most of those days one was worn on, and how many also were the day
// before them all: there have been wears for longer than the period, so the
// demo's graded, as anyone's is by then.
const MOST_WEARS = 24
const FROM_THE_START = 3

/**
 * Invented wears for a demo's pieces, in the same order: how many days ago
 * each was, the latest first, no two the same, and none for the pieces that
 * weren't worn. Every number the demo shows about wear comes from these, by
 * the same sums as anyone's (app/analytics/utilization.ts).
 */
export function demoWears(pieces: { category: string }[], random: () => number = Math.random): number[][] {
  const worn = Math.min(pieces.length, Math.max(Math.round(WORN * pieces.length), Math.ceil(LEAST_WORN * pieces.length)))
  const pick = <T>(from: T[]): T => from.splice(Math.min(from.length - 1, Math.floor(random() * from.length)), 1)[0]

  // The ones that weren't, spread over the categories by how much is in each.
  const left = new Map<string, number[]>()
  pieces.forEach(({ category }, at) => left.set(category, [...(left.get(category) ?? []), at]))
  const shelves = [...left.values()].map((all) => ({ all, of: all.length, taken: 0 }))
  const unworn = new Set<number>()
  while (unworn.size < pieces.length - worn) {
    const next = shelves.filter(({ all }) => all.length > 0).reduce((a, b) => (b.of / (b.taken + 1) > a.of / (a.taken + 1) ? b : a))
    next.taken++
    unworn.add(pick(next.all))
  }

  const wears = pieces.map((_, at) => {
    if (unworn.has(at)) return []
    // Most of them a few times, and a favourite or two many.
    const times = 1 + Math.min(MOST_WEARS - 1, Math.floor(random() ** 1.7 * MOST_WEARS))
    const days = Array.from({ length: PERIOD }, (_, day) => day)
    return Array.from({ length: times }, () => pick(days)).sort((a, b) => a - b)
  })
  const favourites = wears.filter((days) => days.length > 0).sort((a, b) => b.length - a.length)
  for (const days of favourites.slice(0, FROM_THE_START)) days.push(PERIOD)
  return wears
}
