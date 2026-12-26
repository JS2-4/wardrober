import { internalMutation } from "./_generated/server"
import { v } from "convex/values"
import { internal } from "./_generated/api"
import type { Doc } from "./_generated/dataModel"
import { demoNumbers } from "./demoNumbers"
import { SAMPLE } from "./sample"

// ============================================================
// TEMPORARY — one-time migration. Run this once from a terminal
// with:
//   npx convex run migrations:renameJacketsToOuterwear
// Then delete this file. It updates any existing item still
// tagged with the old "JACKETS" category so it shows up under
// the renamed "OUTERWEAR" tab instead of silently disappearing.
// ============================================================
// Internal, so it can only be run from a terminal or the Convex dashboard: it
// changes every closet, not just the caller's.
export const renameJacketsToOuterwear = internalMutation({
  handler: async (ctx) => {
    const items = await ctx.db.query("items").collect()
    let updated = 0
    for (const item of items) {
      if (item.category === "JACKETS") {
        await ctx.db.patch(item._id, { category: "OUTERWEAR" })
        updated++
      }
    }
    return `Renamed ${updated} item(s) from JACKETS to OUTERWEAR`
  },
})
// ============================================================
// ONE-OFF — run once from a terminal, in the project folder:
//   npx convex run migrations:scrubDemoCopies
// The sample closet used to copy its owner's prices and label sizes into
// every demo closet that loaded it (convex/sample.ts leaves them out now).
// This takes them back out: from each demo's example pieces, a price, size
// or condition that's still the sample's own (matched by the piece's photo,
// which a copy shares) goes, the price replaced by a made-up one
// (convex/demoNumbers.ts). One a visitor typed in themselves is kept. Last,
// the sample's own are cleared. It works through the pieces in batches, each
// scheduling the next, and logs when it's done (the Logs page of the Convex
// dashboard).
// ============================================================
export const scrubDemoCopies = internalMutation({
  args: { cursor: v.optional(v.union(v.string(), v.null())), cleaned: v.optional(v.number()) },
  returns: v.string(),
  handler: async (ctx, args) => {
    const sample = await ctx.db
      .query("items")
      .withIndex("by_owner", (q) => q.eq("owner", SAMPLE))
      .collect()
    const byPhoto = new Map(sample.flatMap((piece) => (piece.frontImageId ? [[piece.frontImageId as string, piece] as const] : [])))
    const page = await ctx.db.query("items").paginate({ cursor: args.cursor ?? null, numItems: 200 })
    let cleaned = args.cleaned ?? 0
    for (const item of page.page) {
      if (item.example !== true || item.owner === SAMPLE || !item.frontImageId) continue
      const original = byPhoto.get(item.frontImageId)
      if (!original) continue
      const patch: Partial<Doc<"items">> = {}
      if (original.itemValue !== undefined && item.itemValue === original.itemValue) patch.itemValue = demoNumbers(item).itemValue
      if (original.size !== undefined && item.size === original.size) patch.size = undefined
      if (original.condition !== undefined && item.condition === original.condition) patch.condition = undefined
      if (Object.keys(patch).length === 0) continue
      await ctx.db.patch(item._id, patch)
      cleaned++
    }
    if (!page.isDone) {
      await ctx.scheduler.runAfter(0, internal.migrations.scrubDemoCopies, { cursor: page.continueCursor, cleaned })
      return `Working through the pieces: ${cleaned} demo pieces cleaned so far. It carries on by itself; the Logs say when it's done.`
    }
    for (const piece of sample) {
      if (piece.itemValue === undefined && piece.size === undefined && piece.condition === undefined) continue
      await ctx.db.patch(piece._id, { itemValue: undefined, size: undefined, condition: undefined })
    }
    const done = `Done: ${cleaned} demo ${cleaned === 1 ? "piece" : "pieces"} cleaned, and the sample's own prices, sizes and conditions cleared.`
    console.log(done)
    return done
  },
})
