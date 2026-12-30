import { mutation, query, type MutationCtx } from "./_generated/server"
import type { Doc, Id } from "./_generated/dataModel"
import { v } from "convex/values"
import { ownerOf } from "./device"
import { deleteFiles, filesOfPiece } from "./files"
import { demoWears } from "./demoNumbers"
import { pieceIdsOf, removeOutfit } from "./outfits"
import { forgetPieceRatings } from "./pieceShare"

// The example pieces a new device starts with: a copy of the sample closet
// (convex/sample.ts), each marked `example`, so the outfit builder has
// something to build with before anything's been photographed. They make way
// for the real thing: adding a piece of your own takes away the examples of
// its category (a shirt takes the example shirts), and REMOVE EXAMPLE PIECES
// takes them all. An outfit made with a piece that goes goes with it, so
// nothing is left half-empty; outfits of your own pieces are never touched.
// The photos are the sample's, which are never deleted (convex/files.ts).
//
// Their wears are made up (convex/demoNumbers.ts), and only while the closet's
// a demo: with a piece of your own, the examples that are left have only the
// ones that were logged. None of theirs ever counts towards your utilization
// (app/analytics/utilization.ts).

/**
 * Removes this closet's example pieces: all of them, or, for a piece of its
 * own that's on its way, the ones of its category, and the made-up wears of
 * the rest. The outfits made with any that go, go too. Returns how many
 * pieces went.
 */
export async function removeExamples(ctx: MutationCtx, owner: string, category?: string): Promise<number> {
  const examples = (
    await ctx.db
      .query("items")
      .withIndex("by_owner", (q) => q.eq("owner", owner))
      .collect()
  ).filter((item) => item.example === true)
  const pieces = examples.filter((item) => category === undefined || item.category === category)
  if (pieces.length < examples.length) await onlyLogged(ctx, owner, examples.filter((item) => !pieces.includes(item)))
  if (pieces.length === 0) return 0

  const going = new Set<Id<"items">>(pieces.map((piece) => piece._id))
  const outfits = await ctx.db
    .query("outfits")
    .withIndex("by_owner", (q) => q.eq("owner", owner))
    .collect()
  for (const outfit of outfits) {
    if (pieceIdsOf(outfit).some((id) => going.has(id))) await removeOutfit(ctx, outfit)
  }
  for (const piece of pieces) {
    await deleteFiles(ctx, filesOfPiece(piece))
    await forgetPieceRatings(ctx, piece._id)
    await ctx.db.delete(piece._id)
  }
  return pieces.length
}

/** How many times each piece has been logged worn, on the calendar. */
async function logged(ctx: MutationCtx, owner: string): Promise<Map<Id<"items">, number>> {
  const counts = new Map<Id<"items">, number>()
  for await (const wear of ctx.db.query("wears").withIndex("by_owner", (q) => q.eq("owner", owner))) {
    const outfit = await ctx.db.get("outfits", wear.outfitId)
    if (!outfit) continue
    for (const id of new Set(wear.pieces ?? pieceIdsOf(outfit))) counts.set(id, (counts.get(id) ?? 0) + 1)
  }
  return counts
}

/** Takes the made-up wears back out of these example pieces. */
async function onlyLogged(ctx: MutationCtx, owner: string, examples: Doc<"items">[]): Promise<void> {
  if (examples.every((piece) => piece.demoWears === undefined && !piece.timesWorn)) return
  const counts = await logged(ctx, owner)
  for (const piece of examples) {
    const timesWorn = counts.get(piece._id) ?? 0
    if (piece.demoWears !== undefined || (piece.timesWorn ?? 0) !== timesWorn) await ctx.db.patch("items", piece._id, { timesWorn, demoWears: undefined })
  }
}

/**
 * Has the example pieces' wears be what they should: made up, with days to
 * them, in a demo, and only the logged ones beside pieces of your own. Both
 * already are, but for a closet from before they had days.
 */
export async function settleExamples(ctx: MutationCtx, owner: string): Promise<void> {
  const items = await ctx.db
    .query("items")
    .withIndex("by_owner", (q) => q.eq("owner", owner))
    .collect()
  const examples = items.filter((item) => item.example === true)
  if (examples.length === 0) return
  if (examples.length < items.length) return await onlyLogged(ctx, owner, examples)
  if (examples.every((piece) => piece.demoWears !== undefined)) return
  const [made, counts] = [demoWears(examples), await logged(ctx, owner)]
  for (const [at, piece] of examples.entries()) {
    await ctx.db.patch("items", piece._id, { demoWears: made[at], timesWorn: made[at].length + (counts.get(piece._id) ?? 0) })
  }
}

/** How many example pieces this closet still has, for REMOVE EXAMPLE PIECES. */
export const exampleCount = query({
  args: { device: v.string() },
  returns: v.number(),
  handler: async (ctx, args) => {
    const owner = ownerOf(args.device)
    const items = await ctx.db
      .query("items")
      .withIndex("by_owner", (q) => q.eq("owner", owner))
      .collect()
    return items.filter((item) => item.example === true).length
  },
})

/** REMOVE EXAMPLE PIECES: every example piece, and the outfits made with them. */
export const removeExamplePieces = mutation({
  args: { device: v.string() },
  returns: v.number(),
  handler: async (ctx, args) => await removeExamples(ctx, ownerOf(args.device)),
})

/**
 * Whether this closet is in demo mode: it has example pieces and none of its
 * own, which is how a new device starts. The app offers a way out of it when
 * it opens (components/DemoModePrompt.tsx).
 */
export const demoMode = query({
  args: { device: v.string() },
  returns: v.object({ examples: v.number(), own: v.number() }),
  handler: async (ctx, args) => {
    const owner = ownerOf(args.device)
    const items = await ctx.db
      .query("items")
      .withIndex("by_owner", (q) => q.eq("owner", owner))
      .collect()
    const examples = items.filter((item) => item.example === true).length
    return { examples, own: items.length - examples }
  },
})
