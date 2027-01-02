import { mutation, query, type MutationCtx, type QueryCtx } from "./_generated/server"
import type { Doc, Id } from "./_generated/dataModel"
import { ConvexError, v } from "convex/values"
import { ownerOf, owns } from "./device"
import { claimUploads, deleteFiles, freshUpload } from "./files"
import { pieceIdsOf } from "./outfits"

// THE CALENDAR on the outfits page: the days each outfit was worn, kept in
// `wears` (schema.ts), from WORE IT TODAY (outfits.setWornToday) or a day
// picked on the calendar, today or before. A wear counts on the outfit and
// each of its pieces (timesWorn, which the analytics go by), and the
// outfit's lastWornAt and previousWornAt are its two latest days, for
// RECENTLY WORN.
//
// What was worn is what the outfit was made of that day. It's as the outfit
// is, till its pieces are changed: then the days it's had keep what they were
// (keepWorn, `pieces`). UTILIZATION goes by these (convex/utilization.ts).
//
// A day is the phone's: "YYYY-MM-DD" where it was worn, with `tzOffset`,
// what Date.getTimezoneOffset() says there (minutes behind UTC), to turn
// one into a time and back.
//
// An outfit worn before there was a calendar has only lastWornAt and
// previousWornAt; its days are written from those (seedWears) before the
// calendar shows it or anything changes it, so neither is lost.
//
// A day can have a fit selfie on each outfit worn: private to the closet but
// for the followers of a profile that shows them (SHOW MY FIT PICTURES,
// convex/profiles.ts), and shrunk on the phone first, which also leaves its
// location behind (app/outfits/WearCalendar.tsx). One taken for an outfit's post is
// kept to the same rules (claimSelfie) but is the post's (convex/posts.ts):
// neither ever becomes the other. The day it's marked worn gets a copy of its
// own (keepSelfie).
//
// Each outfit on a day can be kept off the calendar its followers see (SHARE,
// setWearShared), which is only there at all with SHOW MY CALENDAR on.

export const DAY = /^\d{4}-\d{2}-\d{2}$/
// Outfits one day can have, and the oldest day a calendar goes back to.
export const MOST_A_DAY = 6
const FIRST_DAY = "2000-01-01"
// A fit selfie: an image, of at most this many bytes (the phone sends a
// JPEG well under it), and at most this many a day from one device.
export const SELFIE_BYTES = 4 * 1024 * 1024
export const SELFIES_A_DAY = 20
// And one uploaded in the last this-many ms, that no closet has yet
// (convex/files.ts), so it can't be someone else's photo: taking a selfie off
// deletes its file.
export const SELFIE_FRESH_MS = 15 * 60 * 1000
// What a browser's canvas saves.
const SELFIE_TYPES = ["image/jpeg", "image/png", "image/webp"]

const HOUR = 60 * 60 * 1000

/** Midnight UTC of a day, or null for one that isn't a real date. */
function utcMidnight(day: string): number | null {
  if (!DAY.test(day)) return null
  const at = Date.parse(`${day}T00:00:00Z`)
  return Number.isNaN(at) || new Date(at).toISOString().slice(0, 10) !== day ? null : at
}

/** The day a time falls on, where the offset is. */
export function dayOf(at: number, tzOffset: number): string {
  return new Date(at - tzOffset * 60_000).toISOString().slice(0, 10)
}

/** The day before one. */
const dayBefore = (day: string): string => new Date(Date.parse(`${day}T00:00:00Z`) - 24 * HOUR).toISOString().slice(0, 10)

/**
 * LOG STREAK, on a profile: how many days in a row have an outfit on them,
 * shared or not, up to the last one that does; and that one. null before
 * there's any.
 */
export async function streakOf(ctx: QueryCtx, owner: string): Promise<{ days: number; last: string } | null> {
  const wears = ctx.db
    .query("wears")
    .withIndex("by_owner", (q) => q.eq("owner", owner))
    .order("desc")
  const days: string[] = []
  for await (const { day } of wears) {
    const after = days.at(-1)
    if (day === after) continue
    if (after && day !== dayBefore(after)) break
    days.push(day)
  }
  return days.length > 0 ? { days: days.length, last: days[0] } : null
}

/**
 * Whether a streak whose last day is this one is still going: it has till the
 * end of the day after. That's over everywhere once it is 12 hours behind UTC.
 */
export const stillGoing = (last: string): boolean => last >= dayBefore(dayOf(Date.now(), 12 * 60))

function checkOffset(tzOffset: number) {
  if (!Number.isInteger(tzOffset) || Math.abs(tzOffset) > 14 * 60) throw new ConvexError("That isn't a time zone")
}

/**
 * Throws unless `day` is a real day, not before FIRST_DAY and not after
 * today where the phone is; returns when it was worn: now for today, its
 * midday for a day before.
 */
