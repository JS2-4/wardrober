import type { Category } from "./closetCatalog"

// A new closet's first outfit: the three pieces it takes, which of them are
// there, and which is next. The closet page says so in a line over its pieces
// (./FirstLookLine.tsx) until there's an outfit, and ADD ITEM starts on the next.

/** What an outfit can't do without (NEEDED in app/outfits/new/page.tsx), in the order to add them. */
const NEEDED: { category: Category; words: string }[] = [
  { category: "SHIRTS", words: "a shirt" },
  { category: "PANTS", words: "pants" },
  { category: "SHOES", words: "shoes" },
]

type Piece = { _id: string; category: string; example?: boolean; frontImageUrl?: string | null; createdAt: number }
/** A piece still being cut out and read: it has an itemId once it's saved. */
type OnItsWay = { category: string; itemId: string | null }

/**
 * What ADD ITEM starts on while a closet's new: the first thing its outfit
 * still needs. null once it has them all, or has two of anything: then it's
 * being filled some other way, and a suggestion would only be in it.
 */
export function suggestedCategory(items: readonly Piece[], onTheirWay: readonly OnItsWay[]): Category | null {
  const saved = new Set(items.map((item) => item._id))
  const kinds = [...items.filter((item) => !item.example), ...onTheirWay.filter(({ itemId }) => !itemId || !saved.has(itemId))].map(
    ({ category }) => category
  )
  if (new Set(kinds).size < kinds.length) return null
  return NEEDED.find(({ category }) => !kinds.includes(category))?.category ?? null
}

export type FirstLook =
  // One of each, to open the builder with.
  | { pieces: string[] }
  // What's still to add: the first of it, and all of it in words.
  | { next: Category; words: string }

/**
 * Where a closet's first outfit has got to. It goes by pieces of its own that
 * are ready to wear in one: saved, done being cut out and read, and with a
 * front photo to lay out. null while there's nothing to say: before the first
 * of them, while the last's on its way, or with example pieces standing in.
 */
export function firstLook(items: readonly Piece[], onTheirWay: readonly OnItsWay[]): FirstLook | null {
  const busy = new Set(onTheirWay.map(({ itemId }) => itemId))
  const ready = items.filter((item) => !item.example && !busy.has(item._id) && item.frontImageUrl)
  if (ready.length === 0) return null

  // The newest of each.
  const pieces = NEEDED.flatMap(({ category }) => {
    const [newest] = ready.filter((item) => item.category === category).sort((a, b) => b.createdAt - a.createdAt)
    return newest ? [newest._id] : []
  })
  if (pieces.length === NEEDED.length) return { pieces }

  const missing = NEEDED.filter(({ category }) => ![...items, ...onTheirWay].some((piece) => piece.category === category))
  if (missing.length === 0) return null
  // "a shirt, pants and shoes"
  const words = missing.map((need) => need.words).join(", ").replace(/, (?=[^,]*$)/, " and ")
  return { next: missing[0].category, words }
}
