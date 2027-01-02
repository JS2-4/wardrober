import { internalMutation, mutation, query, type MutationCtx, type QueryCtx } from "./_generated/server"
import { internal } from "./_generated/api"
import type { Doc, Id } from "./_generated/dataModel"
import { ConvexError, v } from "convex/values"
import { tidy } from "./clip"
import { checkRoom, LIMITS, ownerOf, owns } from "./device"
import { settleReports } from "./reportsSettle"
import { deleteFiles, smallCopyOf } from "./files"
import { outfitShown, pictureUrlOf, pieceIdsOf, piecesOf, piecesShown } from "./outfits"
import { CAPTION_LINES, LONGEST_PROFILE, vCard } from "./profileRules"
import { cardOf, hasBlocked, NO_PROFILE, profileOf, seenBy, type Seen } from "./profiles"
import { forgetNotice, likedNotice, ratedNotice } from "./notices"
import { claimSelfie, keepSelfie, logWear } from "./wears"
import { forOthers, notAllowed, wordRefused } from "./wordFilter"

// What's on a profile (convex/profiles.ts): pieces and outfits its closet has
// posted, newest first. A post shows photos, name, brand, type, and an
// outfit's tags and pieces, plus a caption of its own and, on an outfit's, a
// selfie in it if one was taken for the post. Never a price, a wear, a selfie
// off the calendar or how AI rated it. It's of the piece or outfit as it is now: rename it and
// the post says so, delete it and it's gone.
//
// Whoever can see a post can like it, or give it 1 to 5 stars, or both, as
// its closet chose when posting it. That takes a profile, so each is one
// person's, and can't be the closet's own. Everyone who sees the post sees
// how many like it; who they are, only its closet (likers); and the stars,
// only its closet too, as on a shared link, and never whose they are.

/**
 * Puts a piece or an outfit on this closet's profile. `selfie`: one in the
 * outfit, just uploaded, for everyone who can see the post.
 */
export const add = mutation({
  args: {
    device: v.string(),
    itemId: v.optional(v.id("items")),
    outfitId: v.optional(v.id("outfits")),
    caption: v.string(),
    canLike: v.boolean(),
    canRate: v.boolean(),
    selfie: v.optional(v.id("_storage")),
    // The day of the calendar an outfit's marked worn on as it's posted, if
    // any, and a second copy of the selfie, for there.
    wornOn: v.optional(v.object({ day: v.string(), tzOffset: v.number(), selfie: v.optional(v.id("_storage")) })),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const owner = ownerOf(args.device)
    if (!(await profileOf(ctx, owner))) throw new ConvexError(NO_PROFILE)
    if ((args.itemId === undefined) === (args.outfitId === undefined)) throw new ConvexError("Pick a piece or an outfit")
    if (args.selfie && !args.outfitId) throw new ConvexError("Only an outfit's post can have a selfie")
    if (args.wornOn && !args.outfitId) throw new ConvexError("Only an outfit goes on the calendar")
    const refused = wordRefused(args.caption)
    if (refused) throw new ConvexError(notAllowed("caption", refused))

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
      // Worn already that day, it stays as it is. A day that can't take it
      // says so, and nothing's posted.
      if (args.wornOn) await logWear(ctx, owner, outfit, args.wornOn.day, args.wornOn.tzOffset)
    }

    if ((await postsOf(ctx, args)).length > 0) throw new ConvexError("That's on your profile already")
    await checkRoom(ctx, "posts", owner)
    const problem = args.selfie ? await claimSelfie(ctx, owner, args.selfie) : null
    if (problem) throw new ConvexError(problem)
    if (args.outfitId && args.wornOn?.selfie) await keepSelfie(ctx, owner, args.outfitId, args.wornOn.day, args.wornOn.selfie)
    await ctx.db.insert("posts", {
      owner,
      itemId: args.itemId,
      outfitId: args.outfitId,
      caption: tidy(args.caption, LONGEST_PROFILE.caption, CAPTION_LINES),
      selfieId: args.selfie,
      day: args.wornOn?.day,
      createdAt: Date.now(),
      canLike: args.canLike,
      canRate: args.canRate,
    })
    return null
  },
})

/**
 * Changes a post that's up: its caption, and whether people can like it or
 * give it stars. Turned off, what it's been given is kept, and nobody's shown
 * it (shownTo); turned on again, it's back.
 */
