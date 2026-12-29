import { internalMutation, mutation, query, type MutationCtx, type QueryCtx } from "./_generated/server"
import { internal } from "./_generated/api"
import type { Doc, Id } from "./_generated/dataModel"
import { v } from "convex/values"
import { ownerOf, owns } from "./device"
import { smallCopyOf } from "./files"
import { pictureUrlOf, piecesOf } from "./outfits"
import { vCard } from "./profileRules"
import { cardOf, hasBlocked, profileOf } from "./profiles"
import { reportsWaiting } from "./reports"

// NOTIFICATIONS: the bell at the top of the main pages
// (components/NotificationBell.tsx). What's happened to a profile, for its
// own closet and nobody else:
//
//   asked      someone's waiting to follow it. Read straight off `follows`, so
//              it's there for exactly as long as there's something to answer
//   followed   someone's following it, without having to ask
//   accepted   someone it asked has said yes
//   liked      someone's liked a post of its, and who
//   rated      a post of its has a new rating, and never who by: stars are
//              given without a name (convex/posts.ts), so there's none in the
//              notice, here or on its way to the browser. One a post, however
//              many rate it
//
// Written where each thing happens (setFollow in convex/profiles.ts, change
// in convex/posts.ts) and taken back with it: an unlike, an unfollow, a post
// or a profile that's deleted. Nobody's told of being unfollowed or blocked.

// The most the list shows of each, newest first, and that are kept.
const MOST_SHOWN = 50
const MOST_KEPT = 200
const SWEEP = 200

type Kind = Doc<"notices">["kind"]

/** Takes notices back: from someone to someone, or of a post. */
export async function forgetNotice(
  ctx: MutationCtx,
  { kind, from, to, post }: { kind: Kind; from?: Id<"profiles">; to?: Id<"profiles">; post?: Id<"posts"> }
): Promise<void> {
  const rows = to
    ? await ctx.db
        .query("notices")
        .withIndex("by_from", (q) => q.eq("from", from).eq("to", to))
        .collect()
    : await ctx.db
        .query("notices")
        .withIndex("by_post", (q) => q.eq("post", post).eq("kind", kind))
        .collect()
  for (const row of rows) {
    if (row.kind === kind && row.from === from) await ctx.db.delete("notices", row._id)
  }
}

/** For setFollow: what a follow that's changed is news of, and to whom. */
export async function followNotices(
  ctx: MutationCtx,
  follower: Id<"profiles">,
  followed: Id<"profiles">,
  was: "asked" | "following" | null,
  now: "asked" | "following" | null
): Promise<void> {
  if (now === "following") {
    // Asked first: they're told it's a yes, and whoever said it needn't be.
    if (was === "asked") await ctx.db.insert("notices", { to: follower, kind: "accepted", from: followed, at: Date.now() })
    else await ctx.db.insert("notices", { to: followed, kind: "followed", from: follower, at: Date.now() })
    return
  }
  if (was !== "following") return
  await forgetNotice(ctx, { kind: "accepted", from: followed, to: follower })
  await forgetNotice(ctx, { kind: "followed", from: follower, to: followed })
}

export async function likedNotice(ctx: MutationCtx, post: Doc<"posts">, from: Id<"profiles">): Promise<void> {
  const to = await profileOf(ctx, post.owner)
  if (to && to._id !== from) await ctx.db.insert("notices", { to: to._id, kind: "liked", from, post: post._id, at: Date.now() })
}

export async function ratedNotice(ctx: MutationCtx, post: Doc<"posts">): Promise<void> {
  const to = await profileOf(ctx, post.owner)
  if (!to) return
  const before = await ctx.db
    .query("notices")
    .withIndex("by_post", (q) => q.eq("post", post._id).eq("kind", "rated"))
    .first()
  if (before) await ctx.db.patch("notices", before._id, { at: Date.now() })
  else await ctx.db.insert("notices", { to: to._id, kind: "rated", post: post._id, at: Date.now() })
}

const askedOf = (ctx: QueryCtx, profile: Doc<"profiles">) =>
  ctx.db
    .query("follows")
    .withIndex("by_followed", (q) => q.eq("followed", profile._id).eq("status", "asked"))
    .order("desc")

const noticesOf = (ctx: QueryCtx, profile: Doc<"profiles">) =>
  ctx.db
    .query("notices")
    .withIndex("by_to", (q) => q.eq("to", profile._id))
    .order("desc")

/** Whether anything's new since the list was last opened: the bell's dot. */
export const anyNew = query({
  args: { device: v.string() },
  returns: v.boolean(),
  handler: async (ctx, args) => {
    const me = await profileOf(ctx, ownerOf(args.device))
    if (!me) return false
    const since = me.noticesSeenAt ?? 0
    const [notice, asked] = [await noticesOf(ctx, me).first(), await askedOf(ctx, me).first()]
    return (notice?.at ?? 0) > since || (asked?._creationTime ?? 0) > since || (await reportsWaiting(ctx, me)).at > since
  },
})

