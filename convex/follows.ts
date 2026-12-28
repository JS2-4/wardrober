import { mutation, query, type MutationCtx } from "./_generated/server"
import type { Doc } from "./_generated/dataModel"
import { ConvexError, v } from "convex/values"
import { ownerOf } from "./device"
import { cardOf, hasBlocked, MOST_FOLLOWERS, mustSee, NO_PROFILE, profileOf, seenBy, setFollow, vCard } from "./profiles"

// Following people's profiles (convex/profiles.ts), and blocking them.
//
// Following a public profile is at once; a private one is asked, and its
// owner says yes or no. It takes a profile of your own, so whoever's followed
// can see who by. Either side can end it. Blocking someone ends it both ways,
// and from then on they're told your profile doesn't exist.

export const MOST_FOLLOWING = 500
// People one closet can follow, or ask to, in a day (UTC, as AI's are), so a
// script can't ask everyone.
export const FOLLOWS_A_DAY = 60
const MOST_BLOCKED = 500
// The most a list shows, newest first.
const MOST_LISTED = 200

async function myProfile(ctx: MutationCtx, device: string): Promise<Doc<"profiles">> {
  const profile = await profileOf(ctx, ownerOf(device))
  if (!profile) throw new ConvexError(NO_PROFILE)
  return profile
}

/** Someone, by username, for the closet they follow or are blocked by to act on. */
async function other(ctx: MutationCtx, username: string): Promise<Doc<"profiles"> | null> {
  return await ctx.db
    .query("profiles")
    .withIndex("by_username", (q) => q.eq("username", username.toLowerCase()))
    .first()
}

/** FOLLOW: follows a public profile, or asks a private one. */
export const follow = mutation({
  args: { device: v.string(), username: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const me = await myProfile(ctx, args.device)
    const { profile, you, relation, youBlocked } = await mustSee(ctx, args.device, args.username)
    if (you) throw new ConvexError("That's you")
    if (youBlocked) throw new ConvexError("You've blocked them. Unblock them first")
    if (relation !== "none") return null
    if (me.following >= MOST_FOLLOWING) throw new ConvexError(`You can follow up to ${MOST_FOLLOWING} people`)
    if (profile.followers >= MOST_FOLLOWERS) throw new ConvexError("They have all the followers they can")

    const day = new Date().toISOString().slice(0, 10)
    const used = await ctx.db
      .query("aiUse")
      .withIndex("by_day_owner_kind", (q) => q.eq("day", day).eq("owner", me.owner).eq("kind", "follow"))
      .unique()
    if ((used?.count ?? 0) >= FOLLOWS_A_DAY) throw new ConvexError("That's a lot of people for one day. Try again tomorrow")
    if (used) await ctx.db.patch("aiUse", used._id, { count: used.count + 1 })
    else await ctx.db.insert("aiUse", { day, owner: me.owner, kind: "follow", count: 1 })

    await setFollow(ctx, me._id, profile._id, profile.isPrivate ? "asked" : "following")
    return null
  },
})

/** UNFOLLOW, or taking back having asked. */
export const unfollow = mutation({
  args: { device: v.string(), username: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const me = await myProfile(ctx, args.device)
    const them = await other(ctx, args.username)
    if (them) await setFollow(ctx, me._id, them._id, null)
    return null
  },
})

/** Yes or no to someone who's asked to follow. */
export const answer = mutation({
  args: { device: v.string(), username: v.string(), accept: v.boolean() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const me = await myProfile(ctx, args.device)
    const them = await other(ctx, args.username)
    if (!them) return null
    const asked = await ctx.db
      .query("follows")
      .withIndex("by_pair", (q) => q.eq("follower", them._id).eq("followed", me._id))
      .first()
    // Taken back since, or answered already: a yes can't make a follower of
    // someone who isn't asking.
    if (asked?.status !== "asked") return null
    if (args.accept && me.followers >= MOST_FOLLOWERS) throw new ConvexError("You have all the followers a profile can")
    await setFollow(ctx, them._id, me._id, args.accept ? "following" : null)
    return null
  },
})

/** REMOVE a follower. They aren't told. */
export const removeFollower = mutation({
  args: { device: v.string(), username: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const me = await myProfile(ctx, args.device)
    const them = await other(ctx, args.username)
    if (them) await setFollow(ctx, them._id, me._id, null)
    return null
  },
})

