import type { MutationCtx } from "./_generated/server"
import type { Doc, Id } from "./_generated/dataModel"
import { ConvexError } from "convex/values"

// Stored files: whose each one is, and deleting them.
//
// A browser uploads a photo straight to storage, then says which file it was
// by its id. Nothing about an id says who uploaded it, so on its own any id
// would do: attaching someone else's photo to a piece of yours, then deleting
// the piece, would delete their photo. So each file is claimed for a closet
// the first time it's used (fileOwners in schema.ts), and only a file that's
// just been uploaded and that no closet has claimed can be.
//
// Every photo and outfit picture a closet lets go of goes through
// deleteFiles, so that a file the sample closet uses (sampleFiles in
// schema.ts, convex/sample.ts) is never deleted: a closet that loaded the
// sample shares the sample's files rather than having copies of its own.

// How long after it's uploaded a file can still be claimed. Saving follows an
// upload by seconds, but a restore uploads a whole closet first. Files from
// before there were claims are all older than this, so nobody can claim one.
export const UPLOAD_FRESH_MS = 24 * 60 * 60 * 1000
// The biggest file a closet can keep: a phone's full-size photo of a size
// chart, with room to spare. Pieces' photos are far smaller.
export const LARGEST_UPLOAD = 25 * 1024 * 1024

export const NOT_YOUR_UPLOAD = "That photo can't be used. Try adding it again"

async function claimOf(ctx: MutationCtx, file: Id<"_storage">) {
  return await ctx.db
    .query("fileOwners")
    .withIndex("by_file", (q) => q.eq("file", file))
    .first()
}

/**
 * A file, if it's one just uploaded that no closet has: the only kind a
 * browser can put on something, or ask to have thrown away. Null otherwise.
 */
export async function freshUpload(ctx: MutationCtx, id: Id<"_storage">) {
  const file = await ctx.db.system.get("_storage", id)
  if (file === null || Date.now() - file._creationTime > UPLOAD_FRESH_MS) return null
  return (await claimOf(ctx, id)) === null ? file : null
}

/**
 * Claims files a browser has just uploaded for its closet, before they go on
 * anything. Throws for a file that isn't new, that a closet has already, that
 * isn't a picture or that's too big. A restore's (`untyped`) can be of no
 * particular type: a backup may not have said what its photos were.
 */
export async function claimUploads(
  ctx: MutationCtx,
  owner: string,
  ids: (Id<"_storage"> | undefined)[],
  { untyped = false, refusal = NOT_YOUR_UPLOAD } = {}
): Promise<void> {
  const unique = [...new Set(ids.filter((id): id is Id<"_storage"> => id !== undefined))]
  for (const id of unique) {
    const file = await freshUpload(ctx, id)
    if (!file) throw new ConvexError(refusal)
    const type = file.contentType ?? ""
    const picture = type.startsWith("image/") || (untyped && (type === "" || type === "application/octet-stream"))
    if (!picture || file.size > LARGEST_UPLOAD) throw new ConvexError(refusal)
    await ctx.db.insert("fileOwners", { file: id, owner })
  }
}

// The most a small copy of a photo can be, and an outfit's picture: a few
// times what they come to.
export const LARGEST_SMALL = 500 * 1024
export const LARGEST_PICTURE = 1536 * 1024

/**
 * Claims a small copy or an outfit's picture (app/smallPhotos.ts) that a
 * browser has just uploaded. False when it isn't one this can keep: it's
 * thrown away, and the app goes on without.
 */
export async function claimMade(ctx: MutationCtx, owner: string, id: Id<"_storage">, largest: number): Promise<boolean> {
  const file = await freshUpload(ctx, id)
  if (!file) return false
  if (file.contentType !== "image/webp" || file.size > largest) {
    await ctx.storage.delete(id)
    return false
  }
  await ctx.db.insert("fileOwners", { file: id, owner })
  return true
}

/** Throws away an upload nothing needs after all. Only ever one no closet has. */
export async function discard(ctx: MutationCtx, id: Id<"_storage">): Promise<void> {
  if (await freshUpload(ctx, id)) await ctx.storage.delete(id)
}

