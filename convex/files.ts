import type { MutationCtx } from "./_generated/server"
import type { Id } from "./_generated/dataModel"

// Deleting stored files. Every photo and outfit picture a closet lets go of
// goes through here, so that a file the sample closet uses (sampleFiles in
// schema.ts, convex/sample.ts) is never deleted: a closet that loaded the
// sample shares the sample's files rather than having copies of its own.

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
  }
}
