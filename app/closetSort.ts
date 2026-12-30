import { storedSetting } from "../contexts/storedSetting"
import { type Category, subcategoryOptions } from "./closetCatalog"

// The closet's SORT BY, and the grouping by type that goes with every sort
// (SETTINGS → GROUP BY TYPE).

// SORT BY options for the grid, in the order they appear in the dropdown.
export type SortMode = "RECENTLY_ADDED" | "NAME" | "COLOR" | "FAVORITES"

export const sortOptions: { key: SortMode; label: string }[] = [
  { key: "RECENTLY_ADDED", label: "RECENTLY ADDED" },
  { key: "NAME", label: "NAME" },
  { key: "COLOR", label: "COLOR" },
  { key: "FAVORITES", label: "FAVORITES" },
]

// SORT BY, kept in this browser: the closet comes back sorted the way it
// was left, from a piece's page or anywhere else, until it's sorted another
// way (or a piece is added, which goes back to RECENTLY ADDED). A value this
// list doesn't have, like the TYPE sort there used to be, is RECENTLY ADDED.
export const useSortMode = storedSetting<SortMode>("closetSort", "RECENTLY_ADDED", (stored) =>
  sortOptions.find((option) => option.key === stored)?.key ?? "RECENTLY_ADDED"
)

// Where a type's group comes in the closet, grouped by type (GROUP BY TYPE):
// the order the TYPE filter lists them in. A type the list doesn't have
// comes after those, and a piece with no type at all last.
export function typeRank(category: string, subcategory: string | undefined): number {
  if (!subcategory) return Infinity
  const at = subcategoryOptions[category as Category]?.indexOf(subcategory) ?? -1
  return at === -1 ? 1000 : at
}

// The closet's pieces as one tab of it shows them: its category's, of one type
// if it's filtered by one (`type`), with what's searched for in their names,
// sorted. RECENTLY ADDED is oldest-first (the item you added longest ago comes
// first, most recent comes last); COLOR goes by the photo, lightest first, and
// the colour names AI gave only order pieces whose photos aren't measured yet;
// FAVORITES puts the hearted pieces first. Ties go by when the piece was
// added, as in RECENTLY ADDED.
type InCloset = {
  category: string
  subcategory?: string
  name?: string
  code: string
  createdAt: number
  favorite?: boolean
  tone?: number
  colors?: ItemColor[]
  primaryColor?: ItemColor
  colorShade?: string
}
export function inTab<Piece extends InCloset>(pieces: Piece[], category: string, sort: SortMode, type: string | null = null, search = ""): Piece[] {
  const wanted = search.trim().toLowerCase()
  const added = (a: Piece, b: Piece) => a.createdAt - b.createdAt
  const by: Record<SortMode, (a: Piece, b: Piece) => number> = {
    RECENTLY_ADDED: added,
    NAME: (a, b) => (a.name ?? a.code).toLowerCase().localeCompare((b.name ?? b.code).toLowerCase()),
    COLOR: (a, b) => lighterFirst(a, b) || byRank(colorSortRank(a), colorSortRank(b)) || added(a, b),
    FAVORITES: (a, b) => Number(!!b.favorite) - Number(!!a.favorite) || added(a, b),
  }
  return pieces
    .filter(
      (piece) =>
        piece.category === category &&
        (type === null || piece.subcategory === type) &&
        (wanted === "" || (piece.name ?? "").toLowerCase().includes(wanted))
    )
    .sort(by[sort])
}

// And grouped by type: the types in the TYPE filter's order, each with its
// pieces in the order they were in.
export const byType = (category: string) => (a: { subcategory?: string }, b: { subcategory?: string }) =>
  byRank(typeRank(category, a.subcategory), typeRank(category, b.subcategory)) || (a.subcategory ?? "").localeCompare(b.subcategory ?? "")

// What a type's group is headed.
export function typeHeading(subcategory: string | undefined): string {
  return subcategory ?? "NO TYPE"
}

// a - b for sorting, where both may be Infinity (no colour, no type) and
// still count as equal.
export function byRank(a: number, b: number): number {
  return a === b ? 0 : a - b
}

// The outfit builder's order: by type, as the closet's grouped, and in each
// the ones worn most first; of ones worn as often, the newest.
type Worn = { category: string; subcategory?: string; timesWorn?: number; createdAt: number }
export function mostWornFirst(a: Worn, b: Worn): number {
  return (
    byRank(typeRank(a.category, a.subcategory), typeRank(b.category, b.subcategory)) ||
    (b.timesWorn ?? 0) - (a.timesWorn ?? 0) ||
    b.createdAt - a.createdAt
  )
}

// The COLOR sort: lightest first, by how light each piece's photo actually
// reads (`tone`, measured from its pixels in convex/tone.ts), so each type
// runs white to black. A piece not measured yet, a moment after it's added,
// comes after the measured ones.
export function lighterFirst(a: { tone?: number }, b: { tone?: number }): number {
  if (a.tone === undefined || b.tone === undefined) return Number(a.tone === undefined) - Number(b.tone === undefined)
  return b.tone - a.tone
}

export type ItemColor = { hex: string; name: string }

// Rainbow-ish family order for the COLOR sort mode: white, then warm-to-cool
// neutrals/hues, ending in gray/black — matching the order requested for
// the closet view as closely as possible using only the colors actually
// registered in the app's palette. Each hue's LIGHT/DARK TONE (PRIMARY)
// nudges an item earlier/later within its own family (see colorSortRank
// below). A few registered colors are themselves a fixed light/dark
// variant of another hue rather than a shade of it — TAN reads as a light
// brown, MAROON/NAVY/OLIVE as dark reds/blues/greens — so they get their
// own fixed slot instead of going through the shade offset. GOLD/SILVER
// (ACCESSORIES-only) weren't part of the requested order, so they're
// appended at the very end.
export const COLOR_FAMILY_RANK: Record<string, number> = {
  WHITE: 0,
  CREAM: 10,
  BEIGE: 20,
  TAN: 27,
  BROWN: 30,
  RED: 40,
  MAROON: 46,
  ORANGE: 50,
  YELLOW: 60,
  GREEN: 70,
  OLIVE: 76,
  BLUE: 80,
  NAVY: 86,
  PURPLE: 90,
  PINK: 100,
  GRAY: 110,
  BLACK: 120,
  GOLD: 130,
  SILVER: 140,
}

// Items with no resolvable color sort to the very end (Infinity) rather
// than the front, so un-analyzed items don't crowd out WHITE.
export function colorSortRank(item: {
  colors?: ItemColor[]
  primaryColor?: ItemColor
  colorShade?: string
}): number {
  const colors = item.colors && item.colors.length > 0 ? item.colors : item.primaryColor ? [item.primaryColor] : []
  if (colors.length === 0) return Infinity
  const base = COLOR_FAMILY_RANK[colors[0].name]
  if (base === undefined) return Infinity
  const shadeOffset = item.colorShade === "LIGHT" ? -3 : item.colorShade === "DARK" ? 3 : 0
  return base + shadeOffset
}