/** Every file of a piece's, to delete with it. */
export const filesOfPiece = (item: Doc<"items">) => [
  item.frontImageId,
  item.backImageId,
  item.frontOriginalImageId,
  item.frontEnhancedImageId,
  item.backOriginalImageId,
  item.backEnhancedImageId,
  item.frontTakenImageId,
  item.backTakenImageId,
  item.frontSmallId,
  item.backSmallId,
]

type Side = "front" | "back"
type Photos = Pick<
  Doc<"items">,
  "frontImageId" | "frontOriginalImageId" | "frontEnhancedImageId" | "frontTakenImageId" | "backImageId" | "backOriginalImageId" | "backEnhancedImageId" | "backTakenImageId"
>

/** The photo as it was taken, on a piece from since those have been kept. */
export const takenOf = (item: Photos, side: Side) => (side === "front" ? item.frontTakenImageId : item.backTakenImageId)

/** The plain cut-out, whichever's on show. None while it's still to be made, though the enhanced one can be there already. */
export function originalOf(item: Photos, side: Side): Id<"_storage"> | undefined {
  const [shown, original, enhanced] =
    side === "front"
      ? [item.frontImageId, item.frontOriginalImageId, item.frontEnhancedImageId]
      : [item.backImageId, item.backOriginalImageId, item.backEnhancedImageId]
  return original ?? (shown === enhanced ? undefined : shown)
}

/** Whether a side's background is still to be taken out (convex/cutOuts.ts). */
export const waitsForCutOut = (item: Photos, side: Side) => takenOf(item, side) !== undefined && originalOf(item, side) === undefined

/** The small copy of the photo on show on a side, if it has one that's up to date. */
export function smallCopyOf(item: Doc<"items">, side: "front" | "back"): Id<"_storage"> | undefined {
  const [shown, small, of] =
    side === "front"
      ? [item.frontImageId, item.frontSmallId, item.frontSmallOf]
      : [item.backImageId, item.backSmallId, item.backSmallOf]
  return shown !== undefined && of === shown ? small : undefined
}

/** Whether the sample closet uses this file. */
export async function isSampleFile(ctx: MutationCtx, file: Id<"_storage">): Promise<boolean> {
  return (await ctx.db.query("sampleFiles").withIndex("by_file", (q) => q.eq("file", file)).first()) !== null
}

/**
 * Deletes stored files, skipping repeats, anything already gone and anything
 * the sample closet uses. A photo side can hold the same id in two fields
 * (the one on show is also its original or its cleaned-up version), and
 * deleting a file twice — or one that's missing — throws, which would take
 * the whole mutation down with it.
 */
export async function deleteFiles(ctx: MutationCtx, ids: (Id<"_storage"> | undefined)[]): Promise<void> {
  const unique = [...new Set(ids.filter((id): id is Id<"_storage"> => id !== undefined))]
  for (const id of unique) {
    if (await isSampleFile(ctx, id)) continue
    if (await ctx.db.system.get("_storage", id)) await ctx.storage.delete(id)
    const claim = await claimOf(ctx, id)
    if (claim) await ctx.db.delete("fileOwners", claim._id)
  }
}

/**
 * deleteFiles for a whole closet's worth (a restore, convex/backup.ts). What
 * one call can look up is limited, so what the sample uses and what this
 * closet has claimed are each read once rather than file by file.
 */
export async function deleteManyFiles(ctx: MutationCtx, owner: string, ids: Iterable<Id<"_storage">>): Promise<void> {
  const sample = new Set<string>((await ctx.db.query("sampleFiles").collect()).map(({ file }) => file))
  const claims = new Map<string, Doc<"fileOwners">>()
  for (const claim of await ctx.db
    .query("fileOwners")
    .withIndex("by_owner", (q) => q.eq("owner", owner))
    .collect()) {
    claims.set(claim.file, claim)
  }
  for (const id of new Set(ids)) {
    if (sample.has(id)) continue
    if (await ctx.db.system.get("_storage", id)) await ctx.storage.delete(id)
    const claim = claims.get(id)
    if (claim) await ctx.db.delete("fileOwners", claim._id)
  }
}
