// SHUFFLE and GUIDED SHUFFLE in BUILD OUTFIT (./page.tsx): putting an outfit
// together on this device, with no AI of its own. Kept apart from the page so
// the rules can be tested on their own (tests/shuffle.test.ts).
//
// Both leave your own picks alone. They fill the rows you haven't picked
// anything in, and the rows a shuffle filled before (pressing again picks
// those afresh), around the pieces you have picked.
//
// Neither throws pieces together at random. The first piece (the shirt,
// unless you picked one) is where the chance comes in; every piece after it
// is one that goes with what's there already:
//
//  · its colour pairs with theirs: each piece's analysis lists the colours
//    that go with it, best first (complementaryColors), and a colour either
//    piece lists counts most; without those, neutrals go with anything and
//    two loud colours of different families don't;
//  · its style is theirs: each piece's analysis tags it with a style or
//    three (Streetwear, Workwear, Techwear… the outfits' own list), and
//    pieces that share a tag, or a related one, go together best. A
//    fragrance's style is its scent's (the outfits it suits), never its
//    bottle's, and its bottle's colour counts for nothing;
//  · it makes sense with them: no boots with shorts, no sandals under a
//    coat, and no belt with pants that have no belt loops (a drawstring or
//    elastic waist).
//
// It then picks at random among the few that go best, so an outfit is good
// but not the same one every time. A shirt, pants and footwear go in every
// time (an outfit can't be saved without them); a hoodie, jacket, hat and an
// accessory each go in some of the time, and only when one goes well.
//
// GUIDED SHUFFLE adds what you chose. A style tag, and tags of your own, are
// looked for in every piece. A colour palette and a silhouette choose the
// shirt only; the rest go with the shirt, as above.

import { OUTFIT_TAGS, scentTags } from "../../../convex/outfitTags"

export type ShuffleRowKey = "hoodie" | "jacket" | "shirt" | "pants" | "shoes" | "hat" | "accessories"

export type ShuffleItem = {
  _id: string
  category: string
  subcategory?: string
  name?: string
  code: string
  silhouette?: string
  material?: string
  description?: string
  brand?: string
  colors?: { hex: string; name: string }[]
  primaryColor?: { hex: string; name: string }
  // The colours that go with it, best first (convex/analyze.ts).
  complementaryColors?: { name: string; tier?: string }[]
  // Its styles, lowercase, from OUTFIT_TAGS (convex/pieceTags.ts).
  tags?: string[]
  // A fragrance's: the outfits its scent suits (convex/analyze.ts).
  whenToApply?: { outfit?: string[] }
  // Pants': whether they have belt loops (convex/analyze.ts). Never shown.
  beltLoops?: boolean
}

export type Silhouette = "RELAXED" | "OVERSIZED" | "STRUCTURED" | "BALANCED"
export type Palette = "MONOCHROME" | "NEUTRAL" | "EARTH" | "TONAL"

export type ShufflePreferences = {
  // One of the style tags, lowercase.
  style: string | null
  // For the shirt.
  silhouette: Silhouette | null
  palette: Palette | null
  // Words of your own ("technical", "layered"), matched against each piece's
  // tags first, then its name, material and description.
  tags: string[]
}

export const NO_PREFERENCES: ShufflePreferences = { style: null, silhouette: null, palette: null, tags: [] }

// The choices in the panel, in its order, with what each is called there.
export const STYLES: { key: string; label: string }[] = OUTFIT_TAGS.map((tag) => ({
  key: tag.toLowerCase(),
  label: tag.toUpperCase(),
}))
export const SILHOUETTES: { key: Silhouette; label: string }[] = [
  { key: "RELAXED", label: "RELAXED" },
  { key: "OVERSIZED", label: "OVERSIZED" },
  { key: "STRUCTURED", label: "STRUCTURED" },
  { key: "BALANCED", label: "BALANCED" },
]
export const PALETTES: { key: Palette; label: string }[] = [
  { key: "MONOCHROME", label: "MONOCHROME" },
  { key: "NEUTRAL", label: "NEUTRAL" },
  { key: "EARTH", label: "EARTH TONES" },
  { key: "TONAL", label: "TONAL" },
]

