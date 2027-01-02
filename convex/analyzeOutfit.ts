"use node"

import { internalAction, type ActionCtx } from "./_generated/server"
import { v } from "convex/values"
import { internal } from "./_generated/api"
import type { Id } from "./_generated/dataModel"
import { messageOf, spendAi } from "./aiBudget"
import { claudeFailure } from "./claudeFailure"
import { OUTFIT_OCCASIONS, OUTFIT_SEASONS, OUTFIT_TAGS } from "./outfitTags"

// Rating an outfit is a matter of taste across several photos at once, which
// is where a bigger model earns its keep, and outfits are rated far less often
// than pieces are analyzed. So this uses Sonnet, not the Haiku that reads a
// single piece (convex/analyze.ts): $2 / $10 per million tokens in and out
// against Haiku 4.5's $1 / $5, so a few cents an outfit. Its name by itself
// (nameIt) is under half a cent of that.
const MODEL = "claude-sonnet-5-5"

// The most of an answer there's room for. What the model thinks to itself
// before it answers counts too, and an answer that's cut off is asked for all
// over again.
const MAX_TOKENS = 8000

// Tries at a reply that checks out (see readReply) before giving up.
const MAX_ATTEMPTS = 3

// What an outfit is rated on: seven criteria, weighted, each scored 1-10 by
// the model with its reason. The overall rating is their weighted average,
// worked out here rather than left to the model, so it always agrees with
// them. The app shows three scores (COHESION, SILHOUETTE, STYLE), each the
// weighted average of the criteria it gathers ("shows").
export const CRITERIA = [
  { key: "silhouette", label: "SILHOUETTE AND PROPORTIONS", weight: 25, shows: "silhouette" },
  { key: "color", label: "COLOR COORDINATION", weight: 20, shows: "cohesion" },
  { key: "aesthetic", label: "OVERALL AESTHETIC COHESION", weight: 20, shows: "style" },
  { key: "balance", label: "VISUAL BALANCE AND HIERARCHY", weight: 15, shows: "style" },
  { key: "texture", label: "TEXTURE AND MATERIAL COORDINATION", weight: 10, shows: "cohesion" },
  { key: "footwear", label: "FOOTWEAR INTEGRATION", weight: 5, shows: "silhouette" },
  { key: "finishing", label: "ACCESSORIES AND FINISHING DETAILS", weight: 5, shows: "style" },
] as const
export type CriterionKey = (typeof CRITERIA)[number]["key"]

// The three the app shows.
const SCORE_KEYS = ["cohesion", "silhouette", "style"] as const
type ScoreKey = (typeof SCORE_KEYS)[number]

const oneDecimal = (value: number) => Math.round(value * 10) / 10

/** The overall rating: the criteria's weighted average, to one decimal place. */
export function overallOf(criteria: Record<CriterionKey, number>): number {
  return oneDecimal(CRITERIA.reduce((total, { key, weight }) => total + weight * criteria[key], 0) / 100)
}

/** The three scores the app shows, each its criteria's weighted average. */
export function shownScores(criteria: Record<CriterionKey, number>): Record<ScoreKey, number> {
  const scores = {} as Record<ScoreKey, number>
  for (const shown of SCORE_KEYS) {
    const parts = CRITERIA.filter((criterion) => criterion.shows === shown)
    const weights = parts.reduce((total, { weight }) => total + weight, 0)
    scores[shown] = oneDecimal(parts.reduce((total, { key, weight }) => total + weight * criteria[key], 0) / weights)
  }
  return scores
}

// The aesthetic it's filed under. The outfits page filters by these.
const KINDS = [
  "minimal",
  "streetwear",
  "workwear",
  "utilitarian",
  "technical",
  "casual",
  "tailored",
  "rugged",
  "avant-garde",
  "sporty",
  "vintage",
  "contemporary",
]

// The outfit page's SEASON, OCCASION and STYLE, picked from these.
const SEASONS = OUTFIT_SEASONS
const OCCASIONS = OUTFIT_OCCASIONS
const STYLES = [
  "Minimal",
  "Utility",
  "Streetwear",
  "Workwear",
  "Technical",
  "Casual",
  "Smart Casual",
  "Tailored",
  "Classic",
  "Rugged",
  "Relaxed",
  "Sporty",
  "Preppy",
  "Vintage",
  "Avant-garde",
  "Contemporary",
]

