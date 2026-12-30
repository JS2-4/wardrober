import { internalMutation, query, type ActionCtx, type QueryCtx } from "./_generated/server"
import { internal } from "./_generated/api"
import { ConvexError, v } from "convex/values"
import { keyFromCode, ownerOf } from "./device"
import { mayUseAi } from "./aiChoice"
import { AI_OFF } from "./aiOff"

// The AI features run on the owner's Anthropic, Google and Cloudflare
// accounts, and the site is public, so anyone passing through could run up
// the bill. So AI is rationed by the day: each device gets a day's uses,
// and all visitors together a ceiling on the day's total. A day is midnight
// to midnight UTC.
//
// The owner's own closet has no limit. It's said by its profile's username,
// from the terminal, and it goes with the closet if its code changes:
//
//   npm run live -- run aiBudget:setNoLimit '{"username": "avery.fits"}'
//
// ("on": false puts it back.) Or, without a profile, by its recovery code
// (SETTINGS → DATA & BACKUP) in a Convex setting, comma-separated:
//
//   npx convex env set AI_OWNER_CODES "XXXXX-XXXXX-XXXXX-XXXXX-XXXXX"

export type AiKind = "claude" | "image" | "enhance"

// A day's uses, for one visitor's device and for all of them together.
export const AI_DAILY: Record<AiKind, { device: number; visitors: number }> = {
  // Claude: analysing a piece, the Add Item form's category check, rating
  // an outfit, picking one (convex/pickOutfit.ts), reading a size chart. A
  // piece's analysis is well under a cent, a pick a cent or two and an
  // outfit's rating a few (convex/analyzeOutfit.ts), so visitors cost about
  // $20 a day at the very most, if every use were a rating.
  claude: { device: 50, visitors: 500 },
  // Pictures: outfit pictures on Cloudflare (paused).
  image: { device: 10, visitors: 50 },
  // ENHANCE PHOTOS (convex/enhance.ts), a photo each: a piece's front and
  // back are two. About 3.4 cents each on the owner's Google account, so
  // visitors cost about $3.40 a day at the very most.
  enhance: { device: 20, visitors: 100 },
}

/** What a device that's used its share of today's AI is told. */
export const DEVICE_LIMIT_REACHED = "This device has used today's AI in the demo — it resets at midnight UTC."
/** What anyone's told once all visitors together have used today's AI. */
export const DEMO_LIMIT_REACHED = "Today's AI for the demo is used up — it resets at midnight UTC."
/** The same two for ENHANCE PHOTOS, whose photos keep their plain cut-out. */
export const ENHANCED_ENOUGH = `That's today's ${AI_DAILY.enhance.device} enhanced photos used. There are more tomorrow, from midnight UTC.`
export const EVERYONE_ENHANCED_ENOUGH = "Everyone's enhanced photos for today are used up. There are more tomorrow, from midnight UTC."

const REFUSALS: Record<AiKind, { device: string; visitors: string }> = {
  claude: { device: DEVICE_LIMIT_REACHED, visitors: DEMO_LIMIT_REACHED },
  image: { device: DEVICE_LIMIT_REACHED, visitors: DEMO_LIMIT_REACHED },
  enhance: { device: ENHANCED_ENOUGH, visitors: EVERYONE_ENHANCED_ENOUGH },
}

// The row for all visitors together. Not a key, so no device can be it.
const VISITORS = "visitors"

const aiKind = v.union(v.literal("claude"), v.literal("image"), v.literal("enhance"))

/** The owner's devices, from AI_OWNER_CODES. */
function ownerDevices(): Set<string> {
  const codes = (process.env.AI_OWNER_CODES ?? "").split(/[\s,]+/).filter(Boolean)
  return new Set(codes.map(keyFromCode).filter((key): key is string => key !== null))
}

/** Whether a closet has no limit. Nothing it can say of itself: only the terminal. */
async function hasNoLimit(ctx: QueryCtx, owner: string): Promise<boolean> {
  if (ownerDevices().has(owner)) return true
  const profile = await ctx.db
    .query("profiles")
    .withIndex("by_owner", (q) => q.eq("owner", owner))
    .first()
  return profile?.noAiLimit === true
}

