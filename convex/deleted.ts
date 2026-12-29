import { internalMutation, mutation, query, type MutationCtx, type QueryCtx } from "./_generated/server"
import { internal } from "./_generated/api"
import type { Doc, Id } from "./_generated/dataModel"
import { ConvexError, v } from "convex/values"
import { DAYS_KEPT } from "./daysKept"
import { binOf, checkRoom, ownerOf, owns } from "./device"
import { removeExamples } from "./examples"
import { deleteFiles, filesOfPiece, smallCopyOf } from "./files"
import { forgetPicturesWith, piecesOf, pictureUrlOf, rateAgainWithout, removeOutfit } from "./outfits"

// RECENTLY DELETED (SETTINGS → DATA & BACKUP). A piece or an outfit that's
// deleted is kept for 30 days, to put back, then goes for good.
//
// It stays the document it was, photos and all, under another owner: the
// closet's bin (binOf in convex/device.ts). Everything in the app reads a
// closet by its owner, so what's in the bin is nowhere else, and since no key
// can be a bin's name, nobody can open one. Put back, it's the same document
// again, so an outfit has its piece back, and a collection its outfit.
//
// What other people could see of it goes straight away, and isn't put back:
// its share link and the stars given through it, and its post. The demo's
// pieces, and outfits made with them, aren't kept: START THE DEMO OVER has
// them.

const KEPT_MS = DAYS_KEPT * 24 * 60 * 60 * 1000
// How many of each are kept: past that, the oldest go early. A closet can
// hold 300 pieces, so deleting and adding again can't fill the storage.
export const MOST_KEPT = 100

type Table = "items" | "outfits"
const vKind = v.union(v.literal("PIECE"), v.literal("OUTFIT"))

// What's in a closet's bin, the latest deleted first.
async function binned<T extends Table>(ctx: QueryCtx, table: T, owner: string): Promise<Doc<T>[]> {
  const docs = (await ctx.db
    .query(table as "items")
    .withIndex("by_owner", (q) => q.eq("owner", binOf(owner)))
    .collect()) as Doc<"items">[]
  return docs.sort((a, b) => (b.deletedAt ?? 0) - (a.deletedAt ?? 0)) as unknown[] as Doc<T>[]
}

/**
 * Puts a piece or an outfit in the bin. Whatever goes with it straight away
 * has been seen to already (items.deleteItem, outfits.deleteOutfit).
 */
export async function bin(ctx: MutationCtx, table: Table, doc: Doc<"items"> | Doc<"outfits">): Promise<void> {
  const owner = doc.owner!
  const change = { owner: binOf(owner), deletedAt: Date.now(), shareToken: undefined }
  if (table === "items") await ctx.db.patch("items", doc._id as Id<"items">, { ...change, sharePrice: undefined })
  else await ctx.db.patch("outfits", doc._id as Id<"outfits">, change)
  for (const old of (await binned(ctx, table, owner)).slice(MOST_KEPT)) await destroy(ctx, table, old)
}

/** Deletes something in the bin for good, its photos with it. */
async function destroy(ctx: MutationCtx, table: Table, doc: Doc<"items"> | Doc<"outfits">): Promise<void> {
  if (table === "outfits") return await removeOutfit(ctx, doc as Doc<"outfits">)
  await deleteFiles(ctx, filesOfPiece(doc as Doc<"items">))
  await ctx.db.delete("items", doc._id as Id<"items">)
}

// How many go in one call: each can have several photos.
const BATCH = 20

/** Every day (convex/crons.ts): whatever's had its 30 days goes for good, a batch at a time. */
export const sweep = internalMutation({
  args: {},
  returns: v.null(),
  handler: async (ctx) => {
    let room = BATCH
    for (const table of ["outfits", "items"] as const) {
      // Not the ones that haven't been deleted, which have no time.
      const old = await ctx.db
        .query(table as "items")
        .withIndex("by_deletedAt", (q) => q.gt("deletedAt", 0).lte("deletedAt", Date.now() - KEPT_MS))
        .take(room)
      room -= old.length
      for (const doc of old) await destroy(ctx, table, doc)
    }
    if (room === 0) await ctx.scheduler.runAfter(0, internal.deleted.sweep, {})
    return null
  },
})