// A tag of your own: trimmed, lower case, at most this long, and at most
// this many of them.
export const LONGEST_TAG = 24
export const MOST_TAGS = 5

// The aesthetics an earlier version offered, as the style tags they became.
const OLD_AESTHETICS: Record<string, string> = {
  STREETWEAR: "streetwear",
  MINIMALIST: "minimalist",
  WORKWEAR: "workwear",
  UTILITARIAN: "utility",
}

// The preferences as kept in this browser (a JSON string), read back
// guardedly: anything an older version left, or that isn't one of the
// choices, is no choice.
export function parsePreferences(stored: string | null): ShufflePreferences {
  if (!stored) return NO_PREFERENCES
  try {
    const raw = JSON.parse(stored) as Partial<Record<keyof ShufflePreferences | "aesthetic", unknown>>
    const one = <T extends string>(value: unknown, options: { key: T }[]): T | null =>
      options.find((option) => option.key === value)?.key ?? null
    return {
      style: one(raw.style, STYLES) ?? (typeof raw.aesthetic === "string" ? (OLD_AESTHETICS[raw.aesthetic] ?? null) : null),
      silhouette: one(raw.silhouette, SILHOUETTES),
      palette: one(raw.palette, PALETTES),
      tags: Array.isArray(raw.tags)
        ? [...new Set(raw.tags.filter((tag): tag is string => typeof tag === "string").map(cleanTag).filter(Boolean))].slice(0, MOST_TAGS)
        : [],
    }
  } catch {
    return NO_PREFERENCES
  }
}

export function cleanTag(tag: string): string {
  return tag.trim().toLowerCase().replace(/\s+/g, " ").slice(0, LONGEST_TAG)
}

export function hasPreferences(preferences: ShufflePreferences): boolean {
  return (
    preferences.style !== null ||
    preferences.silhouette !== null ||
    preferences.palette !== null ||
    preferences.tags.length > 0
  )
}

// ——— What a piece is ———

const isFragrance = (item: ShuffleItem) => item.category === "ACCESSORIES" && item.subcategory === "FRAGRANCES"

/** A piece's style tags. A fragrance's are its scent's, never its bottle's:
 *  read from the outfits its scent suits, when its analysis says. */
export function tagsOf(item: ShuffleItem): string[] {
  if (isFragrance(item)) {
    const fromScent = scentTags(item.whenToApply?.outfit)
    if (fromScent.length > 0) return fromScent
  }
  return item.tags ?? []
}
const isShorts = (item: ShuffleItem) => item.category === "PANTS" && item.subcategory === "SHORTS"
const isBoots = (item: ShuffleItem) => item.category === "SHOES" && item.subcategory === "BOOTS"
const isOpenShoe = (item: ShuffleItem) =>
  item.category === "SHOES" && (item.subcategory === "SANDALS" || item.subcategory === "SLIDES")
const isCoat = (item: ShuffleItem) => item.category === "OUTERWEAR" && item.subcategory === "COATS"
const isBelt = (item: ShuffleItem) => item.category === "ACCESSORIES" && item.subcategory === "BELTS"

/** Whether pants can take a belt: their analysis says, or for pants analysed
 *  before it asked, their words do (a drawstring or elastic waist, joggers
 *  and sweatpants can't; jeans, chinos, trousers and the like can). null
 *  when nothing says. */
export function takesBelt(pants: ShuffleItem): boolean | null {
  if (typeof pants.beltLoops === "boolean") return pants.beltLoops
  const words = wordsOf(pants)
  if (/drawstring|draw-string|elastic|jogger|sweatpant|sweat pant|track ?pant|pull-on|lounge|no belt loops/.test(words)) return false
  if (/belt loop|jean|denim|chino|trouser|carpenter|cargo|work pant|slacks|khaki/.test(words)) return true
  return null
}

// A piece's words: its name, type, silhouette, material, description and
// brand, lower case.
function wordsOf(item: ShuffleItem): string {
  return [item.name, item.subcategory, item.silhouette, item.material, item.description, item.brand]
    .filter(Boolean)
    .join(" ")
    .toLowerCase()
}

