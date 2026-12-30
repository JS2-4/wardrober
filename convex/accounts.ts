import { internalMutation, mutation, query, type MutationCtx, type QueryCtx } from "./_generated/server"
import type { Doc, Id, TableNames } from "./_generated/dataModel"
import { components } from "./_generated/api"
import { ConvexError, v } from "convex/values"
import { getAuthUserId } from "@convex-dev/auth/server"
import { vGoogleProfile } from "@convex-dev/auth/methods/google/server"
import { vAppleProfile } from "@convex-dev/auth/methods/apple/server"
import { binOf, ownerOf } from "./device"

// Accounts, and changing a closet's key.
//
// A closet is opened by its key (convex/device.ts), signed in or not: nothing
// else in the app asks who's signed in. An account is another way to be given
// the key. The first time someone signs in, the closet they're in is put on
// their account; signing in anywhere after that hands that browser the same
// key, as typing the recovery code would. The code, and backups, work as they
// did.
//
// One account has one closet, and a closet one account. Someone who's got
// hold of a recovery code can't put an account of their own on a closet that
// has one, nor change its key: that takes being signed in to it.
//
// A key could never be changed, so a code that got out was out for good.
// NEW RECOVERY CODE (changeKey) moves the closet to a new one, and everything
// using the old one, code or signed-in browser, stops.

const service = v.union(v.literal("google"), v.literal("apple"))

/**
 * An email address to tell one account from another by, without being one:
 * "jo\u2022\u2022\u2022\u2022@gmail.com".
 */
export function hiddenEmail(email: string | undefined): string | undefined {
  const at = email?.lastIndexOf("@") ?? -1
  if (!email || at < 1) return undefined
  return `${email.slice(0, Math.min(2, at - 1))}\u2022\u2022\u2022\u2022${email.slice(at).slice(0, 60)}`
}

// Convex Auth calls these the first time an account signs in, once Google or
// Apple has vouched for it. The name, picture and address they send aren't
// kept.
export const createGoogleUser = internalMutation({
  args: { method: v.object({ name: v.literal("google"), profile: vGoogleProfile }) },
  returns: v.id("users"),
  handler: async (ctx, args) =>
    await ctx.db.insert("users", { service: "google", label: hiddenEmail(args.method.profile.email), createdAt: Date.now() }),
})

export const createAppleUser = internalMutation({
  args: { method: v.object({ name: v.literal("apple"), profile: vAppleProfile }) },
  returns: v.id("users"),
  handler: async (ctx, args) =>
    await ctx.db.insert("users", { service: "apple", label: hiddenEmail(args.method.profile.email), createdAt: Date.now() }),
})

/** The account signed in on the browser that's asking, or null. */
async function signedIn(ctx: QueryCtx | MutationCtx): Promise<Doc<"users"> | null> {
  const id = await getAuthUserId(ctx)
  return id === null ? null : await ctx.db.get("users", id as Id<"users">)
}

export async function accountOf(ctx: QueryCtx | MutationCtx, closet: string): Promise<Doc<"users"> | null> {
  return await ctx.db
    .query("users")
    .withIndex("by_closet", (q) => q.eq("closet", closet))
    .first()
}

/** The account that's signed in, and the key of its closet, for that browser. */
export const me = query({
  args: {},
  returns: v.union(
    v.null(),
    v.object({ service, label: v.union(v.string(), v.null()), closet: v.union(v.string(), v.null()) })
  ),
  handler: async (ctx) => {
    const user = await signedIn(ctx)
    return user && { service: user.service, label: user.label ?? null, closet: user.closet ?? null }
  },
})

/**
 * Puts this browser's closet on the account that's just signed in, if the
 * account has none. Returns the closet the account has now, or null when this
 * one's on another account already, and so can't go on this one too.
 */
export const keepCloset = mutation({
  args: { device: v.string() },
  returns: v.union(v.string(), v.null()),
  handler: async (ctx, args) => {
    const closet = ownerOf(args.device)
    const user = await signedIn(ctx)
    if (!user) throw new ConvexError("You're not signed in")
    if (user.closet !== undefined) return user.closet
    if (await accountOf(ctx, closet)) return null
    await ctx.db.patch("users", user._id, { closet })
    return closet
  },
})

/** The account a closet's on, if any, for a browser that has it by its code. */
export const accountFor = query({
  args: { device: v.string() },
  returns: v.union(v.null(), v.object({ service, label: v.union(v.string(), v.null()) })),
  handler: async (ctx, args) => {
    const account = await accountOf(ctx, ownerOf(args.device))
    return account && { service: account.service, label: account.label ?? null }
  },
})

/** Ends an account's sessions, all of them or all but the one asking. */
async function endSessions(ctx: MutationCtx, userId: Id<"users">, but?: string) {
  const sessions = await ctx.runQuery(components.auth.public.listSessions, { userId })
  const sessionIds = sessions.map(({ sessionId }) => sessionId).filter((id) => id !== but)
  if (sessionIds.length > 0) await ctx.runMutation(components.auth.public.revokeSessions, { sessionIds })
}

