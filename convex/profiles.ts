import { mutation, query, type MutationCtx, type QueryCtx } from "./_generated/server"
import type { Doc, Id } from "./_generated/dataModel"
import { ConvexError, v } from "convex/values"
import { accountOf } from "./accounts"
import { tidy } from "./clip"
import { ownerOf } from "./device"
import { settleReports } from "./reportsSettle"
import { claimUploads, deleteFiles, freshUpload } from "./files"
import { LONGEST_PROFILE, RESERVED, USERNAME, USERNAME_RULE, vCard } from "./profileRules"
import { notAllowed, usernameRefused, wordRefused } from "./wordFilter"
import { SIGN_IN } from "./signInServices"
import { DAY, MOST_A_DAY, stillGoing, streakOf } from "./wears"
import { outfitShown, pictureUrlOf, piecesOf, piecesShown } from "./outfits"
import { drop } from "./posts"
import { followNotices } from "./notices"
import { internal } from "./_generated/api"

// PROFILES: a closet's page for other people (app/profile, app/u/[username]).
//
// Nothing of a closet is on one until its owner makes a profile and posts to
// it (convex/posts.ts), and who can see it is decided in one place, seenBy
// below, which every query about someone's profile goes through:
//
//   anyone               its username, name, picture, banner, LOG STREAK and
//                        counts, of its outfits posted and its people (with a
//                        profile of their own, by searching for it too)
//   anyone, if public    its posts, and who it follows and is followed by
//   approved followers   the same when it's private, as every new one is
//   approved followers   the days on its calendar, if SHOW MY CALENDAR is on,
//                        but for the outfits it's switched SHARE off on, and
//                        the selfies on them, if SHOW MY FIT PICTURES is too
//   nobody else, ever    prices, measurements, and everything in the closet
//                        that isn't posted or on those days
//
// Someone it's blocked is told there's no such profile.
//
// Making one takes an account (convex/accounts.ts), while signing in is on:
// a closet's free to make, so without that one person could make any number.
// Its owner, which is the closet's key, never leaves the server: people are
// known to each other by username.

export const MOST_FOLLOWERS = 2000
// A profile's picture, and its banner: the browser sends a 512px square, and
// one 1500px across (app/photoPipeline.ts).
const PICTURE_BYTES = 1024 * 1024
const PICTURE_TYPES = ["image/jpeg", "image/png", "image/webp"]

const NOT_HERE = "That profile isn't here"
export const NO_PROFILE = "Make a profile first"

type Ctx = QueryCtx | MutationCtx

/** A closet's profile, if it has one. */
export async function profileOf(ctx: Ctx, owner: string): Promise<Doc<"profiles"> | null> {
  return await ctx.db
    .query("profiles")
    .withIndex("by_owner", (q) => q.eq("owner", owner))
    .first()
}

async function byUsername(ctx: Ctx, username: string): Promise<Doc<"profiles"> | null> {
  const name = username.toLowerCase()
  if (!USERNAME.test(name)) return null
  return await ctx.db
    .query("profiles")
    .withIndex("by_username", (q) => q.eq("username", name))
    .first()
}

export async function followOf(ctx: Ctx, follower: Id<"profiles">, followed: Id<"profiles">) {
  return await ctx.db
    .query("follows")
    .withIndex("by_pair", (q) => q.eq("follower", follower).eq("followed", followed))
    .first()
}

/** Whether `owner`'s closet has blocked `other`'s. */
export async function hasBlocked(ctx: Ctx, owner: string, other: string): Promise<boolean> {
  return (
    (await ctx.db
      .query("blocks")
      .withIndex("by_owner", (q) => q.eq("owner", owner).eq("blocked", other))
      .first()) !== null
  )
}

export type Seen = {
  profile: Doc<"profiles">
  /** It's the profile of whoever's looking. */
  you: boolean
  /** Whoever's looking's own profile, if they have one. */
  viewer: Doc<"profiles"> | null
  /** What they are to it. */
  relation: "none" | "asked" | "following"
  /** They've blocked it. */
  youBlocked: boolean
  /** Whether they can see its posts, and its followers. */
  canSee: boolean
  /** And the days on its calendar. */
  canSeeCalendar: boolean
  /** And the selfies on those days. */
  canSeeFitPics: boolean
}

