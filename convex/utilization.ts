import { mutation, query } from "./_generated/server"
import type { Doc, Id } from "./_generated/dataModel"
import { ConvexError, v } from "convex/values"
import { ownerOf, owns } from "./device"
import { settleExamples } from "./examples"
import { DAY, MOST_A_DAY, seedAll, wornPieces } from "./wears"

// What UTILIZATION on the analytics page goes by (app/analytics/utilization.ts,
// which works it out): the days each piece was worn, off the calendar
// (convex/wears.ts), and which pieces their owner's left out of it. A wear is
// a day an outfit was logged, so deleting the outfit takes its pieces' wears
// of it back out, as it does its days off the calendar, and putting it back
// (RECENTLY DELETED) returns them.

/**
 * The pieces worn from `from` to `to` (both "YYYY-MM-DD"), how many times, an
 * outfit's day being one, and the last of them; and `first`, the first day
 * there's any wear of a piece of your own, whenever that was.
 */
export const worn = query({
  args: { device: v.string(), from: v.string(), to: v.string() },
  returns: v.object({
    first: v.union(v.string(), v.null()),
    pieces: v.array(v.object({ id: v.id("items"), wears: v.number(), last: v.string() })),
  }),
  handler: async (ctx, args) => {
    const owner = ownerOf(args.device)
    if (!DAY.test(args.from) || !DAY.test(args.to)) throw new ConvexError("That isn't a day")
    const outfits = new Map<Id<"outfits">, Doc<"outfits"> | null>()
    const piecesOn = async (wear: Doc<"wears">) => {
      if (!outfits.has(wear.outfitId)) outfits.set(wear.outfitId, await ctx.db.get("outfits", wear.outfitId))
      const outfit = outfits.get(wear.outfitId) ?? null
      return owns(outfit, owner) ? wornPieces(wear, outfit) : new Set<Id<"items">>()
    }

    let first: string | null = null
    for await (const wear of ctx.db.query("wears").withIndex("by_owner", (q) => q.eq("owner", owner))) {
      for (const id of await piecesOn(wear)) {
        const item = await ctx.db.get("items", id)
        if (owns(item, owner) && item.example !== true) first = wear.day
        if (first) break
      }
      if (first) break
    }

    const pieces = new Map<Id<"items">, { wears: number; last: string }>()
    const wears = await ctx.db
      .query("wears")
      .withIndex("by_owner", (q) => q.eq("owner", owner).gte("day", args.from).lte("day", args.to))
      .take(100 * MOST_A_DAY)
    for (const wear of wears) {
      for (const id of await piecesOn(wear)) pieces.set(id, { wears: (pieces.get(id)?.wears ?? 0) + 1, last: wear.day })
    }
    return { first, pieces: [...pieces].map(([id, of]) => ({ id, ...of })) }
  },
})

/**
 * As the analytics page opens. An outfit worn before there was a calendar
 * gets its days, as the calendar gives them, and a demo from before its wears
 * had any gets some. Changes nothing a second time.
 */
export const prepare = mutation({
  args: { device: v.string(), tzOffset: v.number() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const owner = ownerOf(args.device)
    await seedAll(ctx, owner, args.tzOffset)
    await settleExamples(ctx, owner)
    return null
  },
})

/** OUT OF SEASON, on a piece in VIEW UTILIZATION: left out of it till it's switched back. */
export const setOutOfSeason = mutation({
  args: { device: v.string(), id: v.id("items"), out: v.boolean() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const item = await ctx.db.get("items", args.id)
    if (!owns(item, ownerOf(args.device))) throw new ConvexError("That piece isn't in your closet any more")
    await ctx.db.patch("items", args.id, { outOfSeason: args.out || undefined })
    return null
  },
})