function wornAt(day: string, tzOffset: number): number {
  checkOffset(tzOffset)
  const midnight = utcMidnight(day)
  if (midnight === null || day < FIRST_DAY) throw new ConvexError("That isn't a day")
  const now = Date.now()
  const today = dayOf(now, tzOffset)
  if (day > today) throw new ConvexError("That day hasn't happened yet")
  return day === today ? now : midnight + tzOffset * 60_000 + 12 * HOUR
}

async function wearsOf(ctx: QueryCtx, outfitId: Id<"outfits">) {
  return await ctx.db
    .query("wears")
    .withIndex("by_outfit", (q) => q.eq("outfitId", outfitId))
    .collect()
}

/**
 * An outfit worn before the calendar: its days, from lastWornAt and
 * previousWornAt, unless it has some already. Its counts already have them.
 */
async function seed(ctx: MutationCtx, outfit: Doc<"outfits">, owner: string, tzOffset: number) {
  if (outfit.lastWornAt === undefined) return
  if ((await ctx.db.query("wears").withIndex("by_outfit", (q) => q.eq("outfitId", outfit._id)).first()) !== null) return
  const days = new Set<string>()
  for (const at of [outfit.lastWornAt, outfit.previousWornAt]) {
    if (at === undefined) continue
    const day = dayOf(at, tzOffset)
    if (days.has(day)) continue
    days.add(day)
    await ctx.db.insert("wears", { owner, outfitId: outfit._id, day, at })
  }
}

/** lastWornAt and previousWornAt: its two latest days. */
async function settle(ctx: MutationCtx, outfitId: Id<"outfits">) {
  const ats = (await wearsOf(ctx, outfitId)).map((wear) => wear.at).sort((a, b) => b - a)
  await ctx.db.patch("outfits", outfitId, { lastWornAt: ats[0], previousWornAt: ats[1] })
}

/** The pieces an outfit was made of on a day it was worn. */
export const wornPieces = (wear: Doc<"wears">, outfit: Doc<"outfits">): Set<Id<"items">> => new Set(wear.pieces ?? pieceIdsOf(outfit))

/** For an outfit whose pieces are about to change (outfits.updateOutfit): the days it's had keep the ones it was worn with. */
export async function keepWorn(ctx: MutationCtx, outfit: Doc<"outfits">) {
  for (const wear of await wearsOf(ctx, outfit._id)) {
    if (!wear.pieces) await ctx.db.patch("wears", wear._id, { pieces: pieceIdsOf(outfit) })
  }
}

/** One more wear (or one less) on the outfit and each of the pieces it was worn with. */
async function count(ctx: MutationCtx, outfit: Doc<"outfits">, pieces: Set<Id<"items">>, owner: string, by: 1 | -1) {
  await ctx.db.patch("outfits", outfit._id, { timesWorn: Math.max(0, (outfit.timesWorn ?? 0) + by) })
  for (const id of pieces) {
    const item = await ctx.db.get(id)
    if (!owns(item, owner)) continue
    await ctx.db.patch("items", id, { timesWorn: Math.max(0, (item.timesWorn ?? 0) + by) })
  }
}

/** The outfit, if it's this closet's. */
async function outfitFor(ctx: MutationCtx, device: string, id: Id<"outfits">) {
  const owner = ownerOf(device)
  const outfit = await ctx.db.get(id)
  if (!owns(outfit, owner)) throw new ConvexError("Outfit not found")
  return { owner, outfit }
}

/**
 * Marks an outfit worn on a day (today, or one before). Worn already that
 * day, it changes nothing. Also what WORE IT TODAY does.
 */
export async function logWear(ctx: MutationCtx, owner: string, outfit: Doc<"outfits">, day: string, tzOffset: number) {
  const at = wornAt(day, tzOffset)
  await seed(ctx, outfit, owner, tzOffset)
  const already = await ctx.db
    .query("wears")
    .withIndex("by_outfit", (q) => q.eq("outfitId", outfit._id).eq("day", day))
    .first()
  if (already) return
  const thatDay = await ctx.db
    .query("wears")
    .withIndex("by_owner", (q) => q.eq("owner", owner).eq("day", day))
    .take(MOST_A_DAY)
  if (thatDay.length >= MOST_A_DAY) throw new ConvexError(`A day can have up to ${MOST_A_DAY} outfits`)
  await ctx.db.insert("wears", { owner, outfitId: outfit._id, day, at })
  await count(ctx, outfit, new Set(pieceIdsOf(outfit)), owner, 1)
  await settle(ctx, outfit._id)
}