/**
 * A profile, and what the browser that's asking can see of it. null if there
 * isn't one, or it's blocked them: the same answer, so they can't tell.
 */
export async function seenBy(ctx: Ctx, device: string, username: string): Promise<Seen | null> {
  const owner = ownerOf(device)
  const profile = await byUsername(ctx, username)
  if (!profile) return null
  if (profile.owner === owner) {
    return { profile, you: true, viewer: profile, relation: "none", youBlocked: false, canSee: true, canSeeCalendar: true, canSeeFitPics: true }
  }
  if (await hasBlocked(ctx, profile.owner, owner)) return null
  const youBlocked = await hasBlocked(ctx, owner, profile.owner)
  const viewer = await profileOf(ctx, owner)
  const relation = (viewer && (await followOf(ctx, viewer._id, profile._id))?.status) ?? "none"
  const canSee = !youBlocked && (!profile.isPrivate || relation === "following")
  const canSeeCalendar = canSee && profile.showCalendar && relation === "following"
  return {
    profile,
    you: false,
    viewer,
    relation,
    youBlocked,
    canSee,
    canSeeCalendar,
    canSeeFitPics: canSeeCalendar && profile.showFitPics === true,
  }
}

/** The same, for something that can't be done without it. */
export async function mustSee(ctx: Ctx, device: string, username: string): Promise<Seen> {
  const seen = await seenBy(ctx, device, username)
  if (!seen) throw new ConvexError(NOT_HERE)
  return seen
}

/** A person as others are shown them, in a list or at the top of their page. */
export async function cardOf(ctx: Ctx, profile: Doc<"profiles">) {
  return {
    username: profile.username,
    name: profile.name ?? null,
    pictureUrl: profile.pictureId ? await ctx.storage.getUrl(profile.pictureId) : null,
  }
}

async function headerOf(ctx: Ctx, profile: Doc<"profiles">) {
  return {
    ...(await cardOf(ctx, profile)),
    bannerUrl: profile.bannerId ? await ctx.storage.getUrl(profile.bannerId) : null,
    isPrivate: profile.isPrivate,
    followers: profile.followers,
    following: profile.following,
  }
}

const header = {
  ...vCard.fields,
  bannerUrl: v.union(v.string(), v.null()),
  isPrivate: v.boolean(),
  followers: v.number(),
  following: v.number(),
}

/** This closet's own profile, as EDIT PROFILE has it. null until there's one. */
export const mine = query({
  args: { device: v.string() },
  returns: v.union(v.null(), v.object({ ...header, showCalendar: v.boolean(), showFitPics: v.boolean(), suggest: v.boolean() })),
  handler: async (ctx, args) => {
    const profile = await profileOf(ctx, ownerOf(args.device))
    return (
      profile && {
        ...(await headerOf(ctx, profile)),
        showCalendar: profile.showCalendar,
        showFitPics: profile.showFitPics === true,
        suggest: !profile.notSuggested,
      }
    )
  },
})