/**
 * REMOVE ACCOUNT: forgets the account that's signed in, here and in Convex
 * Auth, and signs it out everywhere. Its closet stays, on its recovery code.
 */
export const removeAccount = mutation({
  args: {},
  returns: v.null(),
  handler: async (ctx) => {
    const user = await signedIn(ctx)
    if (!user) throw new ConvexError("You're not signed in")
    await forgetAccount(ctx, user)
    return null
  },
})

async function forgetAccount(ctx: MutationCtx, user: Doc<"users">) {
  const { deleteUser } = (user.service === "google" ? components.authGoogle : components.authApple).provider
  await ctx.runMutation(deleteUser, { userId: user._id })
  await endSessions(ctx, user._id)
  await ctx.db.delete("users", user._id)
}

/**
 * For a closet that's being deleted (convex/closet.ts): its account goes too.
 * It takes being signed in to it, as changing its code does: otherwise
 * whoever got hold of the code could delete everything.
 */
export async function forgetAccountOf(ctx: MutationCtx, closet: string) {
  const account = await accountOf(ctx, closet)
  if (!account) return
  if ((await signedIn(ctx))?._id !== account._id) throw new ConvexError("Sign in to this closet's account first")
  await forgetAccount(ctx, account)
}

// Every table whose documents belong to a closet, by `owner`. aiUse, whose
// index starts with the day, `users`, and who's blocked this closet are moved
// on their own below.
export const CLOSET_TABLES = [
  "items",
  "outfits",
  "wears",
  "collections",
  "bodyProfile",
  "sizeCharts",
  "backupStatus",
  "unlockedDevices",
  "wardrobeReviews",
  "fileOwners",
  "profiles",
  "posts",
  "blocks",
  "aiChoices",
  "enhancements",
  "reports",
  "suspended",
] as const satisfies readonly TableNames[]

// The ones with anything in RECENTLY DELETED (convex/deleted.ts), which is
// under the closet's bin instead.
export const BINNED_TABLES = ["items", "outfits", "wears"] as const satisfies readonly (typeof CLOSET_TABLES)[number][]

const ownedBy = (ctx: QueryCtx, table: (typeof CLOSET_TABLES)[number], owner: string) =>
  ctx.db.query(table as "items").withIndex("by_owner", (q) => q.eq("owner", owner))

async function inUse(ctx: QueryCtx, key: string): Promise<boolean> {
  for (const table of CLOSET_TABLES) {
    if ((await ownedBy(ctx, table, key).first()) !== null) return true
  }
  return (await accountOf(ctx, key)) !== null
}

/**
 * Whether there's anything under a key. A browser that was closed while its
 * key was being changed asks this of the new one, to find out if it went
 * through (settleKeyChange in contexts/device.ts).
 */
export const closetExists = query({
  args: { device: v.string() },
  returns: v.boolean(),
  handler: async (ctx, args) => await inUse(ctx, ownerOf(args.device)),
})

/**
 * NEW RECOVERY CODE: moves this closet, all of it, to a new key the browser
 * has made up. The old key opens nothing from then on, so every other browser
 * using it loses the closet, and the account's other browsers are signed out.
 *
 * A closet with an account takes being signed in to it: otherwise whoever got
 * hold of the code could change it, and lock its owner out.
 */
export const changeKey = mutation({
  args: { device: v.string(), to: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const from = ownerOf(args.device)
    const to = ownerOf(args.to)
    if (from === to || (await inUse(ctx, to))) throw new ConvexError("That code is taken. Try again")

    const account = await accountOf(ctx, from)
    if (account) {
      const user = await signedIn(ctx)
      if (user?._id !== account._id) throw new ConvexError("Sign in to this closet's account first")
      await ctx.db.patch("users", account._id, { closet: to })
      await endSessions(ctx, account._id, (await ctx.auth.getUserIdentity())?.subject)
    }

    for (const table of CLOSET_TABLES) {
      for (const doc of await ownedBy(ctx, table, from).collect()) await ctx.db.patch(doc._id, { owner: to })
    }
    for (const table of BINNED_TABLES) {
      for (const doc of await ownedBy(ctx, table, binOf(from)).collect()) await ctx.db.patch(doc._id, { owner: binOf(to) })
    }
    // Whoever's blocked it still has.
    const blocked = await ctx.db
      .query("blocks")
      .withIndex("by_blocked", (q) => q.eq("blocked", from))
      .collect()
    for (const row of blocked) await ctx.db.patch("blocks", row._id, { blocked: to })
    // Today's AI and selfies count for the closet, whatever its key.
    const day = new Date().toISOString().slice(0, 10)
    const used = await ctx.db
      .query("aiUse")
      .withIndex("by_day_owner_kind", (q) => q.eq("day", day).eq("owner", from))
      .collect()
    for (const row of used) await ctx.db.patch("aiUse", row._id, { owner: to })
    return null
  },
})