/** Takes back an outfit's wear on a day, and its selfie with it. */
export async function unlogWear(ctx: MutationCtx, owner: string, outfit: Doc<"outfits">, day: string, tzOffset: number) {
  checkOffset(tzOffset)
  await seed(ctx, outfit, owner, tzOffset)
  const wear = await ctx.db
    .query("wears")
    .withIndex("by_outfit", (q) => q.eq("outfitId", outfit._id).eq("day", day))
    .first()
  if (!wear) return
  await deleteFiles(ctx, [wear.selfieId])
  await ctx.db.delete("wears", wear._id)
  await count(ctx, outfit, wornPieces(wear, outfit), owner, -1)
  await settle(ctx, outfit._id)
}

/** An outfit's days go with it, and their selfies (outfits.removeOutfit). */
export async function forgetWears(ctx: MutationCtx, outfitId: Id<"outfits">) {
  for (const wear of await wearsOf(ctx, outfitId)) {
    await deleteFiles(ctx, [wear.selfieId])
    await ctx.db.delete("wears", wear._id)
  }
}

export const logWearOn = mutation({
  args: { device: v.string(), id: v.id("outfits"), day: v.string(), tzOffset: v.number() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const { owner, outfit } = await outfitFor(ctx, args.device, args.id)
    await logWear(ctx, owner, outfit, args.day, args.tzOffset)
    return null
  },
})

export const unlogWearOn = mutation({
  args: { device: v.string(), id: v.id("outfits"), day: v.string(), tzOffset: v.number() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const { owner, outfit } = await outfitFor(ctx, args.device, args.id)
    await unlogWear(ctx, owner, outfit, args.day, args.tzOffset)
    return null
  },
})

/**
 * Every outfit of the closet worn before there was a calendar gets its days,
 * from when it was last worn and the time before. Changes nothing a second
 * time.
 */
export async function seedAll(ctx: MutationCtx, owner: string, tzOffset: number) {
  checkOffset(tzOffset)
  const outfits = await ctx.db
    .query("outfits")
    .withIndex("by_owner", (q) => q.eq("owner", owner))
    .collect()
  for (const outfit of outfits) await seed(ctx, outfit, owner, tzOffset)
}

/** The calendar, as it opens (seedAll). */
export const seedWears = mutation({
  args: { device: v.string(), tzOffset: v.number() },
  returns: v.null(),
  handler: async (ctx, args) => {
    await seedAll(ctx, ownerOf(args.device), args.tzOffset)
    return null
  },
})

/**
 * SHARE, on an outfit's day: whether the calendar others see has it
 * (convex/profiles.ts calendar). Its selfie goes with it.
 */
export const setWearShared = mutation({
  args: { device: v.string(), id: v.id("outfits"), day: v.string(), shared: v.boolean() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const { outfit } = await outfitFor(ctx, args.device, args.id)
    const wear = await ctx.db
      .query("wears")
      .withIndex("by_outfit", (q) => q.eq("outfitId", outfit._id).eq("day", args.day))
      .first()
    if (!wear) throw new ConvexError("That outfit wasn't worn that day")
    await ctx.db.patch("wears", wear._id, { hidden: args.shared ? undefined : true })
    return null
  },
})

/**
 * The day each of these outfits was posted for, for those that are on the
 * closet's profile. One posted before that was kept is taken to be of the day
 * it was worn that's nearest to when it was.
 */
async function daysPosted(ctx: QueryCtx, owner: string, outfits: Set<Id<"outfits">>): Promise<Map<Id<"outfits">, string>> {
  const days = new Map<Id<"outfits">, string>()
  for (const id of outfits) {
    const post = await ctx.db
      .query("posts")
      .withIndex("by_outfit", (q) => q.eq("outfitId", id))
      .first()
    if (!post || post.owner !== owner) continue
    if (post.day) {
      days.set(id, post.day)
      continue
    }
    const off = ({ at }: Doc<"wears">) => Math.abs(at - post.createdAt)
    const [nearest] = (await wearsOf(ctx, id)).sort((a, b) => off(a) - off(b))
    if (nearest) days.set(id, nearest.day)
  }
  return days
}

/**
 * The days from `from` to `to` (both "YYYY-MM-DD"), each outfit worn, its
 * selfie, whether it's shared, and whether it's been posted for that day.
 */
