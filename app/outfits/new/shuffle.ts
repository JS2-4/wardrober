// SHUFFLE and GUIDED SHUFFLE in BUILD OUTFIT (./page.tsx): picking pieces at
// random, on this device, with no AI. Kept apart from the page so the rules
// can be tested on their own (tests/shuffle.test.ts).
//
// Both leave your own picks alone. They fill the rows you haven't picked
// anything in, and the rows a shuffle filled before (pressing again picks
// those afresh). Your picks still count, though: GUIDED SHUFFLE matches the
// colours and shapes it adds to the ones you've picked.
//
// SHUFFLE: a shirt, pants and footwear every time (the outfit can't be saved
// without them), and each of the rest (hoodie, jacket, hat, one accessory)
// half the time, so outfits vary in how many layers they have.
//
// GUIDED SHUFFLE: the same, but each piece is scored against what you chose
// (an aesthetic, a silhouette, a colour palette, tags of your own), and it
// picks at random among the best-scoring pieces in each row. The scores come
// from what each piece's analysis wrote about it (its colours, silhouette,
// material, description), its type and its name, so a piece that hasn't been
// analysed has less to match on. The extras only go in when something in
// their row fits.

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
}

export type Aesthetic = "STREETWEAR" | "UTILITARIAN" | "MINIMALIST" | "CASUAL" | "WORKWEAR"
export type Silhouette = "RELAXED" | "OVERSIZED" | "STRUCTURED" | "BALANCED"
export type Palette = "MONOCHROME" | "NEUTRAL" | "EARTH" | "TONAL"

export type ShufflePreferences = {
  aesthetic: Aesthetic | null
  silhouette: Silhouette | null
  palette: Palette | null
  // Words of your own ("technical", "layered"), matched against each piece.
  tags: string[]
}

export const NO_PREFERENCES: ShufflePreferences = { aesthetic: null, silhouette: null, palette: null, tags: [] }

// The choices in the panel, in its order, with what each is called there.
export const AESTHETICS: { key: Aesthetic; label: string }[] = [
  { key: "STREETWEAR", label: "Streetwear" },
  { key: "UTILITARIAN", label: "Utilitarian" },
  { key: "MINIMALIST", label: "Minimalist" },
  { key: "CASUAL", label: "Casual" },
  { key: "WORKWEAR", label: "Workwear" },
]
export const SILHOUETTES: { key: Silhouette; label: string }[] = [
  { key: "RELAXED", label: "Relaxed" },
  { key: "OVERSIZED", label: "Oversized" },
  { key: "STRUCTURED", label: "Structured" },
  { key: "BALANCED", label: "Balanced" },
]
export const PALETTES: { key: Palette; label: string }[] = [
  { key: "MONOCHROME", label: "Monochrome" },
  { key: "NEUTRAL", label: "Neutral" },
  { key: "EARTH", label: "Earth Tones" },
  { key: "TONAL", label: "Tonal" },
]

// A tag of your own: trimmed, lower case, at most this long, and at most
// this many of them.
export const LONGEST_TAG = 24
export const MOST_TAGS = 5