/** What a notice shows of a post of your own: its name, and a small picture. */
export async function postShown(ctx: QueryCtx, owner: string, id: Id<"posts">) {
  const post = await ctx.db.get("posts", id)
  if (post?.owner !== owner) return null
  if (post.itemId) {
    const item = await ctx.db.get("items", post.itemId)
    if (!owns(item, owner)) return null
    const side = (item.backFirst && item.backImageId) || !item.frontImageId ? "back" : "front"
    const file = smallCopyOf(item, side) ?? (side === "back" ? item.backImageId : item.frontImageId)
    return { _id: post._id, kind: "PIECE" as const, name: item.name ?? item.code, pictureUrl: file ? await ctx.storage.getUrl(file) : null }
  }
  const outfit = post.outfitId ? await ctx.db.get("outfits", post.outfitId) : null
  if (!owns(outfit, owner)) return null
  const pieces = await piecesOf(ctx, owner, outfit)
  const first = pieces.find((piece) => piece.frontImageUrl)
  const pictureUrl = (await pictureUrlOf(ctx, outfit, pieces)) ?? first?.frontSmallUrl ?? first?.frontImageUrl ?? null
  return { _id: post._id, kind: "OUTFIT" as const, name: outfit.name ?? null, pictureUrl }
}

const nullable = <T extends ReturnType<typeof v.string> | ReturnType<typeof v.number>>(of: T) => v.union(of, v.null())

/**
 * Everything the list shows, for the profile's own closet: who's waiting to
 * follow, then what's happened, newest first. `seenAt` is when it was last
 * opened. null without a profile, which is what anything happens to.
 */
export const list = query({
  args: { device: v.string() },
  returns: v.union(
    v.null(),
    v.object({
      seenAt: v.number(),
      requests: v.array(v.object({ at: v.number(), person: vCard })),
      // For a moderator (convex/reports.ts); none for anyone else.
      reports: v.object({ count: v.number(), at: v.number() }),
      notices: v.array(
        v.object({
          _id: v.id("notices"),
          at: v.number(),
          kind: v.union(v.literal("followed"), v.literal("accepted"), v.literal("liked"), v.literal("rated")),
          // Whoever did it; null for a rating, which doesn't say.
          person: v.union(v.null(), vCard),
          post: v.union(
            v.null(),
            v.object({ _id: v.id("posts"), kind: v.union(v.literal("PIECE"), v.literal("OUTFIT")), name: nullable(v.string()), pictureUrl: nullable(v.string()) })
          ),
        })
      ),
    })
  ),
  handler: async (ctx, args) => {
    const owner = ownerOf(args.device)
    const me = await profileOf(ctx, owner)
    if (!me) return null

    const requests = []
    for (const row of await askedOf(ctx, me).take(MOST_SHOWN)) {
      const person = await ctx.db.get("profiles", row.follower)
      if (person) requests.push({ at: row._creationTime, person: await cardOf(ctx, person) })
    }

    const notices = []
    for (const { _id, at, kind, from, post } of await noticesOf(ctx, me).take(MOST_SHOWN)) {
      const person = from ? await ctx.db.get("profiles", from) : null
      // Gone since, or one of you's blocked the other.
      if (from && (!person || (await hasBlocked(ctx, owner, person.owner)) || (await hasBlocked(ctx, person.owner, owner)))) continue
      const shown = post ? await postShown(ctx, owner, post) : null
      if (post && !shown) continue
      notices.push({ _id, at, kind, person: person && (await cardOf(ctx, person)), post: shown })
    }
    return { seenAt: me.noticesSeenAt ?? 0, requests, reports: await reportsWaiting(ctx, me), notices }
  },
})

/** The list's been opened: nothing in it is new any more. The oldest, past what's kept, go. */
export const seen = mutation({
  args: { device: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const me = await profileOf(ctx, ownerOf(args.device))
    if (!me) return null
    await ctx.db.patch("profiles", me._id, { noticesSeenAt: Date.now() })
    const kept = await noticesOf(ctx, me).take(MOST_KEPT + SWEEP)
    for (const notice of kept.slice(MOST_KEPT)) await ctx.db.delete("notices", notice._id)
    return null
  },
})

/** For a profile that's going: its notices, and everyone else's about it. */
export const sweep = internalMutation({
  args: { profile: v.id("profiles") },
  returns: v.null(),
  handler: async (ctx, args) => {
    const to = await ctx.db
      .query("notices")
      .withIndex("by_to", (q) => q.eq("to", args.profile))
      .take(SWEEP)
    const from = await ctx.db
      .query("notices")
      .withIndex("by_from", (q) => q.eq("from", args.profile))
      .take(SWEEP)
    for (const id of new Set([...to, ...from].map((notice) => notice._id))) await ctx.db.delete("notices", id)
    if (to.length === SWEEP || from.length === SWEEP) await ctx.scheduler.runAfter(0, internal.notices.sweep, args)
    return null
  },
})