/** How long what's deleted is kept, for the question before it is (components/WhereItGoes.tsx). */
export const days = query({
  args: { device: v.string() },
  returns: v.number(),
  handler: async () => DAYS_KEPT,
})

/** The list: what's there, the latest deleted first, and when each goes for good. */
export const list = query({
  args: { device: v.string() },
  returns: v.array(
    v.object({
      id: v.string(),
      kind: vKind,
      name: v.union(v.string(), v.null()),
      pictureUrl: v.union(v.string(), v.null()),
      goesAt: v.number(),
    })
  ),
  handler: async (ctx, args) => {
    const owner = ownerOf(args.device)
    const pieces = await Promise.all(
      (await binned(ctx, "items", owner)).map(async (item) => {
        const side = (item.backFirst && item.backImageId) || !item.frontImageId ? "back" : "front"
        const file = smallCopyOf(item, side) ?? (side === "back" ? item.backImageId : item.frontImageId)
        return { id: item._id as string, kind: "PIECE" as const, name: item.name ?? item.code, pictureUrl: file ? await ctx.storage.getUrl(file) : null, goesAt: (item.deletedAt ?? 0) + KEPT_MS }
      })
    )
    const outfits = await Promise.all(
      (await binned(ctx, "outfits", owner)).map(async (outfit) => {
        const worn = await piecesOf(ctx, owner, outfit)
        const first = worn.find((piece) => piece.frontImageUrl)
        const pictureUrl = (await pictureUrlOf(ctx, outfit, worn)) ?? first?.frontSmallUrl ?? first?.frontImageUrl ?? null
        return { id: outfit._id as string, kind: "OUTFIT" as const, name: outfit.name ?? null, pictureUrl, goesAt: (outfit.deletedAt ?? 0) + KEPT_MS }
      })
    )
    return [...pieces, ...outfits].sort((a, b) => b.goesAt - a.goesAt)
  },
})

/** PUT BACK: where it was, as it was. */
export const putBack = mutation({
  args: { device: v.string(), kind: vKind, id: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const owner = ownerOf(args.device)
    const gone = new ConvexError("That's been deleted for good")
    if (args.kind === "PIECE") {
      const id = ctx.db.normalizeId("items", args.id)
      const item = id && (await ctx.db.get(id))
      if (!item || !owns(item, binOf(owner))) throw gone
      // As for one that's just been added (items.createItem).
      await removeExamples(ctx, owner, item.category)
      await checkRoom(ctx, "items", owner)
      await ctx.db.patch("items", item._id, { owner, deletedAt: undefined })
      // The outfits it was in have it again, so they're pictured and rated with it.
      await forgetPicturesWith(ctx, owner, item._id)
      await rateAgainWithout(ctx, owner, item._id)
      return null
    }
    const id = ctx.db.normalizeId("outfits", args.id)
    const outfit = id && (await ctx.db.get(id))
    if (!outfit || !owns(outfit, binOf(owner))) throw gone
    await ctx.db.patch("outfits", outfit._id, { owner, deletedAt: undefined })
    await moveWears(ctx, outfit._id, owner)
    return null
  },
})

/** An outfit's days on the calendar, and their selfies, go to the bin with it and come back with it. */
export async function moveWears(ctx: MutationCtx, outfitId: Id<"outfits">, to: string): Promise<void> {
  const wears = await ctx.db
    .query("wears")
    .withIndex("by_outfit", (q) => q.eq("outfitId", outfitId))
    .collect()
  for (const wear of wears) await ctx.db.patch("wears", wear._id, { owner: to })
}

async function emptySome(ctx: MutationCtx, owner: string): Promise<void> {
  const [outfits, items] = [await binned(ctx, "outfits", owner), await binned(ctx, "items", owner)]
  const all = [...outfits.map((doc) => ["outfits", doc] as const), ...items.map((doc) => ["items", doc] as const)]
  for (const [table, doc] of all.slice(0, BATCH)) await destroy(ctx, table, doc)
  if (all.length > BATCH) await ctx.scheduler.runAfter(0, internal.deleted.emptyMore, { owner })
}

/** DELETE ALL NOW: everything in the list, for good. */
export const empty = mutation({
  args: { device: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    await emptySome(ctx, ownerOf(args.device))
    return null
  },
})

export const emptyMore = internalMutation({
  args: { owner: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    await emptySome(ctx, args.owner)
    return null
  },
})