export const edit = mutation({
  args: { device: v.string(), id: v.id("posts"), caption: v.string(), canLike: v.boolean(), canRate: v.boolean() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const post = await ctx.db.get("posts", args.id)
    if (!owns(post, ownerOf(args.device))) throw new ConvexError("That post isn't here any more")
    const refused = wordRefused(args.caption)
    if (refused) throw new ConvexError(notAllowed("caption", refused))
    await ctx.db.patch("posts", post._id, {
      caption: tidy(args.caption, LONGEST_PROFILE.caption, CAPTION_LINES),
      canLike: args.canLike,
      canRate: args.canRate,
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
    if (owns(post, ownerOf(args.device))) await drop(ctx, post)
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
  for (const post of await postsOf(ctx, of)) await drop(ctx, post)
}

/** Deletes a post, its selfie, and what people made of it. */
export async function drop(ctx: MutationCtx, post: Doc<"posts">): Promise<void> {
  await deleteFiles(ctx, [post.selfieId])
  await settleReports(ctx, { post: post._id }, "gone")
  await ctx.db.delete("posts", post._id)
  await forgetReactionsTo(ctx, post)
}

// Reactions that are going are swept up a batch at a time, on their own:
// there can be more of them than one call can delete.
const SWEEP = 200

/** For a post that's going. Its counts say if there's anything to sweep. */
export async function forgetReactionsTo(ctx: MutationCtx, post: Doc<"posts">): Promise<void> {
  if (post.likes || post.raters) await ctx.scheduler.runAfter(0, internal.posts.sweepPost, { post: post._id })
}

export const sweepPost = internalMutation({
  args: { post: v.id("posts") },
  returns: v.null(),
  handler: async (ctx, args) => {
    const rows = await ctx.db
      .query("reactions")
      .withIndex("by_post", (q) => q.eq("post", args.post))
      .take(SWEEP)
    for (const row of rows) await ctx.db.delete("reactions", row._id)
    const notices = await ctx.db
      .query("notices")
      .withIndex("by_post", (q) => q.eq("post", args.post))
      .take(SWEEP)
    for (const notice of notices) await ctx.db.delete("notices", notice._id)
    if (rows.length === SWEEP || notices.length === SWEEP) await ctx.scheduler.runAfter(0, internal.posts.sweepPost, args)
    return null
  },
})

/** For a profile that's going: what they made of everyone's posts. */
export const sweepPerson = internalMutation({
  args: { by: v.id("profiles") },
  returns: v.null(),
  handler: async (ctx, args) => {
    const rows = await ctx.db
      .query("reactions")
      .withIndex("by_person", (q) => q.eq("by", args.by))
      .take(SWEEP)
    for (const row of rows) await change(ctx, row, row.post, args.by, { liked: false, stars: null })
    if (rows.length === SWEEP) await ctx.scheduler.runAfter(0, internal.posts.sweepPerson, args)
    return null
  },
})

/**
 * What someone makes of a post from now on. The only thing that changes a
 * reaction on a post that's staying, so the post's counts always go by them.
 */
async function change(
  ctx: MutationCtx,
  row: Doc<"reactions"> | null,
  postId: Id<"posts">,
  by: Id<"profiles">,
  to: { liked?: boolean; stars?: number | null }
): Promise<void> {
  const was = { liked: row?.liked === true, stars: row?.stars ?? null }
  const now = { liked: to.liked ?? was.liked, stars: to.stars === undefined ? was.stars : to.stars }
  if (now.liked === was.liked && now.stars === was.stars) return
  const fields = { liked: now.liked || undefined, stars: now.stars ?? undefined }
  if (!now.liked && now.stars === null) await ctx.db.delete("reactions", row!._id)
  else if (row) await ctx.db.patch("reactions", row._id, fields)
  else await ctx.db.insert("reactions", { post: postId, by, ...fields })

  const post = await ctx.db.get("posts", postId)
  if (!post) return
  // Its closet's told (convex/notices.ts): of a like, who by; of a rating,
  // only that there is one. A rating that's changed isn't news.
  if (now.liked && !was.liked) await likedNotice(ctx, post, by)
  if (was.liked && !now.liked) await forgetNotice(ctx, { kind: "liked", post: postId, from: by })
  if (now.stars !== null && was.stars === null) await ratedNotice(ctx, post)
  if (now.stars === null && was.stars !== null && (post.raters ?? 0) <= 1) await forgetNotice(ctx, { kind: "rated", post: postId })
  const plus = (count: number | undefined, by: number) => Math.max(0, (count ?? 0) + by)
  await ctx.db.patch("posts", postId, {
    likes: plus(post.likes, Number(now.liked) - Number(was.liked)),
    raters: plus(post.raters, Number(now.stars !== null) - Number(was.stars !== null)),
    stars: plus(post.stars, (now.stars ?? 0) - (was.stars ?? 0)),
  })
}

const reactionOf = (ctx: QueryCtx | MutationCtx, post: Id<"posts">, by: Id<"profiles">) =>
  ctx.db
    .query("reactions")
    .withIndex("by_post", (q) => q.eq("post", post).eq("by", by))
    .first()

/** A post, for someone about to react to it: only one they can see, and not their own. */
async function toReactTo(ctx: MutationCtx, device: string, id: Id<"posts">) {
  const me = await profileOf(ctx, ownerOf(device))
  if (!me) throw new ConvexError(NO_PROFILE)
  const post = await ctx.db.get("posts", id)
  const theirs = post && (await profileOf(ctx, post.owner))
  const seen = theirs && (await seenBy(ctx, device, theirs.username))
  if (!post || !seen?.canSee) throw new ConvexError("That post isn't here any more")
  if (seen.you) throw new ConvexError("This one's yours")
  return { me, post }
}

/** The heart: on, or off again. */
export const like = mutation({
  args: { device: v.string(), id: v.id("posts"), liked: v.boolean() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const { me, post } = await toReactTo(ctx, args.device, args.id)
    if (!post.canLike) throw new ConvexError("Likes are off for this post")
    await change(ctx, await reactionOf(ctx, post._id, me._id), post._id, me._id, { liked: args.liked })
    return null
  },
})

/** Stars, 1 to 5; again to change them, or null to take them back. */
export const rate = mutation({
  args: { device: v.string(), id: v.id("posts"), stars: v.union(v.number(), v.null()) },
  returns: v.null(),
  handler: async (ctx, args) => {
    if (args.stars !== null && (!Number.isInteger(args.stars) || args.stars < 1 || args.stars > 5)) {
      throw new ConvexError("Give it 1 to 5 stars")
    }
    const { me, post } = await toReactTo(ctx, args.device, args.id)
    if (!post.canRate) throw new ConvexError("Star ratings are off for this post")
    await change(ctx, await reactionOf(ctx, post._id, me._id), post._id, me._id, { stars: args.stars })
    return null
  },
})

// The most of who likes a post that's shown, and looked through for them.
const MOST_LIKERS = 200
const LOOKED_THROUGH = 2000

/**
 * Who likes a post, the newest first: only for the closet that posted it, and
 * null for anyone else, or with its likes off. Without anyone who's blocked
 * it, or it's blocked, since. Nothing of any stars.
 */
export const likers = query({
  args: { device: v.string(), id: v.id("posts") },
  returns: v.union(v.null(), v.array(vCard)),
  handler: async (ctx, args) => {
    const owner = ownerOf(args.device)
    const post = await ctx.db.get("posts", args.id)
    if (!owns(post, owner) || !post.canLike) return null
    const liked = (
      await ctx.db
        .query("reactions")
        .withIndex("by_post", (q) => q.eq("post", post._id))
        .take(LOOKED_THROUGH)
    )
      .filter((row) => row.liked)
      .sort((a, b) => b._creationTime - a._creationTime)
    const people = []
    for (const row of liked) {
      if (people.length === MOST_LIKERS) break
      const person = await ctx.db.get("profiles", row.by)
      if (!person || (await hasBlocked(ctx, person.owner, owner)) || (await hasBlocked(ctx, owner, person.owner))) continue
      people.push(await cardOf(ctx, person))
    }
    return people
  },
})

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
 * A post as whoever's looking is shown it: what its piece or outfit is now,
 * and what they, or its own closet, can know of its likes and stars. `seen`
 * is its profile as they see it (seenBy, convex/profiles.ts), which has to
 * have said they can. null when there's nothing left to show.
 */
export async function shownTo(ctx: QueryCtx, seen: Seen, post: Doc<"posts">) {
  const owner = seen.profile.owner
  if (!seen.canSee || post.owner !== owner) return null
  const reactable = post.canLike || post.canRate
  const given = reactable && seen.viewer && !seen.you ? await reactionOf(ctx, post._id, seen.viewer._id) : null
  const about = {
    _id: post._id,
    caption: post.caption ?? null,
    createdAt: post.createdAt,
    // null when it can't be liked, or given stars.
    likes: post.canLike ? { count: post.likes ?? 0, yours: given?.liked === true } : null,
    stars: post.canRate
      ? {
          yours: given?.stars ?? null,
          // Its own closet's to see.
          raters: seen.you ? (post.raters ?? 0) : null,
          average: seen.you && post.raters ? (post.stars ?? 0) / post.raters : null,
        }
      : null,
  }
  if (post.itemId) {
    const item = await ctx.db.get("items", post.itemId)
    if (!owns(item, owner)) return null
    const [frontSmall, backSmall] = [smallCopyOf(item, "front"), smallCopyOf(item, "back")]
    return {
      ...about,
      kind: "PIECE" as const,
      // Where it is in the closet, for the closet itself.
      source: seen.you ? (item._id as string) : null,
      code: item.code,
      name: (seen.you ? item.name : forOthers(item.name)) ?? null,
      brand: (seen.you ? item.brand : forOthers(item.brand)) ?? null,
      category: item.category,
      subcategory: item.subcategory ?? null,
      frontImageUrl: item.frontImageId ? await ctx.storage.getUrl(item.frontImageId) : null,
      backImageUrl: item.backImageId ? await ctx.storage.getUrl(item.backImageId) : null,
      frontSmallUrl: frontSmall ? await ctx.storage.getUrl(frontSmall) : null,
      backSmallUrl: backSmall ? await ctx.storage.getUrl(backSmall) : null,
      backFirst: item.backFirst === true,
      needsFlip: item.needsFlip === true,
    }
  }
  const outfit = post.outfitId ? await ctx.db.get("outfits", post.outfitId) : null
  if (!owns(outfit, owner)) return null
  const pieces = await piecesOf(ctx, owner, outfit)
  const { name, tags } = outfitShown(outfit, seen.you)
  return {
    ...about,
    kind: "OUTFIT" as const,
    source: seen.you ? (outfit._id as string) : null,
    name: name ?? null,
    tags,
    ...(post.selfieId ? { selfieUrl: await ctx.storage.getUrl(post.selfieId) } : {}),
    pictureUrl: await pictureUrlOf(ctx, outfit, pieces),
    pieces: piecesShown(pieces, seen.you),
  }
}

/** One post, to open from a notification or an address. null for anyone who can't see it. */
export const one = query({
  args: { device: v.string(), id: v.string() },
  handler: async (ctx, args) => {
    const id = ctx.db.normalizeId("posts", args.id)
    const post = id && (await ctx.db.get("posts", id))
    const theirs = post && (await profileOf(ctx, post.owner))
    const seen = theirs && (await seenBy(ctx, args.device, theirs.username))
    return post && seen?.canSee ? await shownTo(ctx, seen, post) : null
  },
})

/**
 * The newest `limit` posts on someone's profile, and how many there are in
 * all. null for someone who can't see them. (`kind`, one or the other alone,
 * is only for pages opened before the profile showed them together.)
 */
export const list = query({
  args: {
    device: v.string(),
    username: v.string(),
    kind: v.optional(v.union(v.literal("OUTFIT"), v.literal("PIECE"))),
    limit: v.number(),
  },
  handler: async (ctx, args) => {
    const seen = await seenBy(ctx, args.device, args.username)
    if (!seen?.canSee) return null
    const owner = seen.profile.owner
    const limit = Math.min(LIMITS.posts, Math.max(1, Math.floor(args.limit) || 1))
    const rows = (
      await ctx.db
        .query("posts")
        .withIndex("by_owner", (q) => q.eq("owner", owner))
        .order("desc")
        .collect()
    ).filter((post) => !args.kind || args.kind === (post.itemId ? "PIECE" : "OUTFIT"))

    const posts = []
    for (const post of rows.slice(0, limit)) {
      const shown = await shownTo(ctx, seen, post)
      if (shown) posts.push(shown)
    }
    return { posts, total: rows.length }
  },
})
