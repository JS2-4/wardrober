// SHARE on a piece's page (app/item/[id]/page.web.tsx), as an outfit's SHARE is
// (convex/outfits.ts): a link anyone can open to see the piece, read-only
// (sharedPiece, app/piece/[token]/page.web.tsx): its photos, name, brand and
// type, and what it cost only if the closet chose to show that (INCLUDE
// PRICE), and stars to give it (ratePiece), which only its closet sees added
// up. Nothing else of the closet: not its wears, its analysis, its outfits
// or its other pieces. The token is made in the browser, 20 characters, a-z
// and 2-7, as an outfit's is. A piece that's shared already keeps its link.

import { mutation, query, type MutationCtx, type QueryCtx } from "./_generated/server"
import { ConvexError, v } from "convex/values"
import type { Id } from "./_generated/dataModel"
import { ownerOf, owns } from "./device"
import { SHARE_TOKEN, viewerOf } from "./outfits"
import { forOthers } from "./wordFilter"

export const sharePiece = mutation({
  args: { device: v.string(), id: v.id("items"), token: v.string(), showPrice: v.boolean() },
  returns: v.string(),
  handler: async (ctx, args) => {
    const item = await ctx.db.get(args.id)
    if (!owns(item, ownerOf(args.device))) throw new ConvexError("That piece isn't in this closet")
    if (item.shareToken) return item.shareToken
    if (!SHARE_TOKEN.test(args.token)) throw new ConvexError("That isn't a share link")
    const taken = await ctx.db
      .query("items")
      .withIndex("by_shareToken", (q) => q.eq("shareToken", args.token))
      .first()
    if (taken) throw new ConvexError("That link is taken. Try again")
    await ctx.db.patch("items", item._id, { shareToken: args.token, sharePrice: args.showPrice || undefined })
    return args.token
  },
})

/** INCLUDE PRICE, once it's shared: whether the link shows what it cost. */
export const setSharePrice = mutation({
  args: { device: v.string(), id: v.id("items"), showPrice: v.boolean() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const item = await ctx.db.get(args.id)
    if (!owns(item, ownerOf(args.device))) throw new ConvexError("That piece isn't in this closet")
    await ctx.db.patch("items", item._id, { sharePrice: args.showPrice || undefined })
    return null
  },
})

/** STOP SHARING: the piece's link stops working, for good. */
export const stopSharingPiece = mutation({
  args: { device: v.string(), id: v.id("items") },
  returns: v.null(),
  handler: async (ctx, args) => {
    const item = await ctx.db.get(args.id)
    if (!owns(item, ownerOf(args.device))) return null
    await ctx.db.patch("items", item._id, { shareToken: undefined, sharePrice: undefined })
    return null
  },
})

async function pieceShared(ctx: QueryCtx, token: string) {
  if (!SHARE_TOKEN.test(token)) return null
  const item = await ctx.db
    .query("items")
    .withIndex("by_shareToken", (q) => q.eq("shareToken", token))
    .first()
  return item?.owner ? item : null
}

/**
 * A shared piece, for anyone with its link: its photos, name, brand and type,
 * and its price if the closet shows it, and nothing that says whose it is.
 * With the viewing browser's key: whether it's that browser's own piece, and
 * the stars it gave. null for a link that isn't shared (any more).
 */
export const sharedPiece = query({
  args: { token: v.string(), device: v.optional(v.string()) },
  handler: async (ctx, args) => {
    const item = await pieceShared(ctx, args.token)
    if (!item) return null
    const viewer = viewerOf(args.device)
    const yours = viewer === item.owner
    const given =
      viewer && !yours
        ? await ctx.db
            .query("pieceRatings")
            .withIndex("by_item_rater", (q) => q.eq("itemId", item._id).eq("rater", viewer))
            .unique()
        : null
    return {
      code: item.code,
      name: (yours ? item.name : forOthers(item.name)) ?? null,
      brand: (yours ? item.brand : forOthers(item.brand)) ?? null,
      category: item.category,
      subcategory: item.subcategory ?? null,
      frontImageUrl: item.frontImageId ? await ctx.storage.getUrl(item.frontImageId) : null,
      backImageUrl: item.backImageId ? await ctx.storage.getUrl(item.backImageId) : null,
      backFirst: item.backFirst === true,
      needsFlip: item.needsFlip === true,
      price: item.sharePrice ? (item.itemValue ?? null) : null,
      yours,
      yourStars: given?.stars ?? null,
    }
  },
})

// How many browsers can rate one piece, as for an outfit.
export const MOST_PIECE_RATINGS = 500

/** Stars (1-5) from someone with a piece's link. Giving it again changes them. */
export const ratePiece = mutation({
  args: { device: v.string(), token: v.string(), stars: v.number() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const rater = ownerOf(args.device)
    if (!Number.isInteger(args.stars) || args.stars < 1 || args.stars > 5) {
      throw new ConvexError("Give it 1 to 5 stars")
    }
    const item = await pieceShared(ctx, args.token)
    if (!item) throw new ConvexError("This piece isn't shared any more")
    if (item.owner === rater) throw new ConvexError("This one's yours: the people you share it with rate it")
    const given = await ctx.db
      .query("pieceRatings")
      .withIndex("by_item_rater", (q) => q.eq("itemId", item._id).eq("rater", rater))
      .unique()
    if (given) {
      await ctx.db.patch("pieceRatings", given._id, { stars: args.stars, ratedAt: Date.now() })
      return null
    }
    const all = await ctx.db
      .query("pieceRatings")
      .withIndex("by_item_rater", (q) => q.eq("itemId", item._id))
      .take(MOST_PIECE_RATINGS)
    if (all.length >= MOST_PIECE_RATINGS) throw new ConvexError("This piece has all the ratings it can take")
    await ctx.db.insert("pieceRatings", { itemId: item._id, rater, stars: args.stars, ratedAt: Date.now() })
    return null
  },
})

/**
 * The stars people with a piece's link gave it, added up, for its own closet
 * only: how many, their average, and how many gave each (1 to 5). null for
 * anyone else's piece.
 */
export const pieceRatings = query({
  args: { device: v.string(), id: v.id("items") },
  returns: v.union(
    v.null(),
    v.object({ count: v.number(), average: v.union(v.number(), v.null()), byStars: v.array(v.number()) })
  ),
  handler: async (ctx, args) => {
    const item = await ctx.db.get(args.id)
    if (!owns(item, ownerOf(args.device))) return null
    const all = await ctx.db
      .query("pieceRatings")
      .withIndex("by_item_rater", (q) => q.eq("itemId", item._id))
      .collect()
    const byStars = [0, 0, 0, 0, 0]
    for (const rating of all) byStars[rating.stars - 1]++
    const total = all.reduce((sum, rating) => sum + rating.stars, 0)
    return { count: all.length, average: all.length ? total / all.length : null, byStars }
  },
})

/** Deletes the stars visitors gave a piece, as it goes. */
export async function forgetPieceRatings(ctx: MutationCtx, itemId: Id<"items">) {
  const all = await ctx.db
    .query("pieceRatings")
    .withIndex("by_item_rater", (q) => q.eq("itemId", itemId))
    .collect()
  for (const rating of all) await ctx.db.delete("pieceRatings", rating._id)
}
