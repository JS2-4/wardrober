// The analytics page's data from the server (app/analytics/page.tsx): the
// closet's last RATE MY WARDROBE, and whether the closet has changed since,
// and what its saved outfits are for. The rating itself is asked for in
// convex/rateWardrobe.ts, which runs on Node; what's sent and how the reply
// is checked are in convex/wardrobeSummary.ts.

import { internalMutation, internalQuery, query } from "./_generated/server"
import { v } from "convex/values"
import { ownerOf } from "./device"
import { wardrobeSummary } from "./wardrobeSummary"

const scored = v.object({ score: v.number(), why: v.string() })

/** The last rating, `stale` if the closet has changed since, and the
 *  seasons and occasions of each saved outfit (BALANCE). */
export const overview = query({
  args: { device: v.string() },
  handler: async (ctx, args) => {
    const owner = ownerOf(args.device)
    const review = await ctx.db
      .query("wardrobeReviews")
      .withIndex("by_owner", (q) => q.eq("owner", owner))
      .first()
    const outfits = await ctx.db
      .query("outfits")
      .withIndex("by_owner", (q) => q.eq("owner", owner))
      .collect()
    let stale = false
    if (review) {
      const pieces = await ctx.db
        .query("items")
        .withIndex("by_owner", (q) => q.eq("owner", owner))
        .collect()
      stale = wardrobeSummary(pieces).fingerprint !== review.fingerprint
    }
    return {
      review: review
        ? {
            reviewedAt: review.reviewedAt,
            pieces: review.pieces,
            quality: review.quality,
            individuality: review.individuality,
            materials: review.materials,
            stale,
          }
        : null,
      outfits: outfits.map((outfit) => ({ seasons: outfit.seasons ?? [], occasions: outfit.occasions ?? [] })),
    }
  },
})

/** For rateWardrobe: the closet in words, as it's sent. */
export const forReview = internalQuery({
  args: { owner: v.string() },
  handler: async (ctx, args) => {
    const pieces = await ctx.db
      .query("items")
      .withIndex("by_owner", (q) => q.eq("owner", args.owner))
      .collect()
    return wardrobeSummary(pieces)
  },
})

/** Saves a rating in place of the last. */
export const saveReview = internalMutation({
  args: {
    owner: v.string(),
    fingerprint: v.string(),
    pieces: v.number(),
    quality: v.optional(v.object({ score: v.number(), rated: v.number(), why: v.string() })),
    individuality: scored,
    materials: scored,
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const old = await ctx.db
      .query("wardrobeReviews")
      .withIndex("by_owner", (q) => q.eq("owner", args.owner))
      .collect()
    for (const row of old) await ctx.db.delete("wardrobeReviews", row._id)
    await ctx.db.insert("wardrobeReviews", { ...args, reviewedAt: Date.now() })
    return null
  },
})
