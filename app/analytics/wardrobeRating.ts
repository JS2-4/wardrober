// The analytics page's numbers (./page.tsx), worked out on this device from
// the closet, so they're always up to date and cost nothing. Kept apart from
// the page so they can be tested on their own (tests/wardrobeRating.test.ts).
//
// The WARDROBE RATING is five criteria, weighted, each out of 10:
//
//  · COHESION (30%): how well the pieces' colours and styles go together
//    across categories, judged pair by pair as a shuffle judges them
//    (../outfits/new/shuffle.ts), and how the materials go together, once AI
//    has rated the wardrobe;
//  · VERSATILITY (25%): how many outfits (a shirt, pants and footwear) go
//    together, and how much of the closet is in at least one;
//  · PIECE QUALITY (20%): AI's read of each piece's design, construction and
//    condition from its analysis (never its brand or price), averaged;
//  · BALANCE (15%): whether the closet covers every category, in sensible
//    proportions, for warm and cold weather and for what you dress for;
//  · INDIVIDUALITY (10%): AI's read of how distinctive and intentional its
//    style is; until it's rated, how focused the pieces' style tags are.
//
// A piece AI hasn't read has no colours or style tags, so nothing's known of
// what it goes with: it's left out of COHESION and VERSATILITY, not counted
// against them. BALANCE is the only one that needs no AI, and so the only one
// shown with AI off (convex/aiChoice.ts).
//
// The overall rating is their weighted average, worked out here. A part that
// can't be known yet (no AI rating, no outfit to make) is left out, and the
// others share its weight, once they're half of it or more: under that
// there's not enough to rate.

import { OUTFIT_TAGS } from "../../convex/outfitTags"
import { goesWith, pairing, tagsOf, type ShuffleItem } from "../outfits/new/shuffle"

export type RatingPiece = ShuffleItem & {
  timesWorn?: number
  itemValue?: string
  createdAt?: number
  analyzedAt?: number
}

// What a saved outfit is for, from its analysis.
export type OutfitUse = { seasons?: string[]; occasions?: string[] }

// What AI said when the wardrobe was rated (convex/wardrobeReview.ts).
export type Review = {
  quality?: { score: number; rated: number; why: string }
  individuality: { score: number; why: string }
  materials: { score: number; why: string }
}

export const CRITERIA = [
  { key: "cohesion", label: "COHESION", weight: 30 },
  { key: "versatility", label: "VERSATILITY", weight: 25 },
  { key: "quality", label: "PIECE QUALITY", weight: 20 },
  { key: "balance", label: "BALANCE", weight: 15 },
  { key: "individuality", label: "INDIVIDUALITY", weight: 10 },
] as const
export type CriterionKey = (typeof CRITERIA)[number]["key"]

// A criterion's score out of 10 (null: not known yet), and why. `ai` when AI
// had a say in it; `estimate` when it's standing in for AI's read.
export type Part = { score: number | null; why: string; ai: boolean; estimate?: boolean }

const oneDecimal = (value: number) => Math.round(value * 10) / 10
const clamp01 = (value: number) => Math.min(1, Math.max(0, value))
// A 0..1 measure as a score out of 10: 1 at worst, 10 at best.
const outOf10 = (value: number) => oneDecimal(1 + 9 * clamp01(value))

const colored = (piece: RatingPiece) => (piece.colors?.length ?? 0) > 0 || !!piece.primaryColor
const tagged = (piece: RatingPiece) => tagsOf(piece).length > 0
// Whether there's anything to say what it goes with.
const known = (piece: RatingPiece) => colored(piece) || tagged(piece)

const isFragrance = (piece: ShuffleItem) => piece.category === "ACCESSORIES" && piece.subcategory === "FRAGRANCES"
const inCategory = (pieces: RatingPiece[], category: string) => pieces.filter((piece) => piece.category === category)

// How each category is named in a sentence.
const CATEGORY_WORDS: Record<string, string> = {
  OUTERWEAR: "outerwear",
  SHIRTS: "shirts",
  PANTS: "pants",
  SHOES: "footwear",
  ACCESSORIES: "accessories",
}