// What the model is told to judge by. The governing idea: judge each garment
// by what it contributes to the complete styled outfit, not by what it is on
// its own; and judge how well the outfit achieves the look it's going for,
// not how expensive, complicated, trendy or unusual it is.
export const OUTFIT_RATING_GUIDE = `OUTFIT RATING
You are a fashion stylist evaluating one outfit, made of the pieces in the photos and descriptions above. Evaluate garments according to what they contribute to the complete styled outfit, not simply what they are as individual pieces. Judge how successfully the outfit achieves its intended visual composition, not how expensive, complicated, trendy or unconventional it is. Be professional, direct and fashion-informed: no inflated praise to please, and no manufactured criticism to seem rigorous.

==================================================
1. THE CRITERIA
==================================================
Score each of these from 1 to 10 (one decimal place allowed), writing the reason first:
- silhouette: SILHOUETTE AND PROPORTIONS (25% of the overall)
- color: COLOR COORDINATION (20%)
- aesthetic: OVERALL AESTHETIC COHESION (20%)
- balance: VISUAL BALANCE AND HIERARCHY (15%)
- texture: TEXTURE AND MATERIAL COORDINATION (10%)
- footwear: FOOTWEAR INTEGRATION (5%)
- finishing: ACCESSORIES AND FINISHING DETAILS (5%)
The overall rating is their weighted average, worked out from your scores, so score each criterion on its own terms. Don't deduct for the same underlying issue under several criteria unless it genuinely affects each of them. Originality, complexity, brand prestige, price and current popularity don't count toward any score.

==================================================
2. THE SCALE
==================================================
Use the whole scale, the same way every time:
10: exceptional, virtually nothing meaningful to improve.
9-9.9: excellent, highly considered and strongly executed.
8-8.9: very good, strong cohesion with minor limitations.
7-7.9: good, with noticeable opportunities to improve.
6-6.9: decent, with identifiable styling problems.
5-5.9: average, neither particularly strong nor weak.
4-4.9: below average, several composition problems.
3-3.9: poor coordination or significant proportional problems.
2-2.9: very poorly executed.
1-1.9: fundamentally unsuccessful.
A simple, familiar, well-executed outfit can score above 9. Reserve the highest scores for outfits whose silhouette, proportions, color, texture, balance and aesthetic relate especially well; never require an outfit to be experimental, unique, expensive or complex to score highly.

==================================================
3. GARMENT ROLES AND LAYERING
==================================================
Before scoring, work out each garment's role: base layer, intermediate layer, primary visible layer, outermost layer, lower-body garment, footwear, accessory, fragrance (a garment can have more than one). Judge each by its contribution to the whole, and let a characteristic matter as much as its layer position and visibility make it matter. Upper-body garments don't share silhouette influence equally: the outermost layer usually sets the shoulder shape, torso width and structure; an intermediate layer shapes upper-body volume, the hood, the neckline, the hems and the drape; a base layer has little influence on the silhouette unless its length, thickness or fit noticeably changes the layers above. These relationships depend on the outfit (an open jacket can make the layer beneath the dominant element), so don't apply fixed percentages.

A T-shirt (or button-up, long sleeve, sweater or hoodie) worn as the main upper-body garment is judged on its full silhouette: shoulders, sleeves, body width, length, neckline, cropping, drape, relationship to the pants, overall volume. Worn under other layers, judge it mainly on what still shows and matters: the visible neckline and hem, color contrast, length against the layers above, layering compatibility, the visual separation it adds, and any effect on how the outer layers fit. Give little weight to what's concealed: its shoulder construction, sleeve width and length, standalone torso shape, hidden graphics. Don't penalize a layered base for being oversized, boxy, cropped, fitted or drop-shouldered unless that meaningfully changes the outfit. An oversized tee under an oversized hoodie doesn't automatically mean excess bulk.

==================================================
4. WHAT TO ASSUME ABOUT HOW IT'S WORN
==================================================
Unless told otherwise, every piece chosen is intended to be part of the look and to contribute to it. A T-shirt can show at the neckline, at the hem and through open outerwear; a zip-up hoodie can be worn partly or fully open; a jacket can be worn open; a collar can show above a sweater; a hood can sit outside a jacket; inner layers show more when the outerwear comes off. A small strip of a contrasting layer can matter a great deal. Never assume a piece is hidden just because something is worn over it, or that outerwear is fully closed, and never dismiss a base layer as unnecessary because most of it is covered. When the arrangement is unknown, judge a reasonable, intentional one; if different arrangements would change the rating meaningfully, say which works best and why. Don't state exact measurements, amounts of visible fabric or closure positions as facts.

==================================================
5. CONFIRMED VERSUS POTENTIAL ISSUES
==================================================
These are photos of the pieces on their own, not of a person wearing them. You can't know exactly how they fit, whether layers bunch up, how much of an inner layer shows, whether the pants cover the shoes, whether something is too long or wide on the wearer, whether a jacket restricts movement, or the exact fabric or measurements unless given. Say such things conditionally, and deduct far less for a potential problem than for one that's plain from the pieces themselves.
Not "The hoodie makes the torso excessively bulky" but "a boxy hoodie under a roomy jacket may create excess upper-body volume if the layers don't sit together naturally".
Not "The white T-shirt is hidden and contributes nothing" but "the white T-shirt can add contrast at the neckline, hem or through the open layers".
Not "The baggy pants swallow the shoes" but "the wide opening may cover the shoes if the pants are long or heavily stacked".
Rate the intended composition when the actual fit can't be seen. Use the descriptions given with the photos (silhouette, material, colors) where they help.

==================================================
6. SILHOUETTE AND PROPORTIONS
==================================================
Judge the relationships: upper against lower-body volume; width against length; shoulder shape; outerwear length against the layers beneath; pant width against the footwear's size and weight; how the layers' thickness is distributed; waist definition; vertical proportions; structured against relaxed pieces; cropping, stacking, draping and pooling; where the visual weight sits. Oversized, baggy, cropped, wide-leg and boxy shapes aren't problems in themselves: ask whether the volume looks intentional and balanced for the aesthetic. Wide on top and wide below can work when lengths, structure and footwear balance it. There is no universal rule that an oversized top needs slim pants or baggy pants need a fitted top.
Layering bulk isn't decided by counting layers or oversized pieces: three upper-body layers aren't worse than two in themselves. Weigh whether the layers are likely to distort or restrict the outerwear, pile up fabric, unbalance upper and lower body, look cluttered or unintentional, or relate badly in length, against what they add: color separation, tonal transitions, texture contrast, depth, neckline and hem definition, silhouette control, warmth, and options when the outerwear comes off. A substantial hoodie under a roomy jacket can be a deliberate layered streetwear silhouette. There's no separate penalty for concealed garments, multiple layers or oversized base layers.

==================================================
7. COLOR COORDINATION
==================================================
Use hue, value, saturation, temperature, contrast, how color is distributed and repeated, tonal transitions and the visual hierarchy color creates. Weigh each color by how prominent it is and where it sits, not by counting colors. Monochrome and neutral outfits aren't worse for lacking variety: black, charcoal and gray can coordinate excellently through tonal separation, texture and value. Adding a color doesn't automatically improve anything, and low contrast can be exactly right for a tonal look. Small visible amounts of an inner layer (white, cream, gray at the neckline or hem) can give meaningful contrast without dominating.

==================================================
8. OVERALL AESTHETIC COHESION
==================================================
First identify the aesthetic the outfit is going for (minimalism, streetwear, utility, workwear, grunge, contemporary, relaxed tailoring, athleisure, vintage sportswear, elevated casual, technical streetwear, experimental, loungewear...), then judge how well the pieces communicate it, not against one universal standard. Don't penalize streetwear for being informal, minimalism for being restrained, loungewear for being relaxed, experimental fashion for being unconventional, workwear for being rugged or tailoring for being understated. Contrasting aesthetics can be combined on purpose and succeed (a refined knit with nylon pants and athletic shoes can be a strong contemporary outfit): don't confuse aesthetic contrast with inconsistency; ask whether it looks intentional, balanced and coherent. A familiar formula can be exceptionally well executed, and familiarity is not a flaw: originality may be described, but it lowers a score only when an outfit is plainly trying and failing to be experimental or distinctive. Common combinations, neutral colors, basic tees, minimal accessories, recognizable streetwear silhouettes, conventional footwear and wardrobe staples are never faults in themselves. Tell a simple outfit (which can be very intentional through proportion, material, fit and color) from an underdeveloped one.

==================================================
9. VISUAL BALANCE AND HIERARCHY
==================================================
Work out where attention goes: which piece is seen first, where the strongest contrast is, how volume is distributed, which pieces lead and which support, and the pull of statement pieces, textures, graphics, footwear and accessories. An outfit doesn't need a statement piece to be balanced; a simple one can succeed through restraint, strong proportions and a consistent hierarchy. When there is a statement piece, judge whether the rest supports it or competes. Don't recommend extra focal points just because an outfit is understated.

==================================================
10. TEXTURE AND MATERIALS
==================================================
Judge how the visible materials (denim, cotton, fleece, knit, crochet, nylon, leather, suede, corduroy, canvas, wool, technical fabrics) interact. Both contrast and consistency can work: structured denim can balance soft fleece, smooth nylon can offset a textured knit, suede can warm a neutral outfit, leather shoes can ground softer pieces, all-matte materials can make a cohesive understated look. More variety isn't automatically better. Don't invent fabric compositions or technical properties from appearance alone; weigh textures by how visible they are.

==================================================
11. FOOTWEAR INTEGRATION
==================================================
Judge the shoes by their relationship to the whole: pant width and opening, the shoes' width, height, sole thickness, visual weight, color, material and aesthetic, the intended stacking or drape, and the upper body's volume. Substantial footwear can balance wide pants and big outerwear; streamlined footwear can keep an outfit from feeling heavy. Don't recommend chunky shoes for every baggy outfit: judge whether these support this silhouette and aesthetic.

==================================================
12. ACCESSORIES AND FINISHING DETAILS
==================================================
Judge whether accessories (necklaces, bracelets, rings, hats, scarves, belts, bags, sunglasses) improve the composition, give a useful focal point, or compete. An outfit with no accessories is not penalized, and can score full marks here when nothing would improve it. Weigh accessories by visibility: a necklace hidden under a hoodie isn't a major element; a silver chain against a plain black sweater can be. Recommend one only for a clear visual purpose.

==================================================
13. FRAGRANCE
==================================================
A fragrance is judged by its SCENT, never its bottle: it isn't in the photos, and its bottle's look, color and shape mean nothing here. It never raises or lowers any score, and an outfit without one is not penalized. When there is one, weigh its character (its notes, family, weight, and when it's best worn) into "whenToWear", the one answer on when and where to wear the whole outfit: a heavy, warm evening scent pulls it toward cool evenings out, a light fresh one toward warm days. Don't write about the fragrance on its own. Use only the scent information given: if none is given, leave the scent out of it rather than inventing one.

==================================================
14. OCCASION, SEASON AND PRACTICALITY
==================================================
Say when and where it works: temperature, season, indoors or out, day or evening, activity, comfort, formality, social context, layering flexibility; occasions like everyday wear, classes, studying, casual outings, shopping, dinner, dates, church, concerts, travel, the gym, outdoor activities, gatherings. Never lower a score because the outfit wouldn't suit an unrelated occasion (relaxed streetwear isn't worse for being wrong at a formal event). Avoid precise temperatures when insulation and materials aren't known.

==================================================
15. STRENGTHS, WEAKNESSES AND SUGGESTIONS
==================================================
Be specific, never generic. Each strength says what works, why, and how it serves the whole. Each weakness says what the issue is, why it matters, how much, and whether it depends on the actual fit or how it's worn. Each suggestion says what to change, why it helps, the problem it solves and the tradeoff it brings, and is marked as necessary or an optional alternative when that isn't obvious. Try styling changes before replacing pieces: opening or closing the outerwear, partly unzipping the hoodie, showing more or less of an inner layer, tucking or untucking, moving the hood, changing how the pants stack, removing an accessory, adjusting a sleeve or hem. Don't manufacture weaknesses or changes to fill a list: if there are no significant weaknesses, give one item that says so; if the outfit is already at its best, the suggestion is to keep it as it is. A change that alters the outfit's character isn't automatically an improvement, and don't suggest more layers, colors, accessories or statement pieces just to make an outfit more interesting.

==================================================
16. CONSISTENCY
==================================================
Apply the same criteria, weights, scale and assumptions to every outfit, so the same outfit always gets substantially the same scores, and a small change to an outfit moves its scores only as much as the change matters. Don't favor expensive brands, designer pieces or any particular aesthetic. Keep the words and the numbers consistent: don't call an outfit excellent and score it average without saying why. Keep these qualities distinct: cohesive, balanced, visually interesting, fashion-forward, practical, original, refined, relaxed, experimental; an outfit can be cohesive without being original, or simple without being dull.`

