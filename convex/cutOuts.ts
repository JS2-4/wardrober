import { mutation, query } from "./_generated/server"
import { v } from "convex/values"
import { ownerOf, owns } from "./device"
import { claimUploads, discard, originalOf, takenOf, waitsForCutOut } from "./files"

// Pieces saved with only the photo as it was taken, whose background's still
// to be taken out. A photo that's to be enhanced (ENHANCE PHOTOS) is saved
// like that, so that Google can start on it at once (convex/enhancements.ts);
// its plain cut-out is made meanwhile, in the browser that added it
// (components/Enhancements.tsx), and put on here.
//
// If that browser goes before it's done (the app's closed, say), any that has
// the closet open does it, once it's been a while: `uncut` on the piece is
// since when one's been at it (convex/schema.ts).

const vSide = v.union(v.literal("front"), v.literal("back"))

/** This closet's, for its browsers to do. */
export const mine = query({
  args: { device: v.string() },
  returns: v.array(
    v.object({
      item: v.id("items"),
      side: vSide,
      // The photo as it was taken.
      photo: v.id("_storage"),
      photoUrl: v.union(v.string(), v.null()),
      category: v.string(),
      subcategory: v.union(v.string(), v.null()),
      // There's nothing to show on this side yet: not the enhanced one either.
      bare: v.boolean(),
      // Whether AI's described the piece, which it does from the cut-out.
      described: v.boolean(),
      since: v.number(),
    })
  ),
  handler: async (ctx, args) => {
    const items = await ctx.db
      .query("items")
      .withIndex("by_uncut", (q) => q.eq("owner", ownerOf(args.device)).gt("uncut", 0))
      .collect()
    const out = []
    for (const item of items) {
      for (const side of ["front", "back"] as const) {
        const photo = takenOf(item, side)
        if (!photo || !waitsForCutOut(item, side)) continue
        out.push({
          item: item._id,
          side,
          photo,
          photoUrl: await ctx.storage.getUrl(photo),
          category: item.category,
          subcategory: item.subcategory ?? null,
          bare: !(side === "front" ? item.frontImageId : item.backImageId),
          described: item.silhouette !== undefined,
          since: item.uncut ?? 0,
        })
      }
    }
    return out
  },
})

/**
 * A browser saying it's at a piece's, having seen that one last was at `since`:
 * the time it is now, to know its own by, or null if another got there first.
 */
export const claim = mutation({
  args: { device: v.string(), id: v.id("items"), since: v.number() },
  returns: v.union(v.number(), v.null()),
  handler: async (ctx, args) => {
    const item = await ctx.db.get("items", args.id)
    if (!owns(item, ownerOf(args.device)) || item.uncut !== args.since) return null
    const now = Math.max(Date.now(), args.since + 1)
    await ctx.db.patch("items", item._id, { uncut: now })
    return now
  },
})

/**
 * The cut-out of the photo `of`, just uploaded. It's what the piece shows,
 * unless the enhanced one's there already: then it's what that can be
 * switched back to. False if it isn't wanted any more, and it's thrown away.
 */
export const done = mutation({
  args: { device: v.string(), id: v.id("items"), side: vSide, of: v.id("_storage"), photo: v.id("_storage") },
  returns: v.boolean(),
  handler: async (ctx, args) => {
    const owner = ownerOf(args.device)
    const item = await ctx.db.get("items", args.id)
    if (!owns(item, owner) || takenOf(item, args.side) !== args.of || originalOf(item, args.side)) {
      await discard(ctx, args.photo)
      return false
    }
    await claimUploads(ctx, owner, [args.photo])
    const photo = args.photo
    const change =
      args.side === "front"
        ? { frontImageId: item.frontImageId ?? photo, ...(item.frontEnhancedImageId ? { frontOriginalImageId: photo } : {}) }
        : { backImageId: item.backImageId ?? photo, ...(item.backEnhancedImageId ? { backOriginalImageId: photo } : {}) }
    const now = { ...item, ...change }
    const more = waitsForCutOut(now, "front") || waitsForCutOut(now, "back")
    await ctx.db.patch("items", item._id, { ...change, uncut: more ? item.uncut : undefined })
    return true
  },
})