/** The top of anyone's profile, and what the browser asking can do there. */
export const view = query({
  args: { device: v.string(), username: v.string() },
  returns: v.union(
    v.null(),
    v.object({
      ...header,
      // OUTFITS POSTED: how many, whoever's asking.
      outfitsPosted: v.number(),
      // LOG STREAK (convex/wears.ts), in days, and 0 once it's over. Only the
      // closet itself is told its last day, to know by its own clock.
      streak: v.number(),
      streakDay: v.optional(v.string()),
      you: v.boolean(),
      // Whether they've a profile to follow it with.
      canFollow: v.boolean(),
      relation: v.union(v.literal("none"), v.literal("asked"), v.literal("following")),
      followsYou: v.boolean(),
      youBlocked: v.boolean(),
      canSee: v.boolean(),
      canSeeCalendar: v.boolean(),
    })
  ),
  handler: async (ctx, args) => {
    const seen = await seenBy(ctx, args.device, args.username)
    if (!seen) return null
    const { profile, viewer, you, relation, youBlocked, canSee, canSeeCalendar } = seen
    const back = viewer && !you ? await followOf(ctx, profile._id, viewer._id) : null
    const posts = await ctx.db
      .query("posts")
      .withIndex("by_owner", (q) => q.eq("owner", profile.owner))
      .collect()
    const streak = await streakOf(ctx, profile.owner)
    return {
      ...(await headerOf(ctx, profile)),
      outfitsPosted: posts.filter((post) => post.outfitId !== undefined).length,
      streak: streak && stillGoing(streak.last) ? streak.days : 0,
      ...(you && streak && { streakDay: streak.last }),
      you,
      canFollow: viewer !== null,
      relation,
      followsYou: back?.status === "following",
      youBlocked,
      canSee,
      canSeeCalendar,
    }
  },
})

/** Whether a username can be had: nobody else's, not one that's kept, and nothing offensive. */
async function isFree(ctx: Ctx, username: string, mine: Doc<"profiles"> | null): Promise<boolean> {
  if (usernameRefused(username)) return false
  if (mine?.username === username) return true
  return !RESERVED.has(username) && (await byUsername(ctx, username)) === null
}

export const usernameFree = query({
  args: { device: v.string(), username: v.string() },
  returns: v.boolean(),
  handler: async (ctx, args) => {
    if (!USERNAME.test(args.username)) return false
    return await isFree(ctx, args.username, await profileOf(ctx, ownerOf(args.device)))
  },
})

/** Makes this closet's profile, or saves what's been changed on it. */
export const save = mutation({
  args: {
    device: v.string(),
    username: v.string(),
    name: v.string(),
    // From an app that's yet to be without it: there are no bios now.
    bio: v.optional(v.string()),
    isPrivate: v.boolean(),
    showCalendar: v.boolean(),
    // Whether the calendar shows its selfies too. Left as it is when not
    // said, but off whenever the calendar is: showing that again later never
    // brings them back with it.
    showFitPics: v.optional(v.boolean()),
    // Whether it can be suggested to people. Left as it is when not said.
    suggest: v.optional(v.boolean()),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const owner = ownerOf(args.device)
    const username = args.username.toLowerCase()
    if (!USERNAME.test(username)) throw new ConvexError(USERNAME_RULE)
    const profile = await profileOf(ctx, owner)
    if (!(await isFree(ctx, username, profile))) throw new ConvexError("That username is taken or not allowed")
    const refused = wordRefused(args.name)
    if (refused) throw new ConvexError(notAllowed("name", refused))
    const fields = {
      username,
      name: tidy(args.name, LONGEST_PROFILE.name),
      isPrivate: args.isPrivate,
      showCalendar: args.showCalendar,
      ...(!args.showCalendar ? { showFitPics: false } : args.showFitPics !== undefined && { showFitPics: args.showFitPics }),
      ...(args.suggest !== undefined && { notSuggested: !args.suggest }),
    }
    if (!profile) {
      const taken = await ctx.db
        .query("suspended")
        .withIndex("by_owner", (q) => q.eq("owner", owner))
        .first()
      if (taken) throw new ConvexError("This closet's profile was taken down for breaking the Terms of Service")
      const signingIn = Object.values(SIGN_IN).some(Boolean)
      if (signingIn && !(await accountOf(ctx, owner))) throw new ConvexError("Sign in first, then make a profile")
      await ctx.db.insert("profiles", { owner, ...fields, followers: 0, following: 0, createdAt: Date.now() })
      return null
    }
    await ctx.db.patch("profiles", profile._id, fields)
    // Made public, there's nothing left to ask for: whoever had is in, as
    // many as one call can do. (Any more can see it all the same.)
    if (profile.isPrivate && !args.isPrivate) {
      const asked = await ctx.db
        .query("follows")
        .withIndex("by_followed", (q) => q.eq("followed", profile._id).eq("status", "asked"))
        .take(Math.min(500, Math.max(0, MOST_FOLLOWERS - profile.followers)))
      for (const row of asked) await setFollow(ctx, row.follower, row.followed, "following")
    }
    return null
  },
})