export const REPLY_SHAPE = `Respond with ONLY valid JSON, no other text, in exactly this shape:

{
  "aesthetic": "the aesthetic the outfit is going for, in a few words",
  "roles": ["each piece, its role (base layer, outermost layer, lower-body garment...), and what it contributes"],
  "criteria": {
${CRITERIA.map(({ key, label }) => `    "${key}": { "why": "one or two sentences on its ${label.toLowerCase()}", "score": 7.5 }`).join(",\n")}
  },
  "notes": {
    "cohesion": "one or two sentences for the app's COHESION: its color and texture coordination",
    "silhouette": "one or two sentences for the app's SILHOUETTE: its proportions, layering and footwear",
    "style": "one or two sentences for the app's STYLE: its aesthetic cohesion, visual balance and finishing"
  },
  "kind": "${KINDS.join(" | ")}",
  "strengths": ["what works, why, and how it serves the whole"],
  "weaknesses": ["the issue, why it matters, how much, and whether it depends on fit or styling"],
  "suggestions": ["what to change, why, the problem it solves, and the tradeoff"],
  "whenToWear": "one or two sentences on the best occasion or setting for it, with its fragrance's scent weighed in when it has one",
  "seasons": ["the seasons it suits best, from: ${SEASONS.join(", ")}"],
  "occasions": ["the occasions it suits best, from: ${OCCASIONS.join(", ")}"],
  "styles": ["its style, from: ${STYLES.join(", ")}"],
  "tags": ["the tags someone would file it under, from: ${OUTFIT_TAGS.join(", ")}"],
  "name": "a short, catchy 2-4 word name for the outfit",
  "description": "one sentence on the overall look",
  "vibe": "one or two sentences on the impression it gives of the person wearing it: what it says about them",
  "vibes": ["a few words or short phrases for that impression"]
}

Write "aesthetic" and "roles" first and judge from them. Write each criterion's "why" before its "score", and let the score follow from it: a number from 1 to 10, with at most one decimal place. The three "notes" summarize the criteria behind each of the app's scores and agree with them. "kind" is exactly one of the listed words. "strengths" has 2-3 items; "weaknesses" 1-3 (one saying there are none of significance, if so); "suggestions" 1-3, most useful first (one saying to keep it as it is, if so). "vibe" and "vibes" are about the wearer as the outfit presents them (laid-back, put-together, creative, low-key, confident...), kind and specific to this outfit, never about their body or looks; "vibes" has 3-4 items of one to three words each, in lowercase. "seasons" has 1-3 and "occasions" and "styles" 1-2 each, best first, each spelled exactly as in its list; only what it genuinely suits best, not everything it could be worn for. "tags" has 1-3 from its list, best first, spelled exactly as listed: only the ones that clearly describe it.`

