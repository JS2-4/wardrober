// RATE MY WARDROBE on the analytics page (convex/rateWardrobe.ts): the closet
// in words, as it's sent to AI; what AI is asked; and how its reply is
// checked. Kept apart from the action, which runs on Node, so the analytics
// query (convex/wardrobeReview.ts) can tell whether the closet has changed
// since it was rated, and so it can all be tested on its own.
//
// AI rates the parts of the wardrobe rating that take taste: each piece's
// quality (its design, construction and condition), how distinctive the
// wardrobe's style is (INDIVIDUALITY) and how its materials go together
// (part of COHESION). The rest is worked out on the page
// (app/analytics/wardrobeRating.ts). It reads each piece's analysis, never
// its photo, so it costs a cent or two; and never its brand or price, so it
// judges the clothes, not the labels.

type Color = { name: string; hex?: string }

// What the summary reads of a piece.
export type SummaryPiece = {
  category: string
  subcategory?: string
  code: string
  name?: string
  colors?: Color[]
  primaryColor?: Color
  material?: string
  materialHint?: string
  silhouette?: string
  silhouetteHint?: string
  tags?: string[]
  condition?: string
  description?: string
}

const isFragrance = (piece: SummaryPiece) => piece.category === "ACCESSORIES" && piece.subcategory === "FRAGRANCES"

// A description, cut at a word, no longer than this.
const LONGEST_ABOUT = 220

function about(text: string): string {
  const clean = text.replace(/\s+/g, " ").trim()
  if (clean.length <= LONGEST_ABOUT) return clean
  return `${clean.slice(0, LONGEST_ABOUT).replace(/\s+\S*$/, "")}…`
}

// FNV-1a, as 8 hex digits: enough to tell one closet's summary from the next.
function hash(text: string): string {
  let h = 0x811c9dc5
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i)
    h = Math.imul(h, 0x01000193)
  }
  return (h >>> 0).toString(16).padStart(8, "0")
}

/**
 * The closet in words, a line a piece, in the order they were added, each
 * with an id ("p1") its reply names it by. Fragrances are left out: a
 * bottle says nothing of how a wardrobe looks. `fingerprint` changes when
 * anything here does, and only then: wearing a piece, or giving it a price,
 * doesn't make the rating out of date.
 */
export function wardrobeSummary(pieces: SummaryPiece[]): { text: string; ids: string[]; fingerprint: string } {
  const lines: string[] = []
  const ids: string[] = []
  for (const piece of pieces) {
    if (isFragrance(piece)) continue
    const id = `p${ids.length + 1}`
    ids.push(id)
    const colors = piece.colors && piece.colors.length > 0 ? piece.colors : piece.primaryColor ? [piece.primaryColor] : []
    const material = piece.material ?? piece.materialHint
    const fit = piece.silhouette ?? piece.silhouetteHint
    const parts = [
      id,
      `${piece.category}${piece.subcategory ? ` / ${piece.subcategory}` : ""}`,
      piece.name ?? piece.code,
      colors.length > 0 ? `colors: ${colors.map((color) => color.name.toLowerCase()).join(", ")}` : null,
      material ? `material: ${material}` : null,
      fit ? `fit: ${fit}` : null,
      piece.tags && piece.tags.length > 0 ? `styles: ${piece.tags.join(", ")}` : null,
      piece.condition ? `condition: ${piece.condition}` : null,
      piece.description ? `about: ${about(piece.description)}` : null,
    ]
    lines.push(parts.filter(Boolean).join(" | "))
  }
  const text = lines.join("\n")
  return { text, ids, fingerprint: `${ids.length}-${hash(text)}` }
}

// ——— What AI is asked ———