/**
 * SHOW MY CALENDAR by itself, from the calendar (app/outfits/ShareWorn.tsx).
 * Off, its selfies are too, as in `save`.
 */
export const setShowCalendar = mutation({
  args: { device: v.string(), show: v.boolean() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const profile = await profileOf(ctx, ownerOf(args.device))
    if (!profile) throw new ConvexError(NO_PROFILE)
    await ctx.db.patch("profiles", profile._id, { showCalendar: args.show, ...(!args.show && { showFitPics: false }) })
    return null
  },
})

/**
 * What one profile is to another from now on. Nothing else writes to
 * `follows` but DELETE PROFILE, so the counts on both always go by it.
 */
export async function setFollow(
  ctx: MutationCtx,
  follower: Id<"profiles">,
  followed: Id<"profiles">,
  status: "asked" | "following" | null
): Promise<void> {
  const row = await followOf(ctx, follower, followed)
  const was = row?.status ?? null
  if (was === status) return
  if (status === null) await ctx.db.delete("follows", row!._id)
  else if (row) await ctx.db.patch("follows", row._id, { status })
  else await ctx.db.insert("follows", { follower, followed, status })
  await followNotices(ctx, follower, followed, was, status)
  const by = Number(status === "following") - Number(was === "following")
  if (by === 0) return
  const [from, to] = [await ctx.db.get("profiles", follower), await ctx.db.get("profiles", followed)]
  if (from) await ctx.db.patch("profiles", from._id, { following: Math.max(0, from.following + by) })
  if (to) await ctx.db.patch("profiles", to._id, { followers: Math.max(0, to.followers + by) })
}

/**
 * Puts one of a profile's two photos on it (`photo` uploaded with
 * items.generateUploadUrl), in place of any there was; null takes it off. One
 * that can't be used is deleted, and why is returned rather than thrown, as
 * setWearSelfie does (convex/wears.ts). Null when it's on (or off).
 */
async function putPhoto(ctx: MutationCtx, device: string, as: "pictureId" | "bannerId", photo: Id<"_storage"> | null): Promise<string | null> {
  const owner = ownerOf(device)
  const profile = await profileOf(ctx, owner)
  const file = photo ? await freshUpload(ctx, photo) : null
  if (photo) {
    const good = file !== null && PICTURE_TYPES.includes(file.contentType ?? "") && file.size <= PICTURE_BYTES
    if (!profile || !good) {
      if (file) await deleteFiles(ctx, [photo])
      return profile ? "That photo can't be used" : NO_PROFILE
    }
    await claimUploads(ctx, owner, [photo])
  }
  if (!profile) return NO_PROFILE
  await deleteFiles(ctx, [profile[as]])
  await ctx.db.patch("profiles", profile._id, { [as]: photo ?? undefined })
  return null
}

/** The profile's picture, in a circle beside its name. */
export const setPicture = mutation({
  args: { device: v.string(), picture: v.union(v.id("_storage"), v.null()) },
  returns: v.union(v.string(), v.null()),
  handler: async (ctx, args) => await putPhoto(ctx, args.device, "pictureId", args.picture),
})

/** The profile's banner, across the top of it. */
export const setBanner = mutation({
  args: { device: v.string(), banner: v.union(v.id("_storage"), v.null()) },
  returns: v.union(v.string(), v.null()),
  handler: async (ctx, args) => await putPhoto(ctx, args.device, "bannerId", args.banner),
})

/**
 * DELETE PROFILE: the closet's untouched, and whoever it's blocked still is,
 * should it make another.
 */
export const remove = mutation({
  args: { device: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const profile = await profileOf(ctx, ownerOf(args.device))
    if (profile) await removeProfile(ctx, profile)
    return null
  },
})

/**
 * A profile goes, with its picture and banner, what's posted on it, who it follows and
 * is followed by, and the likes and stars it's given.
 */
