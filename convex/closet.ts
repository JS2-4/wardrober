import { internalMutation, mutation, type MutationCtx } from "./_generated/server"
import { internal } from "./_generated/api"
import type { Id, TableNames } from "./_generated/dataModel"
import { v } from "convex/values"
import { BINNED_TABLES, CLOSET_TABLES, forgetAccountOf } from "./accounts"
import { filesIn } from "./backup"
import { binOf, ownerOf } from "./device"
import { deleteFiles } from "./files"
import { forgetVisitorRatings } from "./outfits"
import { forgetPieceRatings } from "./pieceShare"
import { profileOf, removeProfile } from "./profiles"

// DELETE MY CLOSET (SETTINGS): everything there is of someone. Its account and
// its profile go at once, and with them anything anyone else could see. The
// rest, which can be hundreds of pieces and their photos, goes a batch at a
// time just after, on its own, whether or not the page is still open. There's
// no getting it back, but from a backup they've saved.
//
// Its key opens nothing from then on. The browser forgets it and starts again
// with the demo (useDeleteCloset in contexts/account.ts).

const BATCH = 40

export const remove = mutation({
  args: { device: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const owner = ownerOf(args.device)
    await forgetAccountOf(ctx, owner)
    const profile = await profileOf(ctx, owner)
    if (profile) await removeProfile(ctx, profile)
    await sweepSome(ctx, owner)
    return null
  },
})

export const sweep = internalMutation({
  args: { owner: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    await sweepSome(ctx, args.owner)
    return null
  },
})

// A batch of what's left, and the next one after it until there's nothing.
async function sweepSome(ctx: MutationCtx, owner: string): Promise<void> {
  let room = BATCH
  // Files last: by then the ones still down as this closet's are in nothing.
  // What's in RECENTLY DELETED goes too (convex/deleted.ts).
  const places: [(typeof CLOSET_TABLES)[number], string][] = [
    ...BINNED_TABLES.map((table): [typeof table, string] => [table, binOf(owner)]),
    ...CLOSET_TABLES.filter((table) => table !== "fileOwners").map((table): [typeof table, string] => [table, owner]),
    ["fileOwners", owner],
  ]
  for (const [table, whose] of places) {
    if (room === 0) break
    const docs = await ctx.db
      .query(table as "items")
      .withIndex("by_owner", (q) => q.eq("owner", whose))
      .take(room)
    room -= docs.length
    for (const doc of docs) {
      const id = doc._id as string
      // A report still needs looking at. Only who made it goes.
      if ((table as string) === "reports") {
        await ctx.db.patch("reports", id as Id<"reports">, { owner: undefined })
        continue
      }
      const files = new Set<string>()
      filesIn(table, doc, files)
      await deleteFiles(ctx, [...files] as Id<"_storage">[])
      if ((table as string) === "items") await forgetPieceRatings(ctx, id as Id<"items">)
      if ((table as string) === "outfits") await forgetVisitorRatings(ctx, id as Id<"outfits">)
      // deleteFiles takes a file's claim with it, but for the sample's.
      if (await ctx.db.get(doc._id)) await ctx.db.delete(table as TableNames, doc._id)
    }
  }
  if (room > 0) room -= await sweepElsewhere(ctx, owner, room)
  if (room <= 0) await ctx.scheduler.runAfter(0, internal.closet.sweep, { owner })
}

// What's kept under its key in tables that aren't by owner: the stars it gave
// outfits and pieces it was sent, who's blocked it, and what it's used today.
async function sweepElsewhere(ctx: MutationCtx, owner: string, room: number): Promise<number> {
  const day = new Date().toISOString().slice(0, 10)
  const rows = [
    ...(await ctx.db
      .query("visitorRatings")
      .withIndex("by_rater", (q) => q.eq("rater", owner))
      .take(room)),
    ...(await ctx.db
      .query("pieceRatings")
      .withIndex("by_rater", (q) => q.eq("rater", owner))
      .take(room)),
    ...(await ctx.db
      .query("blocks")
      .withIndex("by_blocked", (q) => q.eq("blocked", owner))
      .take(room)),
    ...(await ctx.db
      .query("aiUse")
      .withIndex("by_day_owner_kind", (q) => q.eq("day", day).eq("owner", owner))
      .take(room)),
  ]
  for (const row of rows) await ctx.db.delete(row._id)
  return rows.length
}