// The preferences as kept in this browser (a JSON string), read back
// guardedly: anything an older version left, or that isn't one of the
// choices, is no choice.
export function parsePreferences(stored: string | null): ShufflePreferences {
  if (!stored) return NO_PREFERENCES
  try {
    const raw = JSON.parse(stored) as Partial<Record<keyof ShufflePreferences, unknown>>
    const one = <T extends string>(value: unknown, options: { key: T }[]): T | null =>
      options.find((option) => option.key === value)?.key ?? null
    return {
      aesthetic: one(raw.aesthetic, AESTHETICS),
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
    preferences.aesthetic !== null ||
    preferences.silhouette !== null ||
    preferences.palette !== null ||
    preferences.tags.length > 0
  )
}

// The rows a shirt, pants and footwear go in: always filled, since an outfit
// can't be saved without them. The rest are extras.
const ESSENTIAL: ShuffleRowKey[] = ["shirt", "pants", "shoes"]

// The order rows are filled in: the shirt first, so the pieces after it can
// match its colour (TONAL) and shape (BALANCED), the layers over it, then
// what goes below and around them.
const FILL_ORDER: ShuffleRowKey[] = ["shirt", "hoodie", "jacket", "pants", "shoes", "hat", "accessories"]

const TOPS: ShuffleRowKey[] = ["shirt", "hoodie", "jacket"]

// How likely each extra is to go in, when nothing else decides: half the
// time, and a little less for a minimalist outfit's hat and accessory.
const EXTRA_CHANCE = 0.5
const MINIMAL_EXTRA_CHANCE = 0.3

// A piece's words, for matching: its name, type, silhouette, material,
// description and brand, lower case.
function wordsOf(item: ShuffleItem): string {
  return [item.name, item.subcategory, item.silhouette, item.material, item.description, item.brand]
    .filter(Boolean)
    .join(" ")
    .toLowerCase()
}

// How many of these words (or phrases) a piece's words have, each counted
// once, with a weight: [word, weight].
function count(words: string, cues: [string, number][]): number {
  let total = 0
  for (const [cue, weight] of cues) {
    if (new RegExp(`(^|[^a-z])${cue.replace(/[-/\\^$*+?.()|[\]{}]/g, "\\$&")}`).test(words)) total += weight
  }
  return total
}

// Each aesthetic's cues: words in a piece's name, type, analysis or brand,
// and how strongly each points to it. A word that points away is negative.
const AESTHETIC_CUES: Record<Aesthetic, [string, number][]> = {
  STREETWEAR: [
    ["hoodie", 1], ["graphic", 1], ["oversized", 0.75], ["baggy", 0.75], ["boxy", 0.5], ["sneaker", 1],
    ["cargo", 0.5], ["puffer", 0.75], ["track", 0.75], ["varsity", 1], ["logo", 0.75], ["print", 0.5],
    ["jersey", 0.5], ["beanie", 0.75], ["cap", 0.5], ["chain", 0.75], ["sling", 0.5], ["skate", 1],
    ["jordan", 1], ["dunk", 1], ["nike", 0.75], ["adidas", 0.5], ["stussy", 1], ["supreme", 1],
    ["bape", 1], ["fear of god", 1], ["essentials", 0.75], ["new balance", 0.5], ["wide", 0.25],
  ],
  UTILITARIAN: [
    ["cargo", 1], ["utility", 1], ["technical", 1], ["tech", 0.75], ["nylon", 1], ["ripstop", 1],
    ["gore-tex", 1], ["gore", 0.5], ["shell", 0.75], ["parachute", 1], ["pocket", 0.75], ["tactical", 1],
    ["military", 1], ["field", 0.75], ["combat", 1], ["vest", 0.75], ["sling", 0.75], ["carabiner", 1],
    ["windbreaker", 1], ["waterproof", 1], ["water-resistant", 1], ["arc'teryx", 1], ["arcteryx", 1],
    ["salomon", 1], ["boot", 0.5], ["belt", 0.5], ["strap", 0.5], ["zip", 0.25], ["fleece", 0.5],
  ],
  MINIMALIST: [
    ["plain", 1], ["solid", 0.75], ["clean", 1], ["simple", 1], ["minimal", 1], ["basic", 0.75],
    ["essential", 0.5], ["tailored", 0.75], ["sleek", 1], ["straight", 0.5], ["crew", 0.5],
    ["merino", 0.75], ["cashmere", 0.75], ["wool", 0.5], ["leather", 0.5], ["smooth", 0.5],
    ["graphic", -1.5], ["print", -1], ["logo", -1], ["pattern", -1], ["plaid", -1], ["camo", -1.5],
    ["distressed", -1], ["embroidered", -0.5],
  ],
  CASUAL: [
    ["t-shirt", 1], ["tee", 1], ["jeans", 1], ["denim", 0.75], ["sneaker", 1], ["chino", 1],
    ["sweatshirt", 1], ["sweatpant", 0.75], ["jogger", 0.75], ["polo", 1], ["cotton", 0.5],
    ["relaxed", 0.5], ["everyday", 1], ["shorts", 1], ["flannel", 0.75], ["cap", 0.5], ["hoodie", 0.5],
    ["slide", 0.75], ["sandal", 0.75], ["crewneck", 0.5], ["jersey", 0.5],
  ],
  WORKWEAR: [
    ["work", 1], ["canvas", 1], ["duck", 1], ["carhartt", 1], ["dickies", 1], ["chore", 1],
    ["carpenter", 1], ["double knee", 1], ["double-knee", 1], ["denim", 0.5], ["boot", 1], ["flannel", 1],
    ["heavyweight", 0.75], ["twill", 0.75], ["overshirt", 1], ["utility", 0.5], ["khaki", 0.5],
    ["red wing", 1], ["timberland", 1], ["leather", 0.25], ["belt", 0.5], ["chino", 0.25], ["jacket", 0.25],
  ],
}

// Each silhouette's cues, as for the aesthetics.
const SILHOUETTE_CUES: Record<Exclude<Silhouette, "BALANCED">, [string, number][]> = {
  RELAXED: [
    ["relaxed", 1], ["loose", 1], ["baggy", 0.75], ["wide", 0.75], ["straight", 0.5], ["easy", 0.5],
    ["roomy", 1], ["dropped shoulder", 0.75], ["drop shoulder", 0.75], ["pooling", 0.5], ["stacking", 0.5],
    ["sweat", 0.5], ["jogger", 0.5], ["slim", -1], ["skinny", -1.5], ["fitted", -0.75], ["tight", -1],
  ],
  OVERSIZED: [
    ["oversized", 1.25], ["boxy", 1], ["baggy", 1], ["wide", 0.75], ["longline", 0.75], ["dropped shoulder", 0.75],
    ["drop shoulder", 0.75], ["puffer", 0.75], ["voluminous", 1], ["roomy", 0.5], ["pooling", 0.75],
    ["slim", -1.25], ["skinny", -1.5], ["fitted", -1], ["cropped", -0.25],
  ],
  STRUCTURED: [
    ["structured", 1.25], ["tailored", 1], ["fitted", 0.75], ["slim", 0.75], ["crisp", 1], ["sharp", 1],
    ["tapered", 0.75], ["collar", 0.5], ["button", 0.5], ["chore", 0.5], ["canvas", 0.5], ["raw denim", 0.75],
    ["leather", 0.5], ["wool", 0.5], ["trouser", 0.75], ["blazer", 1], ["coat", 0.5], ["boot", 0.5],
    ["baggy", -0.75], ["slouchy", -1], ["loose", -0.5], ["sweat", -0.75], ["jogger", -0.75],
  ],
}

// How much room a piece has: +1 roomy (oversized, wide, baggy), -1 close
// (slim, fitted, tapered), 0 for neither or both. BALANCED pairs a roomy top
// with close pants, and the other way round.
function volumeOf(item: ShuffleItem): number {
  const words = wordsOf(item)
  const roomy = count(words, [["oversized", 1], ["boxy", 1], ["baggy", 1], ["wide", 1], ["relaxed", 0.75], ["loose", 1], ["puffer", 1], ["longline", 0.5]])
  const close = count(words, [["slim", 1], ["fitted", 1], ["tapered", 1], ["skinny", 1], ["tailored", 0.75], ["cropped", 0.5], ["straight", 0.5]])
  return roomy > close ? 1 : close > roomy ? -1 : 0
}

// The palette's colours, by the names pieces' colours are given (see
// COLOR_FAMILY_RANK in app/closetSort.ts), and how well each fits it.
const PALETTE_COLORS: Record<Exclude<Palette, "TONAL">, Record<string, number>> = {
  MONOCHROME: { BLACK: 1, WHITE: 1, GRAY: 1, SILVER: 1, CREAM: 0.4 },
  NEUTRAL: { BLACK: 1, WHITE: 1, GRAY: 1, CREAM: 1, BEIGE: 1, TAN: 1, NAVY: 0.9, BROWN: 0.8, OLIVE: 0.6, SILVER: 1, GOLD: 0.6 },
  EARTH: { BROWN: 1, TAN: 1, BEIGE: 0.9, OLIVE: 1, CREAM: 0.7, MAROON: 0.6, ORANGE: 0.5, YELLOW: 0.4, GREEN: 0.6, GOLD: 0.7 },
}

// Colour families, for TONAL: shades of one colour. White and grey go with
// either the greys or the beiges; black goes with any colour's darks.
const FAMILY: Record<string, string> = {
  WHITE: "light", CREAM: "beige", BEIGE: "beige", TAN: "beige", BROWN: "beige",
  GRAY: "grey", SILVER: "grey", BLACK: "grey",
  BLUE: "blue", NAVY: "blue", GREEN: "green", OLIVE: "green",
  RED: "red", MAROON: "red", PINK: "red", ORANGE: "orange", YELLOW: "orange", GOLD: "orange", PURPLE: "purple",
}
function sameFamily(a: string, b: string): number {
  if (a === b) return 1
  if (a === "light") return b === "grey" || b === "beige" ? 0.8 : 0.2
  if (b === "light") return a === "grey" || a === "beige" ? 0.8 : 0.2
  return 0
}

function colorsOf(item: ShuffleItem): string[] {
  const colors = item.colors && item.colors.length > 0 ? item.colors : item.primaryColor ? [item.primaryColor] : []
  return colors.map((color) => color.name.toUpperCase())
}

function familyOf(item: ShuffleItem): string | null {
  const main = colorsOf(item)[0]
  return main ? (FAMILY[main] ?? null) : null
}

// A fragrance has no colour or shape to speak of: palette and silhouette
// leave it alone.
const isFragrance = (item: ShuffleItem) => item.category === "ACCESSORIES" && item.subcategory === "FRAGRANCES"

// What a piece unscored on something counts as: neither a match nor a miss,
// so a piece with no colours yet isn't ruled out by a palette.
const UNKNOWN = 0.35

type Context = { worn: ShuffleItem[]; family: string | null }

// How well a piece fits the preferences, alongside what's in the outfit
// already: 0 is not at all. Each part is 0..1, weighted.
function scoreOf(item: ShuffleItem, row: ShuffleRowKey, preferences: ShufflePreferences, context: Context): number {
  const words = wordsOf(item)
  let score = 0

  if (preferences.aesthetic) {
    let raw = count(words, AESTHETIC_CUES[preferences.aesthetic])
    // A minimalist piece is one colour, or two.
    if (preferences.aesthetic === "MINIMALIST") {
      const colors = colorsOf(item)
      if (colors.length === 1) raw += 0.75
      if (colors.length > 2) raw -= 0.75
    }
    score += 2 * Math.max(0, Math.min(1, raw / 1.5))
  }

  if (preferences.silhouette && !isFragrance(item) && row !== "accessories") {
    if (preferences.silhouette === "BALANCED") {
      // Pants against the tops; tops against the pants, if there are any yet.
      const volume = volumeOf(item)
      const against = (row === "pants" ? context.worn.filter((piece) => piece.category !== "PANTS" && piece.category !== "SHOES" && piece.category !== "ACCESSORIES") : context.worn.filter((piece) => piece.category === "PANTS"))
        .map(volumeOf)
        .reduce((most, other) => (Math.abs(other) > Math.abs(most) ? other : most), 0)
      score += 1.5 * (against === 0 || row === "shoes" || row === "hat" ? UNKNOWN : volume === -against ? 1 : volume === 0 ? 0.5 : 0)
    } else {
      const raw = count(words, SILHOUETTE_CUES[preferences.silhouette])
      score += 1.5 * (raw === 0 ? (item.silhouette ? 0.15 : UNKNOWN) : Math.max(0, Math.min(1, raw / 1.25)))
    }
  }

  if (preferences.palette && !isFragrance(item)) {
    const colors = colorsOf(item)
    let fit: number
    if (colors.length === 0) fit = UNKNOWN
    else if (preferences.palette === "TONAL") {
      const family = familyOf(item)
      fit = !context.family || !family ? 0.5 : sameFamily(context.family, family)
      // Black and white go with anything, a little.
      if (fit === 0 && (colors[0] === "BLACK" || colors[0] === "WHITE")) fit = 0.3
    } else {
      const table = PALETTE_COLORS[preferences.palette]
      const main = table[colors[0]] ?? 0
      const rest = colors.slice(1).map((name) => table[name] ?? 0)
      fit = rest.length === 0 ? main : 0.7 * main + 0.3 * Math.min(...rest)
    }
    score += 2 * fit
  }

  if (preferences.tags.length > 0) {
    const matched = preferences.tags.filter((tag) => {
      const stem = tag.length > 3 && tag.endsWith("s") ? tag.slice(0, -1) : tag
      return words.includes(tag) || words.includes(stem)
    }).length
    score += 3 * (matched / preferences.tags.length)
  }

  return score
}

export type ShuffleResult = {
  // What each row gets: a piece's id, or null for nothing.
  picks: Partial<Record<Exclude<ShuffleRowKey, "accessories">, string | null>>
  // The accessories, if that row was shuffled: none, or one.
  accessories?: string[]
  // The rows shuffled, whatever they got: the next shuffle picks them afresh.
  shuffled: ShuffleRowKey[]
  // Essentials nothing fitted the preferences in, so they were picked at
  // random from the whole row.
  unmatched: ShuffleRowKey[]
}

/**
 * Picks pieces for the rows in `fill`, given what's `kept` (your own picks,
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
  const guided = hasPreferences(preferences)
  const result: ShuffleResult = { picks: {}, shuffled: [], unmatched: [] }
  const worn: ShuffleItem[] = [...kept]

  // TONAL's colour: that of the most prominent piece picked already (the
  // shirt, then the layers, then the pants); or, with nothing picked, a
  // shirt's, picked at random below and kept from then on.
  const prominence = (item: ShuffleItem) =>
    item.category === "SHIRTS" ? 0 : item.category === "OUTERWEAR" ? 1 : item.category === "PANTS" ? 2 : 3
  const anchor = [...kept].filter((item) => familyOf(item)).sort((a, b) => prominence(a) - prominence(b))[0]
  const context: Context = { worn, family: anchor ? familyOf(anchor) : null }

  const pickFrom = <T>(list: T[]): T => list[Math.min(list.length - 1, Math.floor(random() * list.length))]

  for (const key of FILL_ORDER) {
    if (!fill.includes(key)) continue
    const row = rows.find((candidate) => candidate.key === key)
    if (!row) continue
    result.shuffled.push(key)
    const choices = items.filter(row.holds)
    const essential = ESSENTIAL.includes(key)

    let chosen: T | null = null
    if (choices.length > 0) {
      if (!guided) {
        if (essential || random() < EXTRA_CHANCE) chosen = pickFrom(choices)
      } else {
        const scored = choices.map((item) => ({ item, score: scoreOf(item, key, preferences, context) }))
        const best = Math.max(...scored.map((entry) => entry.score))
        // The best fits: everything within a quarter of the best score, so
        // there's still some chance in it.
        const fits = best > 0 ? scored.filter((entry) => entry.score >= best * 0.75).map((entry) => entry.item) : []
        if (essential) {
          if (fits.length > 0) chosen = pickFrom(fits)
          else {
            chosen = pickFrom(choices)
            result.unmatched.push(key)
          }
        } else {
          // An extra goes in only when something in its row fits as well as
          // an essential would, and then only some of the time.
          const fitsWell = best >= strongScore(preferences)
          const chance =
            preferences.aesthetic === "MINIMALIST" && (key === "hat" || key === "accessories")
              ? MINIMAL_EXTRA_CHANCE
              : EXTRA_CHANCE
          if (fitsWell && random() < chance) chosen = pickFrom(fits)
        }
      }
    }

    if (key === "accessories") result.accessories = chosen ? [chosen._id] : []
    else result.picks[key] = chosen?._id ?? null
    if (chosen) {
      worn.push(chosen)
      if (!context.family && TOPS.includes(key)) context.family = familyOf(chosen)
      if (!context.family && key === "pants") context.family = familyOf(chosen)
    }
  }
  return result
}

// What an extra has to score to go in: half of all it could score on the
// preferences chosen (aesthetic 2, silhouette 1.5, palette 2, tags 3).
function strongScore(preferences: ShufflePreferences): number {
  const most =
    (preferences.aesthetic ? 2 : 0) +
    (preferences.silhouette ? 1.5 : 0) +
    (preferences.palette ? 2 : 0) +
    (preferences.tags.length > 0 ? 3 : 0)
  return most / 2
}