export async function removeProfile(ctx: MutationCtx, profile: Doc<"profiles">): Promise<void> {
  const posts = await ctx.db
    .query("posts")
    .withIndex("by_owner", (q) => q.eq("owner", profile.owner))
    .collect()
  for (const post of posts) await drop(ctx, post)
  await ctx.scheduler.runAfter(0, internal.posts.sweepPerson, { by: profile._id })
  await ctx.scheduler.runAfter(0, internal.notices.sweep, { profile: profile._id })
  // Not by setFollow, which would keep count on the profile that's going
  // too: there can be thousands, and what one call can do is limited.
  const following = await ctx.db
    .query("follows")
    .withIndex("by_follower", (q) => q.eq("follower", profile._id))
    .take(1000)
  const followers = await ctx.db
    .query("follows")
    .withIndex("by_followed", (q) => q.eq("followed", profile._id).eq("status", "following"))
    .take(MOST_FOLLOWERS)
  const asked = await ctx.db
    .query("follows")
    .withIndex("by_followed", (q) => q.eq("followed", profile._id).eq("status", "asked"))
    .take(500)
  for (const row of [...following, ...followers, ...asked]) {
    await ctx.db.delete("follows", row._id)
    if (row.status !== "following") continue
    const theirs = row.follower === profile._id ? row.followed : row.follower
    const them = await ctx.db.get("profiles", theirs)
    if (!them) continue
    const field = row.follower === profile._id ? "followers" : "following"
    await ctx.db.patch("profiles", them._id, { [field]: Math.max(0, them[field] - 1) })
  }
  await settleReports(ctx, { profile: profile._id }, "gone")
  await deleteFiles(ctx, [profile.pictureId, profile.bannerId])
  await ctx.db.delete("profiles", profile._id)
}

const LONGEST_RANGE = 31

/**
 * The days from `from` to `to` ("YYYY-MM-DD", a month at most) on someone's
 * calendar, and the outfits worn: for the closet itself and, with SHOW MY
 * CALENDAR on, its followers. null for anyone else. Not what SHARE is switched
 * off on, nor that there's any. The selfies on them only with SHOW MY FIT
 * PICTURES on; without it, not even that there is one.
 */
export const calendar = query({
  args: { device: v.string(), username: v.string(), from: v.string(), to: v.string() },
  handler: async (ctx, args) => {
    const seen = await seenBy(ctx, args.device, args.username)
    if (!seen?.canSeeCalendar) return null
    if (!DAY.test(args.from) || !DAY.test(args.to)) throw new ConvexError("That isn't a day")
    if (Date.parse(args.to) - Date.parse(args.from) > LONGEST_RANGE * 24 * 60 * 60 * 1000) {
      throw new ConvexError("That's more than a month")
    }
    const owner = seen.profile.owner
    const wears = (
      await ctx.db
        .query("wears")
        .withIndex("by_owner", (q) => q.eq("owner", owner).gte("day", args.from).lte("day", args.to))
        .take(LONGEST_RANGE * MOST_A_DAY * 2)
    ).filter((wear) => seen.you || !wear.hidden)
    const outfits = []
    for (const id of new Set(wears.map((wear) => wear.outfitId))) {
      const outfit = await ctx.db.get("outfits", id)
      if (outfit?.owner !== owner) continue
      const pieces = await piecesOf(ctx, owner, outfit)
      const { name, tags } = outfitShown(outfit, seen.you)
      outfits.push({
        _id: outfit._id,
        name: name ?? null,
        tags,
        pictureUrl: await pictureUrlOf(ctx, outfit, pieces),
        pieces: piecesShown(pieces, seen.you),
      })
    }
    return {
      wears: await Promise.all(
        wears.map(async ({ day, outfitId, selfieId }) => ({
          day,
          outfitId,
          ...(seen.canSeeFitPics && selfieId ? { selfieUrl: await ctx.storage.getUrl(selfieId) } : {}),
        }))
      ),
      outfits,
    }
  },
})