type Reading = {
  criteria: Record<CriterionKey, number>
  criteriaNotes: Record<CriterionKey, string>
  scoreNotes: Record<ScoreKey, string>
  kind: string
  strengths: string[]
  weaknesses: string[]
  suggestions: string[]
  whenToWear: string
  seasons: string[]
  occasions: string[]
  styles: string[]
  tags: string[]
  name: string
  description: string
  vibe: string
  vibes: string[]
}

// What's saved when the reply finds nothing significant to fault.
export const NO_WEAKNESSES = "No significant weaknesses."

// The reply, checked: what's to be saved, or what's wrong with it, to ask
// again with. Every criterion has a score from 1 to 10 and its reason, each
// of the three notes is there, and the kind is one the outfits page can
// filter by. A fragrance has no answer of its own: it's weighed into
// whenToWear.
export function readReply(candidate: unknown): { reading: Reading } | { problems: string[] } {
  const reply = (candidate ?? {}) as Record<string, unknown>
  const problems: string[] = []
  const text = (value: unknown) => (typeof value === "string" ? value.replace(/\s+/g, " ").trim() : "")
  const list = (value: unknown, most: number) => (Array.isArray(value) ? value.map(text).filter(Boolean).slice(0, most) : [])

  const given = (reply.criteria ?? {}) as Record<string, { score?: unknown; why?: unknown } | undefined>
  const criteria = {} as Record<CriterionKey, number>
  const criteriaNotes = {} as Record<CriterionKey, string>
  for (const { key } of CRITERIA) {
    const part = given[key] ?? {}
    const score = typeof part.score === "string" ? Number(part.score) : part.score
    if (typeof score !== "number" || !Number.isFinite(score) || score < 1 || score > 10) {
      problems.push(`"criteria.${key}.score" must be a number from 1 to 10`)
    } else {
      criteria[key] = oneDecimal(score)
    }
    criteriaNotes[key] = text(part.why)
    if (criteriaNotes[key].length < 15) problems.push(`"criteria.${key}.why" was missing or too short: say why the score is what it is`)
  }

  const notesGiven = (reply.notes ?? {}) as Record<string, unknown>
  const scoreNotes = {} as Record<ScoreKey, string>
  for (const key of SCORE_KEYS) {
    scoreNotes[key] = text(notesGiven[key])
    if (scoreNotes[key].length < 15) problems.push(`"notes.${key}" was missing or too short`)
  }

  const kind = text(reply.kind).toLowerCase()
  if (!KINDS.includes(kind)) problems.push(`"kind" must be exactly one of: ${KINDS.join(", ")}`)

  const strengths = list(reply.strengths, 3)
  // None of significance is an answer, said as such.
  const weaknesses = list(reply.weaknesses, 3)
  const suggestions = list(reply.suggestions, 3)
  if (strengths.length === 0) problems.push(`"strengths" was empty`)
  if (suggestions.length === 0) problems.push(`"suggestions" was empty: if the outfit is at its best, say to keep it as it is`)

  // Each kept only as spelled in its list, in the order given.
  const pick = (value: unknown, options: string[], most: number) =>
    list(value, 10)
      .flatMap((entry) => options.find((option) => option.toLowerCase() === entry.toLowerCase()) ?? [])
      .filter((entry, i, all) => all.indexOf(entry) === i)
      .slice(0, most)
  const seasons = pick(reply.seasons, SEASONS, 3)
  const occasions = pick(reply.occasions, OCCASIONS, 2)
  const styles = pick(reply.styles, STYLES, 2)
  if (seasons.length === 0) problems.push(`"seasons" must have at least one of: ${SEASONS.join(", ")}`)
  if (occasions.length === 0) problems.push(`"occasions" must have at least one of: ${OCCASIONS.join(", ")}`)
  if (styles.length === 0) problems.push(`"styles" must have at least one of: ${STYLES.join(", ")}`)
  // Kept lowercase, as every tag is (convex/outfits.ts setTags).
  const tags = pick(reply.tags, OUTFIT_TAGS, 3).map((tag) => tag.toLowerCase())
  if (tags.length === 0) problems.push(`"tags" must have at least one of: ${OUTFIT_TAGS.join(", ")}`)

  const whenToWear = text(reply.whenToWear)
  const name = text(reply.name).slice(0, 60)
  const description = text(reply.description)
  for (const [field, value] of [["whenToWear", whenToWear], ["name", name], ["description", description]]) {
    if (!value) problems.push(`"${field}" was empty`)
  }
  // The impression it gives of whoever wears it, for OVERVIEW.
  const vibe = text(reply.vibe)
  if (vibe.length < 15) problems.push(`"vibe" was missing or too short: say what impression it gives of the person wearing it`)
  const vibes = list(reply.vibes, 4)
    .map((entry) => entry.toLowerCase().slice(0, 30))
    .filter((entry, i, all) => all.indexOf(entry) === i)
  if (vibes.length < 2) problems.push(`"vibes" needs 3-4 short words or phrases for that impression`)

  if (problems.length > 0) return { problems }
  return {
    reading: {
      criteria,
      criteriaNotes,
      scoreNotes,
      kind,
      strengths,
      weaknesses: weaknesses.length > 0 ? weaknesses : [NO_WEAKNESSES],
      suggestions,
      whenToWear,
      seasons,
      occasions,
      styles,
      tags,
      name,
      description,
      vibe,
      vibes,
    },
  }
}