// "a", "a and b", "a, b and c".
function listed(words: string[]): string {
  return words.length <= 1 ? (words[0] ?? "") : `${words.slice(0, -1).join(", ")} and ${words[words.length - 1]}`
}

// A style tag as the outfits' own list writes it: "smart casual" is Smart Casual.
function tagName(tag: string): string {
  return OUTFIT_TAGS.find((name) => name.toLowerCase() === tag) ?? tag.charAt(0).toUpperCase() + tag.slice(1)
}

// ——— Cohesion ———

/** How well the closet's colours and styles go together across categories,
 *  pair by pair, with AI's read of its materials once it's been rated. */
export function cohesionOf(pieces: RatingPiece[], review?: Review | null): Part {
  // A fragrance's bottle says nothing of how an outfit looks.
  const worn = pieces.filter((piece) => !isFragrance(piece))
  // Only what's known is judged: a pair's colours once both have been read,
  // their styles once both are tagged.
  let color = 0
  let colorPairs = 0
  let style = 0
  let stylePairs = 0
  let pairs = 0
  for (let i = 0; i < worn.length; i++) {
    for (let j = i + 1; j < worn.length; j++) {
      const [a, b] = [worn[i], worn[j]]
      if (a.category === b.category) continue
      pairs++
      const both = { color: colored(a) && colored(b), style: tagged(a) && tagged(b) }
      if (!both.color && !both.style) continue
      const pair = pairing(a, b)
      if (both.color) {
        color += pair.color
        colorPairs++
      }
      if (both.style) {
        style += pair.style
        stylePairs++
      }
    }
  }
  if (pairs === 0) return { score: null, why: "Needs pieces in two categories or more to compare.", ai: false }
  if (colorPairs === 0 && stylePairs === 0) return { score: null, why: "Analyze your pieces to see how their colors and styles go together.", ai: false }
  color = colorPairs > 0 ? color / colorPairs : 0
  style = stylePairs > 0 ? style / stylePairs : 0

  // Style counts for a third, once half the pieces have style tags.
  const taggedShare = worn.filter(tagged).length / worn.length
  const colorWeight = colorPairs > 0 ? 0.65 : 0
  const styleWeight = stylePairs > 0 ? 0.35 * clamp01(taggedShare / 0.5) : 0
  const value = (colorWeight * color + styleWeight * style) / (colorWeight + styleWeight)
  const colorWords =
    colorPairs === 0
      ? "Colors haven't been read yet"
      : color >= 0.78
        ? "Colors pair well across categories"
        : color >= 0.62
          ? "Colors mostly pair well"
          : "Some colors clash across categories"
  const styleWords =
    taggedShare < 0.3
      ? "few pieces have style tags yet"
      : style >= 0.75
        ? "the styles agree"
        : style >= 0.55
          ? "the styles mostly agree"
          : "the styles pull different ways"
  const calculated = outOf10((value - 0.3) / 0.65)
  if (!review) return { score: calculated, why: `${colorWords}, and ${styleWords}.`, ai: false }
  return {
    score: oneDecimal(0.8 * calculated + 0.2 * review.materials.score),
    why: `${colorWords}, and ${styleWords}. ${review.materials.why}`,
    ai: true,
  }
}

// ——— Versatility ———

// How well each piece has to go with the other two for an outfit to count:
// what an extra has to score for a shuffle to put it in (EXTRA_GOES).
export const GOES = 0.6
// This many outfits that go together is full marks for how many there are.
const FULL_MARKS = 150
// Past this many shirt, pants and footwear combinations, a fixed sample of
// them is judged instead, and the count worked out from it.
export const MOST_CHECKED = 20000