// How many of these words a piece's words have, each counted once, weighted.
function count(words: string, cues: [string, number][]): number {
  let total = 0
  for (const [cue, weight] of cues) {
    if (new RegExp(`(^|[^a-z])${cue.replace(/[-/\\^$*+?.()|[\]{}]/g, "\\$&")}`).test(words)) total += weight
  }
  return total
}

function colorsOf(item: ShuffleItem): string[] {
  const colors = item.colors && item.colors.length > 0 ? item.colors : item.primaryColor ? [item.primaryColor] : []
  return colors.map((color) => color.name.toUpperCase())
}
const mainColor = (item: ShuffleItem): string | null => colorsOf(item)[0] ?? null

// ——— Colour ———

// How neutral each colour is: a neutral goes with nearly anything.
const NEUTRAL: Record<string, number> = {
  BLACK: 1, WHITE: 1, GRAY: 1, CREAM: 1, BEIGE: 1, TAN: 1, SILVER: 1,
  NAVY: 0.85, BROWN: 0.8, OLIVE: 0.7, GOLD: 0.7,
}
const isLoud = (color: string) => (NEUTRAL[color] ?? 0) < 0.7

// The families pairings are given in (as convex/analyze.ts's COLOR_FAMILY):
// a pairing that names beige means tan too.
const PAIR_FAMILY: Record<string, string> = { BEIGE: "BEIGE_TAN", TAN: "BEIGE_TAN", GREEN: "GREEN", OLIVE: "GREEN", RED: "RED", MAROON: "RED" }
const pairFamily = (color: string) => PAIR_FAMILY[color] ?? color

const TIER: Record<string, number> = { EXCELLENT: 1, STRONG: 0.85, GOOD: 0.7 }

// How well `by` says a colour goes with it: its tier, 0 for a colour it
// doesn't list, null when it lists none (not analysed).
function suggests(by: ShuffleItem, color: string): number | null {
  const list = by.complementaryColors
  if (!list || list.length === 0) return null
  const family = pairFamily(color)
  const hit = list.find((entry) => pairFamily(entry.name.toUpperCase()) === family)
  return hit ? (TIER[hit.tier ?? ""] ?? 0.7) : 0
}

// Colour families for TONAL: shades of one colour. White goes with the
// greys or the beiges.
const FAMILY: Record<string, string> = {
  WHITE: "light", CREAM: "beige", BEIGE: "beige", TAN: "beige", BROWN: "beige",
  GRAY: "grey", SILVER: "grey", BLACK: "grey",
  BLUE: "blue", NAVY: "blue", GREEN: "green", OLIVE: "green",
  RED: "red", MAROON: "red", PINK: "red", ORANGE: "orange", YELLOW: "orange", GOLD: "orange", PURPLE: "purple",
}
function sameFamily(a: string, b: string): number {
  const fa = FAMILY[a] ?? a
  const fb = FAMILY[b] ?? b
  if (fa === fb) return 1
  if (fa === "light") return fb === "grey" || fb === "beige" ? 0.8 : 0.2
  if (fb === "light") return fa === "grey" || fa === "beige" ? 0.8 : 0.2
  return 0
}

// How well two pieces' colours go together, 0..1.
function harmony(a: ShuffleItem, b: ShuffleItem): number {
  const ca = mainColor(a)
  const cb = mainColor(b)
  if (!ca || !cb) return 0.55
  const na = NEUTRAL[ca] ?? 0
  const nb = NEUTRAL[cb] ?? 0
  // Without the pieces' own say: neutrals go with anything (all one
  // neutral head to toe, but for black or white, is a little flat), a
  // colour's own shades go together, and two loud colours of different
  // families clash.
  let rule: number
  if (na >= 0.8 && nb >= 0.8) rule = ca === cb && ca !== "BLACK" && ca !== "WHITE" ? 0.65 : 0.8
  else if (na >= 0.7 || nb >= 0.7) rule = 0.75
  else if (sameFamily(ca, cb) === 1) rule = 0.6
  else rule = 0.2
  const said = [suggests(a, cb), suggests(b, ca)].filter((score): score is number => score !== null)
  if (said.length === 0) return rule
  const best = Math.max(...said)
  return best > 0 ? Math.max(best, rule) : rule * 0.85
}