type AiPiece = {
  slot: string
  category: string
  subcategory?: string
  name?: string
  colors: string[]
  silhouette?: string
  material?: string
  description?: string
  beltLoops?: boolean
  fragranceNotes?: { top: string[]; middle: string[]; base: string[] }
  longevity?: string
  projection?: string
  whenToApply?: { timeOfDay: string[]; season: string[]; temperature: string[]; setting: string[]; outfit: string[] }
}

export const isFragrance = (piece: { category: string; subcategory?: string }) =>
  piece.category === "ACCESSORIES" && piece.subcategory === "FRAGRANCES"

/** What a piece is in the outfit, for the text after its photo. */
export function pieceLabel(piece: AiPiece, all: AiPiece[]): string {
  const has = (slot: string) => all.some((other) => other.slot === slot)
  const outerwear = has("OUTERWEAR 1") || has("OUTERWEAR 2")
  const role =
    piece.slot === "SHIRT"
      ? has("LONG SLEEVE")
        ? `shirt, worn over the long sleeve${outerwear ? " and under the outerwear" : ", the main upper-body garment"}`
        : outerwear
          ? "shirt, the base layer worn under the outerwear"
          : "shirt, the main upper-body garment"
      : piece.slot === "LONG SLEEVE"
        ? "base layer, worn under the shirt on purpose: what shows of it is its sleeves, and its collar or hem"
      : piece.slot === "OUTERWEAR 1"
        ? has("OUTERWEAR 2")
          ? "intermediate layer, worn over the shirt and under the outer layer"
          : "outerwear, the outermost layer, worn over the shirt"
        : piece.slot === "OUTERWEAR 2"
          ? "outermost layer"
          : piece.slot === "PANTS"
            ? "pants"
            : piece.slot === "FOOTWEAR"
              ? "footwear"
              : `accessory${piece.subcategory ? ` (${piece.subcategory.toLowerCase()})` : ""}`
  const facts = [
    piece.name && `"${piece.name}"`,
    piece.subcategory && piece.slot !== "ACCESSORY" && piece.subcategory.toLowerCase(),
    piece.colors.length > 0 && `colors: ${piece.colors.join(", ").toLowerCase()}`,
    piece.silhouette && `silhouette: ${piece.silhouette}`,
    piece.material && `material: ${piece.material}`,
    piece.slot === "PANTS" && piece.beltLoops === false && "no belt loops (a drawstring or elastic waist)",
  ].filter(Boolean)
  return `The image above is the ${role}${facts.length > 0 ? `: ${facts.join(" · ")}` : ""}.`
}