// The same numbers every time, for the sample.
function seeded(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const together = (shirt: ShuffleItem, pants: ShuffleItem, shoes: ShuffleItem) =>
  goesWith(shirt, [pants, shoes]) >= GOES && goesWith(pants, [shirt, shoes]) >= GOES && goesWith(shoes, [shirt, pants]) >= GOES

/** How many outfits go together, and how much of the closet is in one, of
 *  the pieces that have been read. */
export function versatilityOf(pieces: RatingPiece[]): Part & { outfits: number; estimated: boolean } {
  const unknown = (why: string) => ({ score: null, why, ai: false, outfits: 0, estimated: false })
  const missing = (from: RatingPiece[]) => ["SHIRTS", "PANTS", "SHOES"].some((category) => inCategory(from, category).length === 0)
  if (missing(pieces)) return unknown("Needs a shirt, pants and footwear to make an outfit.")
  const read = pieces.filter(known)
  if (missing(read)) return unknown("Analyze a shirt, pants and footwear to see which go together.")
  const shirts = inCategory(read, "SHIRTS")
  const pants = inCategory(read, "PANTS")
  const shoes = inCategory(read, "SHOES")
  const layers = inCategory(read, "OUTERWEAR")

  const total = shirts.length * pants.length * shoes.length
  const used = new Set<string>()
  const examples: ShuffleItem[][] = []
  let good = 0
  let checked = 0
  const judge = (shirt: RatingPiece, pair: RatingPiece, shoe: RatingPiece) => {
    checked++
    if (!together(shirt, pair, shoe)) return
    good++
    used.add(shirt._id).add(pair._id).add(shoe._id)
    if (examples.length < 200) examples.push([shirt, pair, shoe])
  }
  if (total <= MOST_CHECKED) {
    for (const shirt of shirts) for (const pair of pants) for (const shoe of shoes) judge(shirt, pair, shoe)
  } else {
    const random = seeded(1)
    const pick = <T>(list: T[]) => list[Math.floor(random() * list.length)]
    for (let i = 0; i < MOST_CHECKED; i++) judge(pick(shirts), pick(pants), pick(shoes))
  }
  const estimated = checked < total
  const outfits = estimated ? Math.round((good / checked) * total) : good

  // A layer counts once it goes over one of the outfits that go together.
  for (const layer of layers) {
    if (examples.some((outfit) => goesWith(layer, outfit) >= GOES)) used.add(layer._id)
  }
  const core = shirts.length + pants.length + shoes.length + layers.length
  const howMany = Math.log(1 + outfits) / Math.log(1 + FULL_MARKS)
  const score = outOf10(0.6 * howMany + 0.4 * (used.size / core))
  const inAll = ["SHIRTS", "PANTS", "SHOES", "OUTERWEAR"].reduce((total, category) => total + inCategory(pieces, category).length, 0)
  const why =
    outfits === 0
      ? "None of the shirt, pants and footwear combinations go together yet."
      : `${estimated ? "About " : ""}${outfits.toLocaleString("en-US")} ${outfits === 1 ? "outfit goes" : "outfits go"} together, using ${used.size} of ${core} ${core < inAll ? "analyzed pieces" : "pieces"}.`
  return { score, why, ai: false, outfits, estimated }
}

// ——— Balance ———

// How much each category counts towards covering the closet.
const COVERAGE: Record<string, number> = { OUTERWEAR: 1, SHIRTS: 1, PANTS: 1, SHOES: 1, ACCESSORIES: 0.5 }
// A sensible share of what's worn (accessories aside) for each.
const IDEAL_SHARE: Record<string, number> = { OUTERWEAR: 0.2, SHIRTS: 0.4, PANTS: 0.25, SHOES: 0.15 }

const isWarm = (piece: RatingPiece) =>
  (piece.category === "PANTS" && piece.subcategory === "SHORTS") ||
  (piece.category === "SHIRTS" && piece.subcategory === "T-SHIRTS") ||
  (piece.category === "SHOES" && (piece.subcategory === "SANDALS" || piece.subcategory === "SLIDES"))
const isCold = (piece: RatingPiece) =>
  (piece.category === "OUTERWEAR" && piece.subcategory !== "VESTS") || (piece.category === "SHOES" && piece.subcategory === "BOOTS")

/** Whether the closet covers every category, in sensible proportions, for
 *  warm and cold weather, and for what you dress for (I DRESS FOR, the
 *  occasions its saved outfits are for). */
export function balanceOf(pieces: RatingPiece[], outfits: OutfitUse[] = [], dressFor: string[] = []): Part {
  if (pieces.length === 0) return { score: null, why: "Add pieces to see how the closet is balanced.", ai: false }
  const gaps: string[] = []

  const missing = Object.keys(COVERAGE).filter((category) => !pieces.some((piece) => piece.category === category))
  const coverage = Object.entries(COVERAGE).reduce((total, [category, weight]) => total + (missing.includes(category) ? 0 : weight), 0) / 4.5
  if (missing.length > 0) gaps.push(`No ${listed(missing.map((category) => CATEGORY_WORDS[category]))} yet`)

  const worn = pieces.filter((piece) => piece.category in IDEAL_SHARE)
  let proportions = 0
  if (worn.length > 0) {
    const share = (category: string) => inCategory(worn, category).length / worn.length
    const off = Object.entries(IDEAL_SHARE).map(([category, ideal]) => ({ category, by: share(category) - ideal }))
    proportions = clamp01(1 - 1.5 * (off.reduce((total, { by }) => total + Math.abs(by), 0) / 2))
    if (proportions < 0.7) {
      const most = off.reduce((a, b) => (Math.abs(b.by) > Math.abs(a.by) ? b : a))
      if (!missing.includes(most.category)) gaps.push(`${most.by > 0 ? "Heavy" : "Light"} on ${CATEGORY_WORDS[most.category]}`)
    }
  }

  const warm = pieces.some(isWarm)
  const cold = pieces.some(isCold)
  let weather = (warm ? 0.5 : 0) + (cold ? 0.5 : 0)
  const seasons = new Set(outfits.flatMap((outfit) => outfit.seasons ?? []).map((season) => season.toLowerCase()))
  if (seasons.size > 0) weather = (weather + Math.min(1, seasons.size / 4)) / 2
  if (!warm) gaps.push("Nothing for warm weather yet")
  else if (!cold) gaps.push("Nothing for cold weather yet")

  let needs: number | null = null
  if (dressFor.length > 0) {
    const occasions = new Set(outfits.flatMap((outfit) => outfit.occasions ?? []).map((occasion) => occasion.toLowerCase()))
    const uncovered = dressFor.filter((occasion) => !occasions.has(occasion.toLowerCase()))
    needs = (dressFor.length - uncovered.length) / dressFor.length
    if (uncovered.length > 0) gaps.push(`No saved outfit for ${listed(uncovered)} yet`)
  }

  const value =
    needs === null
      ? (0.45 * coverage + 0.25 * proportions + 0.15 * weather) / 0.85
      : 0.45 * coverage + 0.25 * proportions + 0.15 * weather + 0.15 * needs
  const why =
    gaps.length > 0
      ? `${gaps.slice(0, 2).join(". ")}.`
      : `Covers every category in good proportion${dressFor.length > 0 ? ", and what you dress for" : ""}.`
  return { score: outOf10(value), why, ai: false }
}

// ——— Piece quality and individuality ———

/** AI's read of the pieces' design, construction and condition. */
export function qualityOf(review?: Review | null): Part {
  if (review?.quality) return { score: review.quality.score, why: review.quality.why, ai: true }
  return {
    score: null,
    why: review ? "AI couldn't judge the pieces from their analyses." : "Rate your wardrobe to have AI judge each piece's design, construction and condition.",
    ai: true,
  }
}

/** AI's read of how distinctive and intentional the style is; until then,
 *  an estimate from how focused the pieces' style tags are. */
export function individualityOf(pieces: RatingPiece[], review?: Review | null): Part {
  if (review) return { score: review.individuality.score, why: review.individuality.why, ai: true }
  const tagged = pieces.filter((piece) => !isFragrance(piece) && tagsOf(piece).length > 0)
  if (tagged.length < 3) return { score: null, why: "Analyze more pieces, or rate your wardrobe, to read its style.", ai: false, estimate: true }

  const counts = new Map<string, number>()
  for (const piece of tagged) for (const tag of tagsOf(piece)) counts.set(tag, (counts.get(tag) ?? 0) + 1)
  const top = [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 2).map(([tag]) => tag)
  const focus = tagged.filter((piece) => tagsOf(piece).some((tag) => top.includes(tag))).length / tagged.length
  const names = listed(top.map(tagName))
  const why =
    focus >= 0.7
      ? `A clear thread of ${names} runs through it.`
      : focus >= 0.45
        ? `Leans ${names}, with a mix besides.`
        : "Its styles are spread across many tags."
  return { score: oneDecimal(2 + 6.5 * focus), why, ai: false, estimate: true }
}

// ——— The rating ———

// The least of the weights, out of 100, that has to be known for an overall.
const ENOUGH = 50

/** The overall rating out of 10: the known parts' weighted average, or null
 *  while too little is known to say. */
export function overallOf(parts: Record<CriterionKey, Part>): number | null {
  let total = 0
  let weights = 0
  for (const { key, weight } of CRITERIA) {
    const score = parts[key].score
    if (score === null) continue
    total += weight * score
    weights += weight
  }
  return weights < ENOUGH ? null : oneDecimal(total / weights)
}

// Under this many pieces, one more or one colour read differently can move
// the rating by a few points.
const EARLY = 10

/** What the overall is based on, said under it, and whether it's early days. */
export function basisOf(pieces: RatingPiece[], overall: number | null, review?: Review | null): { note: string; early: boolean } {
  if (pieces.length === 0) return { note: "Add pieces to rate your wardrobe", early: false }
  if (overall === null) return { note: "Not enough to rate yet", early: false }
  const read = pieces.filter((piece) => known(piece) || piece.analyzedAt !== undefined).length
  const judged = review?.quality?.rated ?? read
  const early = judged < EARLY
  const noun = judged === 1 ? "piece" : "pieces"
  if (review?.quality) return { note: `${early ? "Early estimate from" : "Based on"} ${judged} rated ${noun}`, early }
  const from = read < pieces.length ? `${read} of ${pieces.length} pieces` : `${read} ${noun}`
  return { note: `${early ? "Early estimate" : "Estimated"} from ${from}`, early }
}

export type WardrobeRating = {
  parts: Record<CriterionKey, Part>
  overall: number | null
  // How many outfits go together (VERSATILITY).
  outfits: number
}

/** All five criteria, and the overall rating. */
export function rateWardrobe(
  pieces: RatingPiece[],
  { outfits = [], dressFor = [], review = null }: { outfits?: OutfitUse[]; dressFor?: string[]; review?: Review | null } = {}
): WardrobeRating {
  const versatility = versatilityOf(pieces)
  const parts: Record<CriterionKey, Part> = {
    cohesion: cohesionOf(pieces, review),
    versatility: { score: versatility.score, why: versatility.why, ai: false },
    quality: qualityOf(review),
    balance: balanceOf(pieces, outfits, dressFor),
    individuality: individualityOf(pieces, review),
  }
  return { parts, overall: overallOf(parts), outfits: versatility.outfits }
}

// ——— Purchase cost ———

const SYMBOLS = "$€£¥₹₩"

/** What a piece's ITEM VALUE says it cost: "$437", "1,200", "€80", "$1.2k". */
export function parseValue(text: string | undefined): { amount: number; symbol: string | null } | null {
  if (!text) return null
  const match = new RegExp(`([${SYMBOLS}])?\\s*(\\d[\\d,]*(?:\\.\\d+)?)\\s*(k(?![a-z]))?`, "i").exec(text)
  if (!match) return null
  const amount = parseFloat(match[2].replace(/,/g, "")) * (match[3] ? 1000 : 1)
  if (!Number.isFinite(amount)) return null
  const symbol = match[1] ?? (new RegExp(`[${SYMBOLS}]`).exec(text)?.[0] ?? null)
  return { amount, symbol }
}

/** What the pieces with a value cost, all together, in the symbol most of
 *  them are written in. */
export function purchaseCost(pieces: RatingPiece[]): { total: number; symbol: string; counted: number; of: number } {
  let total = 0
  let counted = 0
  const symbols = new Map<string, number>()
  for (const piece of pieces) {
    const value = parseValue(piece.itemValue)
    if (!value) continue
    total += value.amount
    counted++
    if (value.symbol) symbols.set(value.symbol, (symbols.get(value.symbol) ?? 0) + 1)
  }
  const symbol = [...symbols.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? "$"
  return { total, symbol, counted, of: pieces.length }
}

/** The pieces with a price, most expensive first (of two the same, the one
 *  in the closet longest), with what each cost. */
export function byPrice<T extends RatingPiece>(pieces: T[]): { piece: T; amount: number; symbol: string | null }[] {
  return pieces
    .flatMap((piece) => {
      const value = parseValue(piece.itemValue)
      return value ? [{ piece, amount: value.amount, symbol: value.symbol }] : []
    })
    .sort((a, b) => b.amount - a.amount || (a.piece.createdAt ?? 0) - (b.piece.createdAt ?? 0))
}

/** What each category's priced pieces cost all together, how many have a
 *  price, and their average, in the closet's order. */
export function priceByCategory(
  pieces: RatingPiece[],
  categories: readonly string[]
): { category: string; total: number; priced: number; average: number }[] {
  return categories.map((category) => {
    const amounts = inCategory(pieces, category).flatMap((piece) => {
      const value = parseValue(piece.itemValue)
      return value ? [value.amount] : []
    })
    const total = amounts.reduce((sum, amount) => sum + amount, 0)
    return { category, total, priced: amounts.length, average: amounts.length > 0 ? total / amounts.length : 0 }
  })
}

/** An amount as the page shows it: "$2,480". */
export function moneyText(amount: number, symbol: string): string {
  return `${symbol}${Math.round(amount).toLocaleString("en-US")}`
}

/** A price as typed into ADD PRICES, as it's kept: a bare number gets the
 *  closet's symbol ("1200" is "$1,200"); anything else stays as written. */
export function priceText(typed: string, symbol: string): string {
  const text = typed.replace(/\s+/g, " ").trim()
  if (!/^\d[\d,]*(\.\d+)?$/.test(text)) return text
  const amount = parseFloat(text.replace(/,/g, ""))
  if (!Number.isFinite(amount)) return text
  const cents = amount % 1 !== 0
  return `${symbol}${amount.toLocaleString("en-US", { minimumFractionDigits: cents ? 2 : 0, maximumFractionDigits: 2 })}`
}

// ——— Wear ———

const wearsOf = (piece: RatingPiece) => piece.timesWorn ?? 0

/** How many pieces have been worn at all. */
export function utilization(pieces: RatingPiece[]): { worn: number; of: number; percent: number } {
  const worn = pieces.filter((piece) => wearsOf(piece) > 0).length
  return { worn, of: pieces.length, percent: pieces.length === 0 ? 0 : Math.round((worn / pieces.length) * 100) }
}

/** The most worn pieces, in one category or all ("ALL"): ones worn at all. */
export function mostWorn<T extends RatingPiece>(pieces: T[], category: string, count: number): T[] {
  return pieces
    .filter((piece) => wearsOf(piece) > 0 && (category === "ALL" || piece.category === category))
    .sort((a, b) => wearsOf(b) - wearsOf(a) || (a.createdAt ?? 0) - (b.createdAt ?? 0))
    .slice(0, count)
}

/** The least worn pieces: fewest wears first, and of those, the ones in the
 *  closet longest. */
export function leastWorn<T extends RatingPiece>(pieces: T[], count: number): T[] {
  return [...pieces].sort((a, b) => wearsOf(a) - wearsOf(b) || (a.createdAt ?? 0) - (b.createdAt ?? 0)).slice(0, count)
}

/** How many pieces each category has, in the closet's order. */
export function breakdown(pieces: RatingPiece[], categories: readonly string[]): { category: string; count: number }[] {
  return categories.map((category) => ({ category, count: inCategory(pieces, category).length }))
}