export const setNoLimit = internalMutation({
  args: { username: v.string(), on: v.optional(v.boolean()) },
  returns: v.string(),
  handler: async (ctx, args) => {
    const profile = await ctx.db
      .query("profiles")
      .withIndex("by_username", (q) => q.eq("username", args.username.toLowerCase().replace(/^@/, "")))
      .first()
    if (!profile) throw new ConvexError(`There's no profile called "${args.username}"`)
    const on = args.on ?? true
    await ctx.db.patch("profiles", profile._id, { noAiLimit: on || undefined })
    return on ? `@${profile.username} has no AI limit now.` : `@${profile.username} has the same AI limit as everyone else again.`
  },
})

const today = () => new Date().toISOString().slice(0, 10)

async function usage(ctx: QueryCtx, day: string, owner: string, kind: AiKind) {
  return await ctx.db
    .query("aiUse")
    .withIndex("by_day_owner_kind", (q) => q.eq("day", day).eq("owner", owner).eq("kind", kind))
    .unique()
}

/**
 * Counts one use of `kind` against `owner`'s day, and all visitors', or
 * throws a ConvexError saying the day's are used up (and counts nothing).
 */
export const spend = internalMutation({
  args: { owner: v.string(), kind: aiKind },
  returns: v.null(),
  handler: async (ctx, { owner, kind }) => {
    // Nothing's sent for a closet that hasn't said it can be, whoever's it is
    // and whatever asked.
    if (!(await mayUseAi(ctx, owner))) throw new ConvexError(AI_OFF)
    if (await hasNoLimit(ctx, owner)) return null
    const day = today()
    const mine = await usage(ctx, day, owner, kind)
    const everyone = await usage(ctx, day, VISITORS, kind)
    if ((mine?.count ?? 0) >= AI_DAILY[kind].device) throw new ConvexError(REFUSALS[kind].device)
    if ((everyone?.count ?? 0) >= AI_DAILY[kind].visitors) throw new ConvexError(REFUSALS[kind].visitors)
    for (const [row, who] of [
      [mine, owner],
      [everyone, VISITORS],
    ] as const) {
      if (row) await ctx.db.patch("aiUse", row._id, { count: row.count + 1 })
      else await ctx.db.insert("aiUse", { day, owner: who, kind, count: 1 })
    }
    // Earlier days' counts, a few at a time, so the table only ever holds
    // about today's.
    const old = await ctx.db
      .query("aiUse")
      .withIndex("by_day_owner_kind", (q) => q.lt("day", day))
      .take(20)
    for (const row of old) await ctx.db.delete("aiUse", row._id)
    return null
  },
})

/**
 * How many more photos this closet can enhance today, for the ENHANCE PHOTOS
 * switch to say when they're running out; null for one with no limit.
 */
export const enhancesLeft = query({
  args: { device: v.string() },
  returns: v.union(v.number(), v.null()),
  handler: async (ctx, args) => {
    const owner = ownerOf(args.device)
    if (await hasNoLimit(ctx, owner)) return null
    const mine = await usage(ctx, today(), owner, "enhance")
    const everyone = await usage(ctx, today(), VISITORS, "enhance")
    return Math.max(
      0,
      Math.min(AI_DAILY.enhance.device - (mine?.count ?? 0), AI_DAILY.enhance.visitors - (everyone?.count ?? 0))
    )
  },
})

/** For an action: spend (above), before it asks Anthropic, Google or Cloudflare. */
export async function spendAi(ctx: ActionCtx, owner: string, kind: AiKind): Promise<void> {
  await ctx.runMutation(internal.aiBudget.spend, { owner, kind })
}

/** Whether a saved error says the day's AI is used up, for a device or the demo. */
export function isDailyLimit(message: string | undefined): boolean {
  return message === DEVICE_LIMIT_REACHED || message === DEMO_LIMIT_REACHED
}

/** An error's message for saving on an outfit, ConvexError or not. */
export function messageOf(error: unknown): string {
  if (error instanceof ConvexError && typeof error.data === "string") return error.data
  return error instanceof Error ? error.message : String(error)
}
