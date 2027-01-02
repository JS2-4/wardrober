import { query, type QueryCtx } from "./_generated/server"
import type { Doc } from "./_generated/dataModel"
import { v } from "convex/values"
import { ownerOf } from "./device"
import { MOST_FOLLOWING } from "./follows"
import { shownTo } from "./posts"
import { cardOf, profileOf, seenBy, type Seen } from "./profiles"

// THE FEED (app/feed): what you and the people you follow have posted, newest
// first, and nothing else. Who can see what is the profile's own rule (seenBy,
// convex/profiles.ts): a post's in it only while its page would show it.

// How many of someone's posts are read at a time, as the feed needs them.
const AT_A_TIME = 4
export const LONGEST_FEED = 200

/** Someone's posts, newest first, a few at a time. */
function postsBy(ctx: QueryCtx, owner: string) {
  let ready: Doc<"posts">[] = []
  let done = false
  let before = Infinity
  const more = async () => {
    if (ready.length > 0 || done) return
    ready = await ctx.db
      .query("posts")
      .withIndex("by_owner", (q) => (before === Infinity ? q.eq("owner", owner) : q.eq("owner", owner).lt("_creationTime", before)))
      .order("desc")
      .take(AT_A_TIME)
    done = ready.length < AT_A_TIME
    if (ready.length > 0) before = ready[ready.length - 1]._creationTime
  }
  return {
    next: async () => {
      await more()
      return ready[0] ?? null
    },
    take: () => ready.shift()!,
  }
}

/**
 * The newest `limit` posts of this closet's profile and everyone it follows,
 * each with who it's by, and whether there are more. `following`: how many people
 * it follows. null without a profile, which following takes.
 */
export const list = query({
  args: { device: v.string(), limit: v.number() },
  handler: async (ctx, args) => {
    const me = await profileOf(ctx, ownerOf(args.device))
    if (!me) return null
    const limit = Math.min(LONGEST_FEED, Math.max(1, Math.floor(args.limit) || 1))
    const rows = await ctx.db
      .query("follows")
      .withIndex("by_follower", (q) => q.eq("follower", me._id).eq("status", "following"))
      .take(MOST_FOLLOWING)

    // Everyone's posts side by side, the newest of them all taken each time.
    type Author = {
      profile: Doc<"profiles">
      posts: ReturnType<typeof postsBy>
      newest: Doc<"posts"> | null
      // Asked once the first of their posts is about to be shown.
      seen?: Seen | null
      card?: Awaited<ReturnType<typeof cardOf>>
    }
    const authors: Author[] = []
    for (const profile of [me, ...(await Promise.all(rows.map((row) => ctx.db.get("profiles", row.followed))))]) {
      if (!profile) continue
      const posts = postsBy(ctx, profile.owner)
      authors.push({ profile, posts, newest: await posts.next() })
    }
    const posts = []
    let more = false
    for (;;) {
      let next: Author | null = null
      for (const author of authors) {
        if (author.newest && (!next?.newest || author.newest.createdAt > next.newest.createdAt)) next = author
      }
      if (!next) break
      if (next.seen === undefined) next.seen = await seenBy(ctx, args.device, next.profile.username)
      if (!next.seen?.canSee) {
        next.newest = null
        continue
      }
      if (posts.length === limit) {
        more = limit < LONGEST_FEED
        break
      }
      const shown = await shownTo(ctx, next.seen, next.posts.take())
      next.newest = await next.posts.next()
      if (!shown) continue
      next.card ??= await cardOf(ctx, next.profile)
      posts.push({ ...shown, by: { ...next.card, isPrivate: next.profile.isPrivate } })
    }
    return { posts, more, following: rows.length }
  },
})