export const getWears = query({
  args: { device: v.string(), from: v.string(), to: v.string() },
  returns: v.array(
    v.object({
      _id: v.id("wears"),
      day: v.string(),
      outfitId: v.id("outfits"),
      selfieUrl: v.union(v.string(), v.null()),
      shared: v.boolean(),
      posted: v.boolean(),
    })
  ),
  handler: async (ctx, args) => {
    const owner = ownerOf(args.device)
    if (!DAY.test(args.from) || !DAY.test(args.to)) throw new ConvexError("That isn't a day")
    const wears = await ctx.db
      .query("wears")
      .withIndex("by_owner", (q) => q.eq("owner", owner).gte("day", args.from).lte("day", args.to))
      .take(31 * MOST_A_DAY * 2)
    const posted = await daysPosted(ctx, owner, new Set(wears.map((wear) => wear.outfitId)))
    return await Promise.all(
      wears.map(async (wear) => ({
        _id: wear._id,
        day: wear.day,
        outfitId: wear.outfitId,
        selfieUrl: wear.selfieId ? await ctx.storage.getUrl(wear.selfieId) : null,
        shared: wear.hidden !== true,
        posted: posted.get(wear.outfitId) === wear.day,
      }))
    )
  },
})

/**
 * Claims a selfie that's just been uploaded, and counts it (unless it's the
 * second copy of one that's been, for keepSelfie): null, or why it can't be
 * used.
 */
export async function claimSelfie(ctx: MutationCtx, owner: string, selfie: Id<"_storage">, { counted = true } = {}): Promise<string | null> {
  const file = await freshUpload(ctx, selfie)
  const fresh = file !== null && Date.now() - file._creationTime <= SELFIE_FRESH_MS
  if (!fresh || !SELFIE_TYPES.includes(file.contentType ?? "") || file.size > SELFIE_BYTES) return "That photo can't be used"
  if (!counted) {
    await claimUploads(ctx, owner, [selfie])
    return null
  }
  // Today's count, UTC, as AI's are (convex/aiBudget.ts).
  const today = new Date().toISOString().slice(0, 10)
  const used = await ctx.db
    .query("aiUse")
    .withIndex("by_day_owner_kind", (q) => q.eq("day", today).eq("owner", owner).eq("kind", "selfie"))
    .unique()
  if ((used?.count ?? 0) >= SELFIES_A_DAY) return `This device can add up to ${SELFIES_A_DAY} selfies a day`
  if (used) await ctx.db.patch("aiUse", used._id, { count: used.count + 1 })
  else await ctx.db.insert("aiUse", { day: today, owner, kind: "selfie", count: 1 })
  await claimUploads(ctx, owner, [selfie])
  return null
}

/**
 * The calendar's own copy of the selfie an outfit's been posted with, on the
 * day it's marked worn (posts.add): two files, so that neither goes with the
 * other. A day that has a selfie of the outfit already keeps that one.
 * Throws for one that can't be used, as a post's does.
 */
export async function keepSelfie(ctx: MutationCtx, owner: string, outfitId: Id<"outfits">, day: string, selfie: Id<"_storage">) {
  const problem = await claimSelfie(ctx, owner, selfie, { counted: false })
  if (problem) throw new ConvexError(problem)
  const wear = await ctx.db
    .query("wears")
    .withIndex("by_outfit", (q) => q.eq("outfitId", outfitId).eq("day", day))
    .first()
  if (!wear || wear.selfieId) await deleteFiles(ctx, [selfie])
  else await ctx.db.patch("wears", wear._id, { selfieId: selfie })
}

/**
 * A fit selfie on an outfit's day (`selfie` uploaded with
 * items.generateUploadUrl), in place of any there was; null takes it off.
 * Only an image just uploaded (SELFIE_FRESH_MS), of at most SELFIE_BYTES,
 * and at most SELFIES_A_DAY a day. One that isn't used is deleted, if it's
 * new enough to be the one just uploaded, and why is returned rather than
 * thrown: a mutation that throws undoes everything it did, the deleting
 * too. Null when it's on (or off).
 */
export const setWearSelfie = mutation({
  args: { device: v.string(), id: v.id("outfits"), day: v.string(), selfie: v.union(v.id("_storage"), v.null()) },
  returns: v.union(v.string(), v.null()),
  handler: async (ctx, args) => {
    const { owner, outfit } = await outfitFor(ctx, args.device, args.id)
    const wear = await ctx.db
      .query("wears")
      .withIndex("by_outfit", (q) => q.eq("outfitId", outfit._id).eq("day", args.day))
      .first()
    const file = args.selfie ? await freshUpload(ctx, args.selfie) : null
    const fresh = file !== null && Date.now() - file._creationTime <= SELFIE_FRESH_MS
    const refuse = async (message: string): Promise<string> => {
      if (fresh && args.selfie) await deleteFiles(ctx, [args.selfie])
      return message
    }
    if (!wear) return await refuse("That outfit wasn't worn that day")
    if (args.selfie) {
      const problem = await claimSelfie(ctx, owner, args.selfie)
      if (problem) return await refuse(problem)
    }
    if (wear.selfieId && wear.selfieId !== args.selfie) await deleteFiles(ctx, [wear.selfieId])
    await ctx.db.patch("wears", wear._id, { selfieId: args.selfie ?? undefined })
    return null
  },
})
