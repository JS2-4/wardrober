import { mutation, query, type MutationCtx } from "./_generated/server"
import type { Id } from "./_generated/dataModel"
import { v } from "convex/values"
import { ownerOf } from "./device"
import { deleteFiles } from "./files"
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

/**
 * Removes this closet's example pieces, of one category or all of them, and
 * the outfits made with any of them. Returns how many pieces went.
 */
export async function removeExamples(ctx: MutationCtx, owner: string, category?: string): Promise<number> {
  const pieces = (
    await ctx.db
      .query("items")
      .withIndex("by_owner", (q) => q.eq("owner", owner))
      .collect()
  ).filter((item) => item.example === true && (category === undefined || item.category === category))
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
    await deleteFiles(ctx, [
      piece.frontImageId,
      piece.backImageId,
      piece.frontOriginalImageId,
      piece.frontEnhancedImageId,
      piece.backOriginalImageId,
      piece.backEnhancedImageId,
    ])
    await forgetPieceRatings(ctx, piece._id)
    await ctx.db.delete(piece._id)
  }
  return pieces.length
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