// How much each piece already in the outfit counts in judging the next one.
function weightOf(item: ShuffleItem): number {
  if (item.category === "SHIRTS" || item.category === "PANTS") return 1
  if (item.category === "OUTERWEAR") return 0.8
  if (item.category === "SHOES") return 0.6
  return item.subcategory === "HATS" ? 0.4 : 0.3
}

// How well a piece's colours go with the outfit so far, 0..1. A second loud
// colour, of another family, needs the pieces' own word that it works.
function colorFit(item: ShuffleItem, worn: ShuffleItem[]): number {
  const others = worn.filter((piece) => piece._id !== item._id && !isFragrance(piece))
  if (isFragrance(item) || others.length === 0) return 0.6
  let total = 0
  let weights = 0
  for (const piece of others) {
    total += weightOf(piece) * harmony(item, piece)
    weights += weightOf(piece)
  }
  let score = total / weights
  const color = mainColor(item)
  if (color && isLoud(color)) {
    const clashing = others.filter((piece) => {
      const theirs = mainColor(piece)
      return theirs !== null && isLoud(theirs) && pairFamily(theirs) !== pairFamily(color)
    })
    if (clashing.length > 0) {
      const vouched = clashing.every((piece) => Math.max(suggests(piece, color) ?? 0, suggests(item, mainColor(piece)!) ?? 0) >= 0.85)
      if (!vouched) score *= 0.55
    }
  }
  return score
}

// ——— Style ———

// The style tags that sit close to each other.
const RELATED: Record<string, string[]> = {
  minimalist: ["contemporary", "normcore", "classic", "luxury"],
  streetwear: ["athleisure", "sportswear", "grunge", "retro"],
  utility: ["techwear", "military", "gorpcore", "outdoor", "workwear"],
  techwear: ["utility", "gorpcore", "outdoor", "military", "sportswear"],
  workwear: ["utility", "vintage", "military", "outdoor"],
  vintage: ["retro", "workwear", "grunge", "classic"],
  contemporary: ["minimalist", "luxury", "avant-garde", "smart casual"],
  athleisure: ["sportswear", "streetwear", "normcore"],
  sportswear: ["athleisure", "streetwear", "retro", "techwear"],
  "avant-garde": ["contemporary", "luxury", "grunge"],
  preppy: ["classic", "smart casual", "retro"],
  classic: ["preppy", "smart casual", "minimalist", "luxury", "vintage"],
  grunge: ["vintage", "streetwear", "avant-garde"],
  military: ["utility", "workwear", "vintage", "outdoor"],
  outdoor: ["gorpcore", "utility", "techwear", "workwear"],
  "smart casual": ["classic", "preppy", "contemporary", "minimalist"],
  gorpcore: ["outdoor", "techwear", "utility"],
  luxury: ["contemporary", "classic", "minimalist", "avant-garde"],
  normcore: ["minimalist", "athleisure", "classic"],
  retro: ["vintage", "sportswear", "preppy"],
}
const related = (a: string, b: string) => a === b || (RELATED[a]?.includes(b) ?? false) || (RELATED[b]?.includes(a) ?? false)

// How well a piece's tags fit one style: 1 its own, 0.6 a related one, 0
// neither; untagged pieces are an unknown.
function styleFit(item: ShuffleItem, style: string): number {
  const tags = tagsOf(item)
  if (tags.length === 0) return 0.35
  if (tags.includes(style)) return 1
  return tags.some((tag) => related(tag, style)) ? 0.6 : 0
}

// How well a piece's style goes with the outfit so far: sharing a tag with
// each tagged piece, or a related one.
function styleTogether(item: ShuffleItem, worn: ShuffleItem[]): number {
  const mine = tagsOf(item)
  const tagged = worn.filter((piece) => piece._id !== item._id && tagsOf(piece).length > 0)
  if (mine.length === 0 || tagged.length === 0) return 0.5
  let total = 0
  for (const piece of tagged) {
    const theirs = tagsOf(piece)
    total += mine.some((tag) => theirs.includes(tag)) ? 1 : mine.some((tag) => theirs.some((other) => related(tag, other))) ? 0.65 : 0.15
  }
  return total / tagged.length
}

