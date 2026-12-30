// SHUFFLE in BUILD OUTFIT (./page.tsx): putting an outfit together on this
// device, with no AI of its own. (GUIDED SHUFFLE asks AI for one instead:
// ./GuidedShuffle.tsx.) Kept apart from the page so the rules can be tested
// on their own (tests/shuffle.test.ts).
//
// It leaves your own picks alone. It fills the rows you haven't picked
// anything in, and the rows a shuffle filled before (pressing again picks
// those afresh), around the pieces you have picked.
//
// It doesn't throw pieces together at random. The first piece (the shirt,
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
// accessory each go in some of the time, and only when one goes well. The
// shirt can be from either of the shirts' rows, and now and then there's one
// from each: a long sleeve under a T-shirt or a button up.

import { scentTags } from "../../../convex/outfitTags"
import { SHIRT_ROWS, takesBelt, type PickRow } from "../../../convex/stylist"

export type ShuffleRowKey = PickRow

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
const isScarf = (item: ShuffleItem) => item.category === "ACCESSORIES" && item.subcategory === "SCARVES"
const isBelt = (item: ShuffleItem) => item.category === "ACCESSORIES" && item.subcategory === "BELTS"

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

// ——— Sense ———

// Whether a piece makes sense with the outfit so far: 1 yes, less for a
// pairing people don't wear.
function sense(item: ShuffleItem, worn: ShuffleItem[]): number {
  const has = (test: (piece: ShuffleItem) => boolean) => worn.some(test)
  let score = 1
  if (isBoots(item) && has(isShorts)) score *= 0.35
  if (isShorts(item) && (has(isBoots) || has(isCoat))) score *= 0.4
  if (isOpenShoe(item) && has(isCoat)) score *= 0.45
  if (isCoat(item) && (has(isShorts) || has(isOpenShoe))) score *= 0.45
  // A scarf's for the cold.
  if (isScarf(item) && (has(isShorts) || has(isOpenShoe))) score *= 0.4
  if ((isShorts(item) || isOpenShoe(item)) && has(isScarf)) score *= 0.4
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

// The rows pants and footwear go in: always filled, as one of the shirts' is.
// The rest are extras.
const ESSENTIAL: ShuffleRowKey[] = ["pants", "shoes"]

// The order rows are filled in, after the shirt, as the piece the rest go
// with: the pants and footwear, a second shirt with the first, then the
// layers over it all, the hat and an accessory.
const FILL_ORDER: ShuffleRowKey[] = ["pants", "shoes", "shirt", "longSleeve", "hoodie", "jacket", "hat", "accessories"]

// How likely each extra is to go in, when one goes well: about half the
// time, so outfits vary in how many layers they have. A second shirt's
// rarer: most outfits have the one.
const EXTRA_CHANCE = 0.5
const SECOND_SHIRT_CHANCE = 0.2
// How well an extra has to go with the outfit to go in at all.
const EXTRA_GOES = 0.6

// How close to the best a piece has to score to be among the ones picked
// from: the chance in it.
const NEAR_BEST = 0.1

export type ShuffleResult = {
  // What each row gets: a piece's id, or null for nothing.
  picks: Partial<Record<Exclude<ShuffleRowKey, "accessories">, string | null>>
  // The accessories, if that row was shuffled: none, or one.
  accessories?: string[]
  // The rows shuffled, whatever they got: the next shuffle picks them afresh.
  shuffled: ShuffleRowKey[]
}

/**
 * Picks pieces for the rows in `fill`, around what's `kept` (your own picks,
 * which aren't changed), from `items`. `random` is Math.random but for tests.
 */
export function shuffleOutfit<T extends ShuffleItem>({
  rows,
  items,
  kept,
  fill,
  random = Math.random,
}: {
  rows: { key: ShuffleRowKey; holds: (item: T) => boolean }[]
  items: T[]
  kept: T[]
  fill: ShuffleRowKey[]
  random?: () => number
}): ShuffleResult {
  const result: ShuffleResult = { picks: {}, shuffled: [] }
  const worn: ShuffleItem[] = [...kept]
  const pickFrom = <U>(list: U[]): U => list[Math.min(list.length - 1, Math.floor(random() * list.length))]

  // One of these, by how well each goes with what's there: colour, sense and
  // style. With a `chance`, it's an extra: only when one goes well with the
  // outfit, and then only some of the time.
  const choose = (choices: T[], chance?: number): T | null => {
    if (choices.length === 0) return null
    const scored = choices.map((item) => ({ item, goes: worn.length === 0 ? 0.6 : goesWith(item, worn) }))
    const best = Math.max(...scored.map((entry) => entry.goes))
    const nearBest = scored.filter((entry) => entry.goes >= best - NEAR_BEST)
    if (chance === undefined) return pickFrom(nearBest).item
    const good = nearBest.filter((entry) => entry.goes >= EXTRA_GOES)
    return good.length > 0 && random() < chance ? pickFrom(good).item : null
  }
  const filling = rows.filter((row) => fill.includes(row.key))
  const put = (key: ShuffleRowKey, chosen: T | null) => {
    result.shuffled.push(key)
    if (key === "accessories") result.accessories = chosen ? [chosen._id] : []
    else result.picks[key] = chosen?._id ?? null
    if (chosen) worn.push(chosen)
  }

  // The shirt first, unless you've picked one: from either of their rows.
  const shirtRows = filling.filter((row) => SHIRT_ROWS.includes(row.key))
  const shirt = kept.some((item) => item.category === "SHIRTS") ? null : choose(items.filter((item) => shirtRows.some((row) => row.holds(item))))
  const shirtRow = shirt && shirtRows.find((row) => row.holds(shirt))
  if (shirtRow) put(shirtRow.key, shirt)

  for (const key of FILL_ORDER) {
    const row = filling.find((candidate) => candidate.key === key)
    if (!row || row === shirtRow) continue
    const chance = ESSENTIAL.includes(key) ? undefined : SHIRT_ROWS.includes(key) ? SECOND_SHIRT_CHANCE : EXTRA_CHANCE
    put(key, choose(items.filter(row.holds), chance))
  }
  return result
}