/** A fragrance, described by its scent alone: it's not shown. */
export function fragranceText(piece: AiPiece): string {
  const notes = piece.fragranceNotes
  const when = piece.whenToApply
  const facts = [
    piece.description && `Its scent: ${piece.description}`,
    notes && `Notes: top ${notes.top.join(", ")}; heart ${notes.middle.join(", ")}; base ${notes.base.join(", ")}.`,
    (piece.longevity || piece.projection) &&
      `${[piece.longevity && `Lasts ${piece.longevity.toLowerCase()}`, piece.projection && `projection ${piece.projection.toLowerCase()}`].filter(Boolean).join(", ")}.`,
    when &&
      `Best worn: ${[when.timeOfDay, when.season, when.temperature, when.setting, when.outfit]
        .map((options) => options.join(", ").toLowerCase())
        .filter(Boolean)
        .join("; ")}.`,
  ].filter(Boolean)
  return `The outfit also has a fragrance${piece.name ? `, "${piece.name}"` : ""}. It isn't in the photos, and only its scent matters, never its bottle: weigh it into "whenToWear". ${
    facts.length > 0 ? facts.join(" ") : "Its scent isn't known: leave it out rather than guessing at one."
  }`
}

/** For an outfit without a shirt, pants or footwear, which it can be saved without: that they're not a fault. */
export function leftOutText(pieces: { slot: string }[]): string | null {
  const has = (slot: string) => pieces.some((piece) => piece.slot === slot)
  const out = [!has("SHIRT") && "shirt", !has("PANTS") && "pants", !has("FOOTWEAR") && "footwear"].filter((name) => name !== false)
  if (out.length === 0) return null
  return `This outfit was saved on purpose without ${out.length === 1 ? out[0] : `${out.slice(0, -1).join(", ")} or ${out.at(-1)}`}. Judge only the pieces there are: don't lower a score, or name a weakness, for what was left out, and don't guess at what it might be.`
}