// Tags of your own: a piece's own tag counts fully, the words in its name,
// material or description nearly as much.
function ownTagsFit(item: ShuffleItem, tags: string[]): number {
  if (tags.length === 0) return 0
  const words = wordsOf(item)
  let total = 0
  for (const tag of tags) {
    const stem = tag.length > 3 && tag.endsWith("s") ? tag.slice(0, -1) : tag
    if (tagsOf(item).some((own) => own === tag || own === stem)) total += 1
    else if (words.includes(tag) || words.includes(stem)) total += 0.85
  }
  return total / tags.length
}

// ——— Shape, and sense ———

const SILHOUETTE_CUES: Record<Exclude<Silhouette, "BALANCED">, [string, number][]> = {
  RELAXED: [
    ["relaxed", 1], ["loose", 1], ["baggy", 0.75], ["wide", 0.75], ["straight", 0.5], ["easy", 0.5],
    ["roomy", 1], ["dropped shoulder", 0.75], ["drop shoulder", 0.75], ["slim", -1], ["skinny", -1.5],
    ["fitted", -0.75], ["tight", -1],
  ],
  OVERSIZED: [
    ["oversized", 1.25], ["boxy", 1], ["baggy", 1], ["wide", 0.75], ["longline", 0.75], ["dropped shoulder", 0.75],
    ["drop shoulder", 0.75], ["voluminous", 1], ["roomy", 0.5], ["slim", -1.25], ["skinny", -1.5], ["fitted", -1],
  ],
  STRUCTURED: [
    ["structured", 1.25], ["tailored", 1], ["fitted", 0.75], ["slim", 0.75], ["crisp", 1], ["sharp", 1],
    ["collar", 0.5], ["button", 0.5], ["heavyweight", 0.5], ["boxy", 0.25], ["slouchy", -1], ["loose", -0.5],
  ],
}

// How much room a piece has: +1 roomy, -1 close, 0 neither (or both).
function volumeOf(item: ShuffleItem): number {
  const words = wordsOf(item)
  const roomy = count(words, [["oversized", 1], ["boxy", 1], ["baggy", 1], ["wide", 1], ["relaxed", 0.75], ["loose", 1], ["puffer", 1], ["longline", 0.5]])
  const close = count(words, [["slim", 1], ["fitted", 1], ["tapered", 1], ["skinny", 1], ["tailored", 0.75], ["cropped", 0.5], ["straight", 0.5]])
  return roomy > close ? 1 : close > roomy ? -1 : 0
}

// The shirt for a silhouette, 0..1.
function silhouetteFit(item: ShuffleItem, silhouette: Silhouette): number {
  if (silhouette === "BALANCED") return volumeOf(item) !== 0 ? 1 : 0.5
  const raw = count(wordsOf(item), SILHOUETTE_CUES[silhouette])
  if (raw === 0) return item.silhouette ? 0.15 : 0.35
  return Math.max(0, Math.min(1, raw / 1.25))
}

// The shirt for a palette, 0..1. TONAL takes any colour: the rest follow it.
const PALETTE_COLORS: Record<Exclude<Palette, "TONAL">, Record<string, number>> = {
  MONOCHROME: { BLACK: 1, WHITE: 1, GRAY: 1, SILVER: 1, CREAM: 0.4 },
  NEUTRAL: { BLACK: 1, WHITE: 1, GRAY: 1, CREAM: 1, BEIGE: 1, TAN: 1, NAVY: 0.9, BROWN: 0.8, OLIVE: 0.6, SILVER: 1, GOLD: 0.6 },
  EARTH: { BROWN: 1, TAN: 1, BEIGE: 0.9, OLIVE: 1, CREAM: 0.7, MAROON: 0.6, ORANGE: 0.5, YELLOW: 0.4, GREEN: 0.6, GOLD: 0.7 },
}
function paletteFit(item: ShuffleItem, palette: Palette): number {
  const colors = colorsOf(item)
  if (colors.length === 0) return 0.35
  if (palette === "TONAL") return 0.8
  const table = PALETTE_COLORS[palette]
  const main = table[colors[0]] ?? 0
  const rest = colors.slice(1).map((name) => table[name] ?? 0)
  return rest.length === 0 ? main : 0.7 * main + 0.3 * Math.min(...rest)
}

