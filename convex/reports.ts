import { internalMutation, mutation, query, type QueryCtx } from "./_generated/server"
import type { Doc, Id } from "./_generated/dataModel"
import { ConvexError, v } from "convex/values"
import { ownerOf } from "./device"
import { postShown } from "./notices"
import { pieceIdsOf } from "./outfits"
import { drop } from "./posts"
import { tidy } from "./clip"
import { mustSee, profileOf, removeProfile } from "./profiles"
import { settleReports } from "./reportsSettle"

// REPORT, on a post or a profile: for something that breaks the terms
// (app/terms/page.tsx). It takes no profile of your own, and whoever's
// reported is never told, by who or at all.
//
// Reports go to the moderators' profiles, who see them on /reports
// (app/reports/page.tsx), from their notifications, and can take the post or
// the profile down, or leave it. A profile that's taken down goes as if it
// had been deleted, and its closet, which is left alone, can't make another.
//
// Someone's made a moderator from the terminal, once they have a profile:
//
//   npx convex run reports:setModerator '{"username": "avery.fits"}'
//
// and stops being one with "on": false.

const REPORTS_A_DAY = 20
const LONGEST_NOTE = 300
const MOST_LISTED = 100

const reason = v.union(
  v.literal("nudity"),
  v.literal("hate"),
  v.literal("permission"),
  v.literal("pretending"),
  v.literal("spam"),
  v.literal("other")
)

export const send = mutation({
  // A post, or a profile by its username.
  args: { device: v.string(), username: v.optional(v.string()), post: v.optional(v.id("posts")), reason, note: v.optional(v.string()) },
  returns: v.null(),
  handler: async (ctx, args) => {
    const owner = ownerOf(args.device)
    const post = args.post && (await ctx.db.get("posts", args.post))
    const username = post ? (await profileOf(ctx, post.owner))?.username : args.post ? undefined : args.username
    const { profile, you, canSee } = await mustSee(ctx, args.device, username ?? "")
    if (you) throw new ConvexError("That's yours")
    if (post && !canSee) throw new ConvexError("That post isn't there any more")
    const said = { reason: args.reason, note: tidy(args.note ?? "", LONGEST_NOTE, 4) || undefined, at: Date.now() }

    // Reported again, it's the same report, as it's put now.
    const before = (
      await ctx.db
        .query("reports")
        .withIndex("by_owner", (q) => q.eq("owner", owner))
        .collect()
    ).find((report) => !report.done && report.profile === profile._id && report.post === args.post)
    if (before) {
      await ctx.db.patch("reports", before._id, said)
      return null
    }

    const day = new Date().toISOString().slice(0, 10)
    const used = await ctx.db
      .query("aiUse")
      .withIndex("by_day_owner_kind", (q) => q.eq("day", day).eq("owner", owner).eq("kind", "report"))
      .unique()
    if ((used?.count ?? 0) >= REPORTS_A_DAY) throw new ConvexError("That's a lot of reports for one day. Try again tomorrow")
    if (used) await ctx.db.patch("aiUse", used._id, { count: used.count + 1 })
    else await ctx.db.insert("aiUse", { day, owner, kind: "report", count: 1 })

    await ctx.db.insert("reports", { owner, profile: profile._id, username: profile.username, post: args.post, ...said })
    return null
  },
})

const isModerator = async (ctx: QueryCtx, device: string) => (await profileOf(ctx, ownerOf(device)))?.moderator === true

const openReports = (ctx: QueryCtx) =>
  ctx.db
    .query("reports")
    .withIndex("by_done", (q) => q.eq("done", undefined))
    .order("desc")

async function photosOf(ctx: QueryCtx, post: Doc<"posts">): Promise<(Id<"_storage"> | undefined)[]> {
  const outfit = post.outfitId ? await ctx.db.get("outfits", post.outfitId) : null
  const ids = post.itemId ? [post.itemId] : outfit ? pieceIdsOf(outfit) : []
  const pieces = await Promise.all(ids.map((id) => ctx.db.get("items", id)))
  const photos = pieces.flatMap((piece) => (piece?.owner === post.owner ? [piece.frontImageId, piece.backImageId] : []))
  return [post.selfieId, ...photos]
}