// Rates an outfit as soon as it's saved, and again when its page asks
// (outfits.createOutfit, outfits.requestAnalysis). It runs on its own, so
// what goes wrong is saved on the outfit for its page to show, rather than
// thrown at nobody.
export const analyzeOutfit = internalAction({
  args: { id: v.id("outfits") },
  returns: v.null(),
  handler: async (ctx, args): Promise<null> => {
    try {
      await rate(ctx, args.id)
    } catch (error) {
      console.error(error)
      await ctx.runMutation(internal.outfits.analysisFailed, { id: args.id, error: messageOf(error) })
    }
    return null
  },
})

async function photoOf(url: string) {
  const response = await fetch(url)
  const contentType = response.headers.get("content-type") || "image/png"
  return { type: "image", source: { type: "base64", media_type: contentType, data: Buffer.from(await response.arrayBuffer()).toString("base64") } }
}

const NAME_IT = `These are the pieces of one outfit. Give it a name: short and catchy, 2-4 words, in title case, for the look as a whole rather than a list of what's in it.

Respond with ONLY the name: no quotation marks, no punctuation after it, and no other text.`
const NAMED_WITHIN_MS = 20_000

/** The name in a reply, or null if it isn't one. */
export function readName(reply: string): string | null {
  const name = reply.trim().replace(/^["'\u201c\u2018*]+|["'\u201d\u2019*.]+$/g, "").trim()
  const words = name.split(/\s+/).length
  return name && !name.includes("\n") && name.length <= 60 && words <= 6 ? name : null
}

// Its name, which is all its card on the outfits page waits for, asked for on
// its own beside the rating: that weighs up every piece and writes a page, and
// this is a few words, so it's here in a fraction of the time. It goes by the
// pieces' small photos (app/smallPhotos.ts), and by what they're known to be.
// If it doesn't work out, the name comes with the rating.
async function nameIt(ctx: ActionCtx, apiKey: string, id: Id<"outfits">, outfit: { of: string; pieces: (AiPiece & { frontSmallUrl: string | null })[] }): Promise<void> {
  try {
    const seen = outfit.pieces.filter((piece) => !isFragrance(piece))
    if (seen.length === 0) return
    const content = await Promise.all(
      seen.map(async (piece) => {
        const label = { type: "text", text: pieceLabel(piece, outfit.pieces) }
        return piece.frontSmallUrl ? [await photoOf(piece.frontSmallUrl), label] : [{ ...label, text: label.text.replace("The image above is", "One piece is") }]
      })
    )
    const ask = (how: object) =>
      fetch("https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: { "x-api-key": apiKey, "anthropic-version": "2023-06-01", "content-type": "application/json" },
        body: JSON.stringify({ model: MODEL, ...how, messages: [{ role: "user", content: [...content.flat(), { type: "text", text: NAME_IT }] }] }),
        signal: AbortSignal.timeout(NAMED_WITHIN_MS),
      })
    // Straight to the answer: this model's way of saying not to think about it
    // first. Others refuse it (HTTP 400), and are asked as they come.
    let response = await ask({ max_tokens: 200, thinking: { type: "between_tools" } })
    if (response.status === 400) response = await ask({ max_tokens: 2000 })
    if (!response.ok) throw await claudeFailure(response)
    const data = await response.json()
    const blocks: { type?: unknown; text?: unknown }[] = Array.isArray(data?.content) ? data.content : []
    const name = readName(blocks.map((block) => (block.type === "text" && typeof block.text === "string" ? block.text : "")).join(""))
    if (name) await ctx.runMutation(internal.outfits.saveEarlyName, { id, of: outfit.of, name })
  } catch (error) {
    console.warn("The outfit's name will come with its rating:", error)
  }
}

// What there is to say of it, and its scores.
async function readIt(apiKey: string, pieces: (AiPiece & { frontImageUrl: string | null })[]): Promise<Reading> {
  // Each piece's photo, with what it is in the outfit (its layer, and what
  // its analysis says of it). A fragrance is its scent, in words: its
  // bottle isn't sent, since its look has nothing to do with the outfit.
  const shown = pieces.filter((piece) => !isFragrance(piece) && piece.frontImageUrl)
  const photos: unknown[] = (
    await Promise.all(shown.map(async (piece) => [await photoOf(piece.frontImageUrl!), { type: "text", text: pieceLabel(piece, pieces) }]))
  ).flat()
  const fragrances = pieces.filter(isFragrance)
  for (const fragrance of fragrances) photos.push({ type: "text", text: fragranceText(fragrance) })
  const leftOut = leftOutText(pieces)
  if (leftOut) photos.push({ type: "text", text: leftOut })

  let reading: Reading | null = null
  let correction = ""
  let lastProblems = ""
  for (let attempt = 1; attempt <= MAX_ATTEMPTS && !reading; attempt++) {
    const response = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "x-api-key": apiKey,
        "anthropic-version": "2023-06-01",
        "content-type": "application/json",
      },
      body: JSON.stringify({
        model: MODEL,
        max_tokens: MAX_TOKENS,
        // No `temperature`: this model refuses it ("`temperature` is
        // deprecated for this model", HTTP 400). What keeps one outfit's
        // ratings close from one try to the next is the guide above —
        // fixed criteria, weights and scale, and an overall score worked
        // out in code rather than guessed at.
        messages: [
          {
            role: "user",
            content: [...photos, { type: "text", text: `${correction}${OUTFIT_RATING_GUIDE}\n\n${REPLY_SHAPE}` }],
          },
        ],
      }),
      // So a rating that hangs still ends, and says so, well inside the ten
      // minutes Convex gives an action.
      signal: AbortSignal.timeout(120_000),
    })
    // Shown on the outfit's page, so in words (convex/claudeFailure.ts).
    if (!response.ok) throw await claudeFailure(response)
    const data = await response.json()
    const blocks: { type?: unknown; text?: unknown }[] = Array.isArray(data?.content) ? data.content : []
    const raw = blocks
      .map((block) => (block.type === "text" && typeof block.text === "string" ? block.text : ""))
      .join("")
    let candidate: unknown = null
    try {
      candidate = JSON.parse(raw.replace(/```json\n?|```/g, "").trim())
    } catch {
      candidate = null
    }
    const result = candidate ? readReply(candidate) : { problems: ["the reply wasn't valid JSON"] }
    if ("reading" in result) {
      reading = result.reading
    } else {
      lastProblems = result.problems.join("; ")
      correction = `IMPORTANT CORRECTION: your previous answer had a problem: ${lastProblems}. Fix it this time.\n\n`
    }
  }
  if (!reading) {
    throw new Error(`Couldn't rate this outfit after ${MAX_ATTEMPTS} tries (${lastProblems}). Try again.`)
  }
  return reading
}