/** How many have asked to follow, up to 99, for PROFILE's dot and its row. */
export const waiting = query({
  args: { device: v.string() },
  returns: v.number(),
  handler: async (ctx, args) => {
    const me = await profileOf(ctx, ownerOf(args.device))
    if (!me) return 0
    const asked = await ctx.db
      .query("follows")
      .withIndex("by_followed", (q) => q.eq("followed", me._id).eq("status", "asked"))
      .take(99)
    return asked.length
  },
})

/** Who's asked to follow, newest first. Only the profile's own closet can ask. */
export const requests = query({
  args: { device: v.string() },
  returns: v.array(vCard),
  handler: async (ctx, args) => {
    const me = await profileOf(ctx, ownerOf(args.device))
    if (!me) return []
    const asked = await ctx.db
      .query("follows")
      .withIndex("by_followed", (q) => q.eq("followed", me._id).eq("status", "asked"))
      .order("desc")
      .take(MOST_LISTED)
    const people = await Promise.all(asked.map((row) => ctx.db.get("profiles", row.follower)))
    return await Promise.all(people.filter((person) => person !== null).map((person) => cardOf(ctx, person)))
  },
})

/**
 * Who follows a profile, or who it follows, newest first: for whoever can see
 * its posts. Without anyone who's blocked the one asking. null otherwise.
 */
export const people = query({
  args: { device: v.string(), username: v.string(), list: v.union(v.literal("followers"), v.literal("following")) },
  returns: v.union(v.null(), v.array(vCard)),
  handler: async (ctx, args) => {
    const seen = await seenBy(ctx, args.device, args.username)
    if (!seen?.canSee) return null
    const id = seen.profile._id
    const rows =
      args.list === "followers"
        ? await ctx.db
            .query("follows")
            .withIndex("by_followed", (q) => q.eq("followed", id).eq("status", "following"))
            .order("desc")
            .take(MOST_LISTED)
        : await ctx.db
            .query("follows")
            .withIndex("by_follower", (q) => q.eq("follower", id).eq("status", "following"))
            .order("desc")
            .take(MOST_LISTED)
    const owner = ownerOf(args.device)
    const cards = []
    for (const row of rows) {
      const person = await ctx.db.get("profiles", args.list === "followers" ? row.follower : row.followed)
      if (!person || (await hasBlocked(ctx, person.owner, owner))) continue
      cards.push(await cardOf(ctx, person))
    }
    return cards
  },
})

/** BLOCK: neither follows the other, and they can't find this profile. */
export const block = mutation({
  args: { device: v.string(), username: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const me = await myProfile(ctx, args.device)
    const them = await other(ctx, args.username)
    if (!them || them._id === me._id) return null
    await setFollow(ctx, me._id, them._id, null)
    await setFollow(ctx, them._id, me._id, null)
    if (await hasBlocked(ctx, me.owner, them.owner)) return null
    const all = await ctx.db
      .query("blocks")
      .withIndex("by_owner", (q) => q.eq("owner", me.owner))
      .take(MOST_BLOCKED)
    if (all.length >= MOST_BLOCKED) throw new ConvexError(`You can block up to ${MOST_BLOCKED} people`)
    await ctx.db.insert("blocks", { owner: me.owner, blocked: them.owner })
    return null
  },
})

export const unblock = mutation({
  args: { device: v.string(), username: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const owner = ownerOf(args.device)
    const them = await other(ctx, args.username)
    if (!them) return null
    const rows = await ctx.db
      .query("blocks")
      .withIndex("by_owner", (q) => q.eq("owner", owner).eq("blocked", them.owner))
      .collect()
    for (const row of rows) await ctx.db.delete("blocks", row._id)
    return null
  },
})

/** Who this closet's blocked, to unblock them. Only those with a profile now. */
export const blocked = query({
  args: { device: v.string() },
  returns: v.array(vCard),
  handler: async (ctx, args) => {
    const owner = ownerOf(args.device)
    const rows = await ctx.db
      .query("blocks")
      .withIndex("by_owner", (q) => q.eq("owner", owner))
      .order("desc")
      .take(MOST_LISTED)
    const people = await Promise.all(rows.map((row) => profileOf(ctx, row.blocked)))
    return await Promise.all(people.filter((person) => person !== null).map((person) => cardOf(ctx, person)))
  },
})
