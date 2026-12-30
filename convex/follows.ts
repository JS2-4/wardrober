import { mutation, query, type MutationCtx, type QueryCtx } from "./_generated/server"
import type { Doc, Id } from "./_generated/dataModel"
import { ConvexError, v } from "convex/values"
import { ownerOf } from "./device"
import { cardOf, followOf, hasBlocked, MOST_FOLLOWERS, mustSee, NO_PROFILE, profileOf, seenBy, setFollow } from "./profiles"
import { vCard } from "./profileRules"

// Following people's profiles (convex/profiles.ts), finding them and having
// them suggested (PEOPLE, on the feed), and blocking them.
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
 * its posts. Without anyone who's blocked the one asking. null otherwise. Only
 * for pages opened before a profile stopped listing them; your own are in
 * `circle`, below.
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

// Someone in PEOPLE: who they are, and what you are to each other.
const vPerson = v.object({
  ...vCard.fields,
  isPrivate: v.boolean(),
  relation: v.union(v.literal("none"), v.literal("asked"), v.literal("following")),
  followsYou: v.boolean(),
})

/** Someone as `me` knows them. null for either of you having blocked the other. */
async function known(ctx: QueryCtx, me: Doc<"profiles">, them: Doc<"profiles">) {
  if ((await hasBlocked(ctx, them.owner, me.owner)) || (await hasBlocked(ctx, me.owner, them.owner))) return null
  return {
    ...(await cardOf(ctx, them)),
    isPrivate: them.isPrivate,
    relation: (await followOf(ctx, me._id, them._id))?.status ?? ("none" as const),
    followsYou: (await followOf(ctx, them._id, me._id))?.status === "following",
  }
}

/**
 * Your own followers, or who you follow, those you've asked first. null
 * without a profile.
 */
export const circle = query({
  args: { device: v.string(), list: v.union(v.literal("followers"), v.literal("following")) },
  returns: v.union(v.null(), v.array(vPerson)),
  handler: async (ctx, args) => {
    const me = await profileOf(ctx, ownerOf(args.device))
    if (!me) return null
    const mine = (status: "asked" | "following") =>
      ctx.db
        .query("follows")
        .withIndex("by_follower", (q) => q.eq("follower", me._id).eq("status", status))
        .order("desc")
        .take(MOST_LISTED)
    const ids =
      args.list === "following"
        ? [...(await mine("asked")), ...(await mine("following"))].map((row) => row.followed)
        : (
            await ctx.db
              .query("follows")
              .withIndex("by_followed", (q) => q.eq("followed", me._id).eq("status", "following"))
              .order("desc")
              .take(MOST_LISTED)
          ).map((row) => row.follower)
    const people = []
    for (const id of ids) {
      const them = await ctx.db.get("profiles", id)
      const person = them && (await known(ctx, me, them))
      if (person) people.push(person)
    }
    return people
  },
})

// The fewest letters a search takes, and the most people it finds.
export const SHORTEST_SEARCH = 2
const MOST_FOUND = 20

/**
 * PEOPLE's search: those whose username starts with what's typed, then those
 * with it in their name. It shows no more of anyone than opening their
 * profile does, takes a profile of your own, and never finds someone who's
 * blocked you, or you them.
 */
export const search = query({
  args: { device: v.string(), text: v.string() },
  returns: v.union(v.null(), v.array(vPerson)),
  handler: async (ctx, args) => {
    const me = await profileOf(ctx, ownerOf(args.device))
    if (!me) return null
    const text = args.text.trim().replace(/^@/, "").slice(0, 60)
    if (text.length < SHORTEST_SEARCH) return []
    const start = text.toLowerCase()
    const byUsername = /^[a-z0-9._]+$/.test(start)
      ? await ctx.db
          .query("profiles")
          .withIndex("by_username", (q) => q.gte("username", start).lt("username", `${start}\uffff`))
          .take(MOST_FOUND)
      : []
    const byName = await ctx.db
      .query("profiles")
      .withSearchIndex("by_name", (q) => q.search("name", text))
      .take(MOST_FOUND)
    const found = new Map([...byUsername, ...byName].map((them) => [them._id, them]))
    const people = []
    for (const them of found.values()) {
      if (them._id === me._id || people.length === MOST_FOUND) continue
      const person = await known(ctx, me, them)
      if (person) people.push(person)
    }
    return people
  },
})

// The most people suggested, and how many are looked through to find them:
// those you follow, who each of them follows, and the newest profiles.
export const MOST_SUGGESTED = 10
const LOOKED_THROUGH = 40
const NEWEST = 100

/**
 * SUGGESTED: people to follow that you don't yet. First your followers, then
 * whoever the people you follow do, most of them first, then public profiles.
 *
 * A private profile only comes up in the first two, where you could have come
 * across it already: in your own followers, or in a list of someone's that
 * you're let see. `through` is who you follow that follows them, from those
 * same lists. Nobody who's blocked you, or you them, or who's switched off
 * SUGGEST MY PROFILE. null without a profile.
 */
export const suggested = query({
  args: { device: v.string() },
  returns: v.union(v.null(), v.array(v.object({ ...vPerson.fields, through: v.array(v.string()) }))),
  handler: async (ctx, args) => {
    const me = await profileOf(ctx, ownerOf(args.device))
    if (!me) return null
    const followedBy = async (id: Id<"profiles">, status: "asked" | "following", most: number) =>
      (
        await ctx.db
          .query("follows")
          .withIndex("by_follower", (q) => q.eq("follower", id).eq("status", status))
          .order("desc")
          .take(most)
      ).map((row) => row.followed)
    const following = await followedBy(me._id, "following", MOST_FOLLOWING)
    const not = new Set([me._id, ...following, ...(await followedBy(me._id, "asked", MOST_FOLLOWING))])

    const through = new Map<Id<"profiles">, Id<"profiles">[]>()
    for (const friend of following.slice(0, LOOKED_THROUGH)) {
      for (const id of await followedBy(friend, "following", LOOKED_THROUGH)) {
        if (!not.has(id)) through.set(id, [...(through.get(id) ?? []), friend])
      }
    }
    const followers = await ctx.db
      .query("follows")
      .withIndex("by_followed", (q) => q.eq("followed", me._id).eq("status", "following"))
      .order("desc")
      .take(LOOKED_THROUGH)

    const people: (NonNullable<Awaited<ReturnType<typeof known>>> & { through: string[] })[] = []
    const add = async (them: Doc<"profiles"> | null) => {
      if (!them || them.notSuggested || not.has(them._id) || people.length === MOST_SUGGESTED) return
      not.add(them._id)
      const person = await known(ctx, me, them)
      if (!person) return
      const friends = await Promise.all((through.get(them._id) ?? []).map((id) => ctx.db.get("profiles", id)))
      people.push({ ...person, through: friends.flatMap((friend) => friend?.username ?? []) })
    }
    for (const row of followers) await add(await ctx.db.get("profiles", row.follower))
    for (const [id] of [...through].sort(([, a], [, b]) => b.length - a.length).slice(0, LOOKED_THROUGH)) {
      await add(await ctx.db.get("profiles", id))
    }
    if (people.length < MOST_SUGGESTED) {
      const newest = await ctx.db.query("profiles").order("desc").take(NEWEST)
      for (const them of newest.filter(({ isPrivate }) => !isPrivate).sort((a, b) => b.followers - a.followers)) await add(them)
    }
    return people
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