// Whether a piece makes sense with the outfit so far: 1 yes, less for a
// pairing people don't wear.
function sense(item: ShuffleItem, worn: ShuffleItem[]): number {
  const has = (test: (piece: ShuffleItem) => boolean) => worn.some(test)
  let score = 1
  if (isBoots(item) && has(isShorts)) score *= 0.35
  if (isShorts(item) && (has(isBoots) || has(isCoat))) score *= 0.4
  if (isOpenShoe(item) && has(isCoat)) score *= 0.45
  if (isCoat(item) && (has(isShorts) || has(isOpenShoe))) score *= 0.45
  // A belt needs belt loops: never with drawstring or elastic pants, and
  // less likely when nothing says the pants have loops.
  if (isBelt(item)) {
    const pants = worn.find((piece) => piece.category === "PANTS")
    const loops = pants ? takesBelt(pants) : null
    if (loops === false) score = 0
    else if (loops === null) score *= 0.75
  }
  return score
}

// ——— For the analytics page's rating (app/analytics/wardrobeRating.ts) ———

/** How well a piece goes with others, 0..1: colour, sense and style, as a
 *  shuffle judges the next piece it puts in. */
export function goesWith(item: ShuffleItem, worn: ShuffleItem[]): number {
  return colorFit(item, worn) * sense(item, worn) * 0.7 + styleTogether(item, worn) * 0.3
}

/** How well two pieces pair, 0..1, in colour and in style, apart. */
export function pairing(a: ShuffleItem, b: ShuffleItem): { color: number; style: number } {
  return { color: colorFit(a, [b]), style: styleTogether(a, [b]) }
}

// ——— Putting it together ———

// The rows a shirt, pants and footwear go in: always filled. The rest are
// extras.
const ESSENTIAL: ShuffleRowKey[] = ["shirt", "pants", "shoes"]

// The order rows are filled in: the shirt first, as the piece the rest go
// with, then the pants and footwear, then the layers over it all, the hat
// and an accessory.
const FILL_ORDER: ShuffleRowKey[] = ["shirt", "pants", "shoes", "hoodie", "jacket", "hat", "accessories"]

// How likely each extra is to go in, when one goes well: about half the
// time, so outfits vary in how many layers they have, and less for a
// minimalist's hat and accessory.
const EXTRA_CHANCE = 0.5
const MINIMAL_EXTRA_CHANCE = 0.3
// How well an extra has to go with the outfit to go in at all.
const EXTRA_GOES = 0.6

// How close to the best a piece has to score to be among the ones picked
// from: the chance in it.
const NEAR_BEST = 0.1

type Scored<T> = { item: T; score: number; goes: number; wanted: number | null }

export type ShuffleResult = {
  // What each row gets: a piece's id, or null for nothing.
  picks: Partial<Record<Exclude<ShuffleRowKey, "accessories">, string | null>>
  // The accessories, if that row was shuffled: none, or one.
  accessories?: string[]
  // The rows shuffled, whatever they got: the next shuffle picks them afresh.
  shuffled: ShuffleRowKey[]
  // Essentials nothing fitted the choices in: the best of the rest went in.
  unmatched: ShuffleRowKey[]
}

/**
 * Picks pieces for the rows in `fill`, around what's `kept` (your own picks,
 * which aren't changed), from `items`. Without preferences it's plain
 * SHUFFLE. `random` is Math.random but for tests.
 */
