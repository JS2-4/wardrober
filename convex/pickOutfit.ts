"use node"

// GUIDED SHUFFLE in BUILD OUTFIT: AI picks an outfit from the closet for
// where it's being worn, and any tags (convex/stylist.ts says what it's asked
// and how its answer's checked). Nothing's saved: the pieces go in the
// builder's rows, to change or save. One of the device's AI uses for the day
// (convex/aiBudget.ts). The menu waits for it, so what goes wrong comes back
// to it in words (ConvexError).

import { action, type ActionCtx } from "./_generated/server"
import { ConvexError, v, type Infer } from "convex/values"
import { internal } from "./_generated/api"
import type { Id } from "./_generated/dataModel"
import { messageOf, spendAi } from "./aiBudget"
import { claudeFailure } from "./claudeFailure"
import { ownerOf } from "./device"
import { cleanOccasion, closetInWords, PICK_ROWS, questionOf, readPicked, rowOf, tagsFrom, type Picked, type PickRow, type StylistPiece } from "./stylist"

// What to wear where is a matter of taste, as an outfit's rating is, so this
// uses the same model (convex/analyzeOutfit.ts). It reads words, not photos:
// a cent or two for most closets.
const MODEL = "claude-sonnet-5-5"

// Tries at a reply that checks out (readPicked) before giving up: someone's
// waiting.
const MAX_ATTEMPTS = 2

// The outfits it's shown for the same ask, so another is another.
const MOST_SHOWN = 5

const row = v.union(
  v.literal("hoodie"),
  v.literal("jacket"),
  v.literal("shirt"),
  v.literal("longSleeve"),
  v.literal("pants"),
  v.literal("shoes"),
  v.literal("hat"),
  v.literal("accessories")
)
const pieceOrNone = v.optional(v.union(v.id("items"), v.null()))
const result = v.object({
  picks: v.object({
    hoodie: pieceOrNone,
    jacket: pieceOrNone,
    shirt: pieceOrNone,
    longSleeve: pieceOrNone,
    pants: pieceOrNone,
    shoes: pieceOrNone,
    hat: pieceOrNone,
  }),
  accessories: v.optional(v.array(v.id("items"))),
  why: v.string(),
})

export const pickOutfit = action({
  args: {
    device: v.string(),
    // "Dinner downtown, cold night", and the tags. One or the other, or both.
    occasion: v.string(),
    tags: v.array(v.string()),
    // The rows to pick for, and the pieces staying in the others.
    fill: v.array(row),
    keep: v.array(v.id("items")),
    // The outfits it's picked for this already.
    shown: v.array(v.array(v.id("items"))),
    // Today, where they are: "2026-12-28".
    today: v.string(),
  },
  returns: result,
  handler: async (ctx, args): Promise<Infer<typeof result>> => {
    const owner = ownerOf(args.device)
    try {
      return (await pick(ctx, owner, args)) as Infer<typeof result>
    } catch (error) {
      if (error instanceof ConvexError) throw error
      console.error(error)
      if (error instanceof Error && error.name === "TimeoutError") throw new ConvexError("That took too long. Try again")
      throw new ConvexError(messageOf(error))
    }
  },
})

type Asked = {
  occasion: string
  tags: string[]
  fill: PickRow[]
  keep: Id<"items">[]
  shown: Id<"items">[][]
  today: string
}

async function pick(ctx: ActionCtx, owner: string, asked: Asked): Promise<Picked> {
  const occasion = cleanOccasion(asked.occasion)
  const tags = tagsFrom(asked.tags.join(","))
  if (!occasion && tags.length === 0) throw new ConvexError("Say where you're wearing it, or add a tag")

  const pieces: StylistPiece[] = await ctx.runQuery(internal.items.forStylist, { owner })
  const kept = pieces.filter((piece) => asked.keep.includes(piece._id as Id<"items">))
  // A row a kept piece is in isn't one to fill.
  const fill = PICK_ROWS.filter((key) => asked.fill.includes(key) && !kept.some((piece) => rowOf(piece) === key))
  const closet = closetInWords(pieces, fill)
  if (closet.numbered.length === 0) throw new ConvexError("There's nothing in your closet to pick from yet")

  const apiKey = process.env.ANTHROPIC_API_KEY
  if (!apiKey) throw new ConvexError("AI isn't set up on the server yet")
  await spendAi(ctx, owner, "claude")

  const numbers = new Map(closet.numbered.map((piece, index) => [piece._id, index + 1]))
  const question = questionOf(closet, fill, {
    occasion,
    tags,
    today: dayInWords(asked.today),
    kept,
    shown: asked.shown
      .slice(-MOST_SHOWN)
      .map((ids) => ids.slice(0, 20).flatMap((id) => numbers.get(id) ?? []))
      .filter((outfit) => outfit.length > 0),
  })

  let correction = ""
  let lastProblems = ""
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    const response = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "x-api-key": apiKey,
        "anthropic-version": "2023-06-01",
        "content-type": "application/json",
      },
      body: JSON.stringify({
        model: MODEL,
        max_tokens: 2000,
        messages: [{ role: "user", content: [{ type: "text", text: `${correction}${question}` }] }],
      }),
      // So a pick that hangs still ends, and says so.
      signal: AbortSignal.timeout(60_000),
    })
    if (!response.ok) throw await claudeFailure(response)
    const data = await response.json()
    const blocks: { type?: unknown; text?: unknown }[] = Array.isArray(data?.content) ? data.content : []
    const raw = blocks.map((block) => (block.type === "text" && typeof block.text === "string" ? block.text : "")).join("")
    let candidate: unknown = null
    try {
      candidate = JSON.parse(raw.replace(/```json\n?|```/g, "").trim())
    } catch {
      candidate = null
    }
    const checked = candidate ? readPicked(candidate, closet, fill, kept) : { problems: ["the reply wasn't valid JSON"] }
    if ("picked" in checked) return checked.picked
    lastProblems = checked.problems.join("; ")
    correction = `IMPORTANT CORRECTION: your previous answer had a problem: ${lastProblems}. Fix it this time.\n\n`
  }
  console.error(`No outfit after ${MAX_ATTEMPTS} tries: ${lastProblems}`)
  throw new ConvexError("Couldn't put an outfit together that time. Try again")
}

// "2026-12-28" as "Monday, December 28, 2026"; the server's own day for
// anything else.
function dayInWords(day: string): string {
  const given = /^\d{4}-\d{2}-\d{2}$/.test(day) ? new Date(`${day}T12:00:00Z`) : new Date()
  const date = Number.isNaN(given.getTime()) ? new Date() : given
  return date.toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", year: "numeric", timeZone: "UTC" })
}
