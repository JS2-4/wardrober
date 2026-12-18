import { internalMutation, type ActionCtx, type MutationCtx } from "./_generated/server"
import { internal } from "./_generated/api"
import { ConvexError, v } from "convex/values"
import { keyFromCode } from "./device"

// The AI features run on the owner's Anthropic, Google and Cloudflare
// accounts, and the site is public, so anyone passing through could run up
// the bill. So AI is rationed by the day: each device gets a day's uses,
// and all visitors together a ceiling on the day's total. A day is midnight
// to midnight UTC.
//
// The owner's own devices have no limit: their recovery codes (SETTINGS →
// RECOVERY CODE) go in a Convex setting, comma-separated, set once from the
// terminal:
//
//   npx convex env set AI_OWNER_CODES "XXXXX-XXXXX-XXXXX-XXXXX-XXXXX"

export type AiKind = "claude" | "image"

// A day's uses, for one visitor's device and for all of them together.
export const AI_DAILY: Record<AiKind, { device: number; visitors: number }> = {
  // Claude: analysing a piece, the Add Item form's category check, rating
  // an outfit, reading a size chart. A piece's analysis is well under a
  // cent and an outfit's rating a few (convex/analyzeOutfit.ts), so
  // visitors cost about $20 a day at the very most, if every use were a
  // rating.
  claude: { device: 50, visitors: 500 },
  // Pictures: ENHANCE PHOTOS on Nano Banana 3, about 3.4 cents each
  // (convex/enhance.ts), and outfit pictures on Cloudflare (paused). So
  // visitors cost about $1.70 a day at most.
  image: { device: 10, visitors: 50 },
}

/** What a device that's used its share of today's AI is told. */
export const DEVICE_LIMIT_REACHED = "This device has used today's AI in the demo — it resets at midnight UTC."
/** What anyone's told once all visitors together have used today's AI. */
export const DEMO_LIMIT_REACHED = "Today's AI for the demo is used up — it resets at midnight UTC."

// The row for all visitors together. Not a key, so no device can be it.
const VISITORS = "visitors"

const aiKind = v.union(v.literal("claude"), v.literal("image"))

/** The owner's devices, from AI_OWNER_CODES. */
function ownerDevices(): Set<string> {
  const codes = (process.env.AI_OWNER_CODES ?? "").split(/[\s,]+/).filter(Boolean)
  return new Set(codes.map(keyFromCode).filter((key): key is string => key !== null))
}

async function usage(ctx: MutationCtx, day: string, owner: string, kind: AiKind) {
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
    if (ownerDevices().has(owner)) return null
    const day = new Date().toISOString().slice(0, 10)
    const mine = await usage(ctx, day, owner, kind)
    const everyone = await usage(ctx, day, VISITORS, kind)
    if ((mine?.count ?? 0) >= AI_DAILY[kind].device) throw new ConvexError(DEVICE_LIMIT_REACHED)
    if ((everyone?.count ?? 0) >= AI_DAILY[kind].visitors) throw new ConvexError(DEMO_LIMIT_REACHED)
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

/** For an action: spend (above), before it asks Anthropic or Cloudflare. */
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
