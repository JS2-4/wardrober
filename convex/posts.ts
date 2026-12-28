import { mutation, query, type MutationCtx } from "./_generated/server"
import type { Doc, Id } from "./_generated/dataModel"
import { ConvexError, v } from "convex/values"
import { tidy } from "./clip"
import { checkRoom, LIMITS, ownerOf, owns } from "./device"
import { pieceIdsOf, piecesOf } from "./outfits"
import { CAPTION_LINES, LONGEST_PROFILE } from "./profileRules"
import { NO_PROFILE, profileOf, seenBy } from "./profiles"

// What's on a profile (convex/profiles.ts): pieces and outfits its closet has
// posted, newest first. A post shows what a shared piece or outfit's page
// does (convex/pieceShare.ts, convex/outfits.ts sharedOutfit): photos, name,
// brand, type, and an outfit's description, tags and pieces, plus a caption
// of its own. Never a price, a wear or a rating. It's of the piece or outfit
// as it is now: rename it and the post says so, delete it and it's gone.

/** Puts a piece or an outfit on this closet's profile. */
export const add = mutation({
  args: {
    device: v.string(),
    itemId: v.optional(v.id("items")),
    outfitId: v.optional(v.id("outfits")),
    caption: v.string(),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const owner = ownerOf(args.device)
    if (!(await profileOf(ctx, owner))) throw new ConvexError(NO_PROFILE)
    if ((args.itemId === undefined) === (args.outfitId === undefined)) throw new ConvexError("Pick a piece or an outfit")

    // The demo's pieces are someone else's clothes.
    const demos = "The demo's pieces can't be posted. Add your own"
    if (args.itemId) {
      const item = await ctx.db.get("items", args.itemId)
      if (!owns(item, owner)) throw new ConvexError("That piece isn't in this closet")
      if (item.example) throw new ConvexError(demos)
      if (!item.frontImageId && !item.backImageId) throw new ConvexError("That piece has no photo to post")
    }
    if (args.outfitId) {
      const outfit = await ctx.db.get("outfits", args.outfitId)
      if (!owns(outfit, owner)) throw new ConvexError("That outfit isn't in this closet")
      let photos = 0
      for (const id of pieceIdsOf(outfit)) {
        const item = await ctx.db.get("items", id)
        if (!owns(item, owner)) continue
        if (item.example) throw new ConvexError(demos)
        if (item.frontImageId) photos++
      }
      if (photos === 0) throw new ConvexError("That outfit has no photos to post")
    }

    if ((await postsOf(ctx, args)).length > 0) throw new ConvexError("That's on your profile already")
    await checkRoom(ctx, "posts", owner)
    await ctx.db.insert("posts", {
      owner,
      itemId: args.itemId,
      outfitId: args.outfitId,
      caption: tidy(args.caption, LONGEST_PROFILE.caption, CAPTION_LINES),
      createdAt: Date.now(),
    })
    return null
  },
})

/** Takes a post off. The piece or outfit stays in the closet. */
export const remove = mutation({
  args: { device: v.string(), id: v.id("posts") },
  returns: v.null(),
  handler: async (ctx, args) => {
    const post = await ctx.db.get("posts", args.id)
    if (owns(post, ownerOf(args.device))) await ctx.db.delete("posts", post._id)
    return null
  },
})

type Of = { itemId?: Id<"items">; outfitId?: Id<"outfits"> }

async function postsOf(ctx: MutationCtx, { itemId, outfitId }: Of): Promise<Doc<"posts">[]> {
  if (itemId) return await ctx.db.query("posts").withIndex("by_item", (q) => q.eq("itemId", itemId)).collect()
  if (outfitId) return await ctx.db.query("posts").withIndex("by_outfit", (q) => q.eq("outfitId", outfitId)).collect()
  return []
}

/** A piece's post, or an outfit's, goes with it. */
export async function forgetPosts(ctx: MutationCtx, of: Of): Promise<void> {
  for (const post of await postsOf(ctx, of)) await ctx.db.delete("posts", post._id)
}

/** What this closet's posted already, for NEW POST. */
export const posted = query({
  args: { device: v.string() },
  returns: v.array(v.union(v.id("items"), v.id("outfits"))),
  handler: async (ctx, args) => {
    const owner = ownerOf(args.device)
    const posts = await ctx.db
      .query("posts")
      .withIndex("by_owner", (q) => q.eq("owner", owner))
      .collect()
    return posts.flatMap((post) => post.itemId ?? post.outfitId ?? [])
  },
})

/**
 * The newest `limit` posts on someone's profile, and whether there are more.
 * null for someone who can't see them.
 */
export const list = query({
  args: { device: v.string(), username: v.string(), limit: v.number() },
  handler: async (ctx, args) => {
    const seen = await seenBy(ctx, args.device, args.username)
    if (!seen?.canSee) return null
    const owner = seen.profile.owner
    const limit = Math.min(LIMITS.posts, Math.max(1, Math.floor(args.limit) || 1))
    const rows = await ctx.db
      .query("posts")
      .withIndex("by_owner", (q) => q.eq("owner", owner))
      .order("desc")
      .take(limit + 1)

    const posts = []
    for (const post of rows.slice(0, limit)) {
      const about = { _id: post._id, caption: post.caption ?? null, createdAt: post.createdAt }
      if (post.itemId) {
        const item = await ctx.db.get("items", post.itemId)
        if (!owns(item, owner)) continue
        posts.push({
          ...about,
          kind: "PIECE" as const,
          // Where it is in the closet, for the closet itself.
          source: seen.you ? (item._id as string) : null,
          code: item.code,
          name: item.name ?? null,
          brand: item.brand ?? null,
          category: item.category,
          subcategory: item.subcategory ?? null,
          frontImageUrl: item.frontImageId ? await ctx.storage.getUrl(item.frontImageId) : null,
          backImageUrl: item.backImageId ? await ctx.storage.getUrl(item.backImageId) : null,
          backFirst: item.backFirst === true,
          needsFlip: item.needsFlip === true,
        })
      } else if (post.outfitId) {
        const outfit = await ctx.db.get("outfits", post.outfitId)
        if (!owns(outfit, owner)) continue
        posts.push({
          ...about,
          kind: "OUTFIT" as const,
          source: seen.you ? (outfit._id as string) : null,
          name: outfit.name ?? null,
          description: outfit.description ?? null,
          tags: outfit.tags ?? [],
          pieces: (await piecesOf(ctx, owner, outfit)).map(({ frontImageId, ...piece }) => {
            void frontImageId
            return piece
          }),
        })
      }
    }
    return { posts, more: rows.length > limit }
  },
})