export const REVIEW_GUIDE = `You are rating a person's whole wardrobe on the parts of its rating that take taste. Below is every piece in it (fragrances aside), one a line, from each piece's own analysis: its id, category and type, name, colors, material, fit, style tags, its condition when the owner gave one, and what it's like. Brands and prices are left out on purpose: judge the clothes, not the labels.

Score from 1 to 10: 9-10 exceptional, 7-8 good, 5-6 average, 3-4 below average, 1-2 poor. Use the whole scale, and be honest: most wardrobes are 5 to 7.

1. PIECE QUALITY, for each piece: its design (a considered cut, proportions and details) and its construction (the fabric's kind and weight, the finishing and hardware, as its line describes them), and its condition when given (WORN lowers it; NEW and GOOD don't change it). A plain basic can be well made. If a line says too little to judge, give null rather than guess.
2. INDIVIDUALITY, for the wardrobe: whether it has a distinctive and intentional style identity, with a clear point of view running through it (signature colors, shapes or details), rather than generic pieces with no thread. A small, focused or minimal wardrobe can score high if it's deliberate.
3. MATERIALS, for the wardrobe: how well its materials and textures go together across categories (weight, sheen, structure, how they layer), not whether they're expensive.

Each "why" is one short sentence, in plain words, to the wardrobe's owner.`

export const REPLY_SHAPE = `Reply with JSON only, and no other text:
{
  "pieces": [{"id": "p1", "quality": 7}, ...one for every piece, "quality" a number from 1 to 10, or null],
  "qualityWhy": "what the pieces' design and construction are like, overall",
  "individuality": {"score": 1-10, "why": "..."},
  "materials": {"score": 1-10, "why": "..."}
}`

// ——— Checking the reply ———

export type ReviewReading = {
  quality?: { score: number; rated: number; why: string }
  individuality: { score: number; why: string }
  materials: { score: number; why: string }
}

const oneDecimal = (value: number) => Math.round(value * 10) / 10
const isScore = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value) && value >= 1 && value <= 10
const sentence = (value: unknown) => (typeof value === "string" ? value.replace(/\s+/g, " ").trim() : "")

/**
 * What AI's reply says, if it checks out: every score from 1 to 10, every
 * reason given, and a quality (or null) for nearly every piece, `ids` being
 * the summary's. The pieces' quality is the average of the ones it judged,
 * worked out here. Otherwise what's wrong with it, to ask again.
 */
export function readReview(candidate: unknown, ids: string[]): { reading: ReviewReading } | { problems: string[] } {
  const reply = (candidate ?? {}) as Record<string, unknown>
  const problems: string[] = []

  const entries = Array.isArray(reply.pieces) ? (reply.pieces as Record<string, unknown>[]) : []
  const scores = new Map<string, number | null>()
  for (const entry of entries) {
    if (!entry || typeof entry.id !== "string" || !ids.includes(entry.id)) continue
    if (entry.quality === null) scores.set(entry.id, null)
    else if (isScore(entry.quality)) scores.set(entry.id, entry.quality)
    else problems.push(`"pieces" entry ${entry.id} needs "quality" as a number from 1 to 10, or null`)
  }
  // A piece or two left out is as good as a null; more is a reply that
  // didn't go through the closet.
  const missing = ids.filter((id) => !scores.has(id))
  if (missing.length > Math.max(1, Math.floor(ids.length * 0.1))) {
    problems.push(`"pieces" must have an entry for every piece: missing ${missing.slice(0, 12).join(", ")}${missing.length > 12 ? "…" : ""}`)
  }
  const judged = [...scores.values()].filter((score): score is number => score !== null)
  const qualityWhy = sentence(reply.qualityWhy)
  if (judged.length > 0 && qualityWhy.length < 15) problems.push(`"qualityWhy" was missing or too short`)

  const scored = (key: "individuality" | "materials") => {
    const part = (reply[key] ?? {}) as Record<string, unknown>
    if (!isScore(part.score)) problems.push(`"${key}.score" must be a number from 1 to 10`)
    const why = sentence(part.why)
    if (why.length < 15) problems.push(`"${key}.why" was missing or too short: say why the score is what it is`)
    return { score: isScore(part.score) ? oneDecimal(part.score) : 0, why }
  }
  const individuality = scored("individuality")
  const materials = scored("materials")

  if (problems.length > 0) return { problems }
  return {
    reading: {
      ...(judged.length > 0
        ? { quality: { score: oneDecimal(judged.reduce((a, b) => a + b, 0) / judged.length), rated: judged.length, why: qualityWhy } }
        : {}),
      individuality,
      materials,
    },
  }
}
