import { internalAction, internalQuery, type QueryCtx } from "./_generated/server"
import { internal } from "./_generated/api"
import { v, type Infer } from "convex/values"
import { isKey } from "./device"

// How many people there are, for the owner, from the terminal:
//
//   npm run live -- run stats:people
//
// Only counts come back: nobody's closet, name or key. Nobody has to sign in,
// so what there is to count is closets, one for each browser that's opened the
// app, and a person who's used it on a phone and a computer without signing in
// is two. One that's been emptied isn't there to count.

/**
 * The next closet after this one, in no order that means anything, or null.
 * ("" for the first.) Keys come before what the sample and RECENTLY DELETED
 * are kept under, which are in small letters (convex/device.ts).
 */
export async function closetAfter(ctx: QueryCtx, after: string): Promise<string | null> {
  const next = await ctx.db
    .query("items")
    .withIndex("by_owner", (q) => q.gt("owner", after))
    .first()
  return next?.owner && isKey(next.owner) ? next.owner : null
}

const WEEK_MS = 7 * 24 * 60 * 60 * 1000
// How many closets one call reads the pieces of.
const AT_A_TIME = 15

export const someClosets = internalQuery({
  args: { after: v.string(), since: v.number() },
  returns: v.object({ last: v.union(v.string(), v.null()), closets: v.number(), own: v.number(), lately: v.number() }),
  handler: async (ctx, args) => {
    const counted = { closets: 0, own: 0, lately: 0 }
    let last: string | null = args.after
    for (let i = 0; i < AT_A_TIME; i++) {
      last = await closetAfter(ctx, last)
      if (last === null) break
      const owner = last
      const own = (
        await ctx.db
          .query("items")
          .withIndex("by_owner", (q) => q.eq("owner", owner))
          .collect()
      ).filter((item) => !item.example)
      counted.closets++
      if (own.length > 0) counted.own++
      if (own.some((item) => item.createdAt >= args.since)) counted.lately++
    }
    return { last, ...counted }
  },
})

export const signedUp = internalQuery({
  args: {},
  returns: v.object({ accounts: v.number(), profiles: v.number() }),
  handler: async (ctx) => {
    const [accounts, profiles] = [new Set<string>(), new Set<string>()]
    for await (const user of ctx.db.query("users")) if (user.closet) accounts.add(user.closet)
    for await (const profile of ctx.db.query("profiles")) profiles.add(profile.owner)
    return { accounts: accounts.size, profiles: profiles.size }
  },
})

const counts = v.object({
  // Browsers that have a closet, the demo or their own.
  openedTheApp: v.number(),
  // Those with a piece of their own in it.
  addedTheirOwnClothes: v.number(),
  addedSomethingInTheLast7Days: v.number(),
  // Those that are only the demo.
  onlyTheDemo: v.number(),
  signedIn: v.number(),
  madeAProfile: v.number(),
})

export const people = internalAction({
  args: {},
  returns: counts,
  handler: async (ctx): Promise<Infer<typeof counts>> => {
    const since = Date.now() - WEEK_MS
    const all = { closets: 0, own: 0, lately: 0 }
    for (let after: string | null = ""; after !== null; ) {
      const some: { last: string | null; closets: number; own: number; lately: number } = await ctx.runQuery(internal.stats.someClosets, { after, since })
      for (const key of ["closets", "own", "lately"] as const) all[key] += some[key]
      after = some.last
    }
    const { accounts, profiles }: { accounts: number; profiles: number } = await ctx.runQuery(internal.stats.signedUp, {})
    return {
      openedTheApp: all.closets,
      addedTheirOwnClothes: all.own,
      addedSomethingInTheLast7Days: all.lately,
      onlyTheDemo: all.closets - all.own,
      signedIn: accounts,
      madeAProfile: profiles,
    }
  },
})