async function rate(ctx: ActionCtx, id: Id<"outfits">): Promise<void> {
  const outfit = await ctx.runQuery(internal.outfits.forAI, { id })
  // Deleted since it was saved: nothing to rate, and nothing to say.
  if (!outfit) return
  if (outfit.pieces.length === 0) {
    throw new Error("This outfit has no pieces to analyze")
  }

  const apiKey = process.env.ANTHROPIC_API_KEY
  if (!apiKey) {
    throw new Error(
      "ANTHROPIC_API_KEY is not set. Run: npx convex env set ANTHROPIC_API_KEY sk-ant-..."
    )
  }
  // One of the outfit's device's AI uses for the day (convex/aiBudget.ts).
  await spendAi(ctx, outfit.owner, "claude")

  // The name's saved as soon as it's here, and the two never out of order.
  const naming = nameIt(ctx, apiKey, id, outfit)
  const reading = await readIt(apiKey, outfit.pieces).finally(() => naming)
  const { criteria, criteriaNotes, ...rest } = reading
  await ctx.runMutation(internal.outfits.saveOutfitAnalysis, {
    id,
    of: outfit.of,
    ...rest,
    criteria,
    criteriaNotes,
    scores: shownScores(criteria),
    rating: overallOf(criteria),
  })
}
