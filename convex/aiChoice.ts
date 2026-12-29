import { mutation, query, type MutationCtx, type QueryCtx } from "./_generated/server"
import { v } from "convex/values"
import { ownerOf } from "./device"

// Whether a closet's photos, and what's written about its clothes, may be
// sent to AI. It's asked once, before the first of them would be
// (components/AiPermission.tsx), and changed in SETTINGS. Until it's said yes
// nothing is: spend (convex/aiBudget.ts), which everything that calls Claude,
// Gemini or Cloudflare goes through first, refuses, and an outfit is saved
// without being rated (convex/outfits.ts).
//
// The demo's clothes aren't anyone's, so a closet with nothing of its own yet
// has nothing to ask about.

async function choiceOf(ctx: QueryCtx | MutationCtx, owner: string) {
  return await ctx.db
    .query("aiChoices")
    .withIndex("by_owner", (q) => q.eq("owner", owner))
    .first()
}

// Nothing in it but example pieces, or nothing at all.
async function onlyExamples(ctx: QueryCtx | MutationCtx, owner: string): Promise<boolean> {
  const own = await ctx.db
    .query("items")
    .withIndex("by_owner", (q) => q.eq("owner", owner))
    .filter((q) => q.neq(q.field("example"), true))
    .first()
  return own === null
}

export async function mayUseAi(ctx: QueryCtx | MutationCtx, owner: string): Promise<boolean> {
  const choice = await choiceOf(ctx, owner)
  return choice ? choice.on : await onlyExamples(ctx, owner)
}

/** What it's said, null if it hasn't been asked, and whether it's still only the demo. */
export const mine = query({
  args: { device: v.string() },
  returns: v.object({ on: v.union(v.boolean(), v.null()), demo: v.boolean() }),
  handler: async (ctx, args) => {
    const owner = ownerOf(args.device)
    return { on: (await choiceOf(ctx, owner))?.on ?? null, demo: await onlyExamples(ctx, owner) }
  },
})

export const choose = mutation({
  args: { device: v.string(), on: v.boolean() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const owner = ownerOf(args.device)
    const choice = await choiceOf(ctx, owner)
    const said = { on: args.on, at: Date.now() }
    if (choice) await ctx.db.patch("aiChoices", choice._id, said)
    else await ctx.db.insert("aiChoices", { owner, ...said })
    return null
  },
})