/** What's been reported and not looked at, by what it's of, newest first. null for anyone but a moderator. */
export const open = query({
  args: { device: v.string() },
  handler: async (ctx, args) => {
    if (!(await isModerator(ctx, args.device))) return null
    const groups = new Map<string, Doc<"reports">[]>()
    for (const report of await openReports(ctx).take(MOST_LISTED)) {
      const of = report.post ?? report.profile
      groups.set(of, [...(groups.get(of) ?? []), report])
    }
    const shown = await Promise.all(
      [...groups.values()].map(async (reports) => {
        const [{ _id, profile: profileId, post: postId }] = reports
        const profile = await ctx.db.get("profiles", profileId)
        if (!profile) return null
        const post = postId ? await ctx.db.get("posts", postId) : null
        if (postId && !post) return null
        const url = async (file: Id<"_storage"> | undefined) => (file ? await ctx.storage.getUrl(file) : null)
        return {
          // Any one of them stands for all of what it's of.
          id: _id,
          username: profile.username,
          name: profile.name ?? null,
          bio: profile.bio ?? null,
          pictureUrl: await url(profile.pictureId),
          bannerUrl: await url(profile.bannerId),
          post: post && {
            name: (await postShown(ctx, post.owner, post._id))?.name ?? null,
            // Every photo it shows, since it could be any of them.
            photos: (await Promise.all((await photosOf(ctx, post)).map(url))).filter((photo) => photo !== null),
            caption: post.caption ?? null,
          },
          said: reports.map(({ reason, note, at }) => ({ reason, note: note ?? null, at })),
        }
      })
    )
    return shown.filter((one) => one !== null)
  },
})

/** For a moderator's notifications: how many reports there are to look at, and when the newest came. */
export async function reportsWaiting(ctx: QueryCtx, profile: Doc<"profiles">): Promise<{ count: number; at: number }> {
  if (!profile.moderator) return { count: 0, at: 0 }
  const waiting = await openReports(ctx).take(MOST_LISTED)
  return { count: waiting.length, at: waiting[0]?.at ?? 0 }
}

/** What a moderator makes of what's been reported: every report of it is settled. */
export const settle = mutation({
  args: { device: v.string(), id: v.id("reports"), as: v.union(v.literal("keep"), v.literal("removePost"), v.literal("removeProfile")) },
  returns: v.null(),
  handler: async (ctx, args) => {
    if (!(await isModerator(ctx, args.device))) throw new ConvexError("Only a moderator can do that")
    const report = await ctx.db.get("reports", args.id)
    if (!report || report.done) return null
    const of = report.post ? { post: report.post } : { profile: report.profile }
    if (args.as === "keep") {
      await settleReports(ctx, of, "kept")
      return null
    }
    if (args.as === "removePost") {
      const post = report.post ? await ctx.db.get("posts", report.post) : null
      await settleReports(ctx, of, "removed")
      if (post) await drop(ctx, post)
      return null
    }
    const profile = await ctx.db.get("profiles", report.profile)
    // Everything reported of it, its posts too.
    await settleReports(ctx, { profile: report.profile }, "removed")
    if (!profile) return null
    if (profile.moderator) throw new ConvexError("That's a moderator's profile")
    await removeProfile(ctx, profile)
    await ctx.db.insert("suspended", { owner: profile.owner, at: Date.now() })
    return null
  },
})

export const setModerator = internalMutation({
  args: { username: v.string(), on: v.optional(v.boolean()) },
  returns: v.string(),
  handler: async (ctx, args) => {
    const profile = await ctx.db
      .query("profiles")
      .withIndex("by_username", (q) => q.eq("username", args.username.toLowerCase().replace(/^@/, "")))
      .first()
    if (!profile) throw new ConvexError(`There's no profile called "${args.username}"`)
    const on = args.on ?? true
    await ctx.db.patch("profiles", profile._id, { moderator: on || undefined })
    return on ? `Reports now go to @${profile.username}, in their notifications.` : `Reports don't go to @${profile.username} any more.`
  },
})