export function shuffleOutfit<T extends ShuffleItem>({
  rows,
  items,
  kept,
  fill,
  preferences = NO_PREFERENCES,
  random = Math.random,
}: {
  rows: { key: ShuffleRowKey; holds: (item: T) => boolean }[]
  items: T[]
  kept: T[]
  fill: ShuffleRowKey[]
  preferences?: ShufflePreferences
  random?: () => number
}): ShuffleResult {
  const result: ShuffleResult = { picks: {}, shuffled: [], unmatched: [] }
  const worn: ShuffleItem[] = [...kept]
  const { style, silhouette, palette, tags } = preferences
  const pickFrom = <U>(list: U[]): U => list[Math.min(list.length - 1, Math.floor(random() * list.length))]

  // The shirt, once there is one: TONAL's colour, and BALANCED's shape.
  const shirtOf = () => worn.find((piece) => piece.category === "SHIRTS") ?? null

  function score(item: T, key: ShuffleRowKey): Scored<T> {
    // How well it goes with what's there: colour, sense and style.
    const goes = worn.length === 0 ? 0.6 : colorFit(item, worn) * sense(item, worn) * 0.7 + styleTogether(item, worn) * 0.3

    // What you chose, for this row: 0..1, or null for nothing chosen here.
    let wanted = 0
    let most = 0
    if (style) {
      wanted += 2 * styleFit(item, style)
      most += 2
    }
    if (tags.length > 0) {
      wanted += 3 * ownTagsFit(item, tags)
      most += 3
    }
    const shirt = shirtOf()
    if (key === "shirt") {
      if (palette) {
        wanted += 2 * paletteFit(item, palette)
        most += 2
      }
      if (silhouette) {
        wanted += 1.5 * silhouetteFit(item, silhouette)
        most += 1.5
      }
    } else if (shirt) {
      // The shirt's palette and shape, carried on where they mean something
      // for the rest: a tonal outfit is one colour's shades, and a balanced
      // one pairs a roomy shirt with close pants, or the other way round.
      const shirtColor = mainColor(shirt)
      const color = mainColor(item)
      if (palette === "TONAL" && shirtColor && !isFragrance(item)) {
        wanted += 1.5 * (color ? Math.max(sameFamily(shirtColor, color), color === "BLACK" || color === "WHITE" ? 0.4 : 0) : 0.35)
        most += 1.5
      }
      if (silhouette === "BALANCED" && key === "pants") {
        const shirtVolume = volumeOf(shirt)
        const volume = volumeOf(item)
        wanted += 1 * (shirtVolume === 0 ? 0.5 : volume === -shirtVolume ? 1 : volume === 0 ? 0.5 : 0.1)
        most += 1
      }
    }
    const want = most > 0 ? wanted / most : null
    return {
      item,
      goes,
      wanted: want,
      score: want === null ? goes : key === "shirt" && worn.length === 0 ? want : 0.55 * want + 0.45 * goes,
    }
  }

  for (const key of FILL_ORDER) {
    if (!fill.includes(key)) continue
    const row = rows.find((candidate) => candidate.key === key)
    if (!row) continue
    result.shuffled.push(key)
    const choices = items.filter(row.holds)
    const essential = ESSENTIAL.includes(key)

    let chosen: T | null = null
    if (choices.length > 0) {
      const scored = choices.map((item) => score(item, key))
      const best = Math.max(...scored.map((entry) => entry.score))
      const nearBest = scored.filter((entry) => entry.score >= best - NEAR_BEST)
      if (essential) {
        chosen = pickFrom(nearBest).item
        const wantedBest = Math.max(...scored.map((entry) => entry.wanted ?? 1))
        if (wantedBest === 0) result.unmatched.push(key)
      } else {
        // An extra goes in only when one goes well with the outfit, and fits
        // what you chose; then only some of the time.
        const good = nearBest.filter((entry) => entry.goes >= EXTRA_GOES && (entry.wanted === null || entry.wanted >= 0.5))
        const chance = style === "minimalist" && (key === "hat" || key === "accessories") ? MINIMAL_EXTRA_CHANCE : EXTRA_CHANCE
        if (good.length > 0 && random() < chance) chosen = pickFrom(good).item
      }
    }

    if (key === "accessories") result.accessories = chosen ? [chosen._id] : []
    else result.picks[key] = chosen?._id ?? null
    if (chosen) worn.push(chosen)
  }
  return result
}
