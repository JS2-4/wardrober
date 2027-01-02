import { internalMutation, mutation, query, type MutationCtx } from "./_generated/server"
import type { Doc, Id } from "./_generated/dataModel"
import { ConvexError, v } from "convex/values"
import { keyFromCode, LIMITS, ownerOf } from "./device"
import { isSampleFile, smallCopyOf } from "./files"
import { jobFields, MissingLink, shapeOf, swapIds } from "./backup"
import { pieceIdsOf } from "./outfits"
import { removeExamples } from "./examples"
import { demoPrice, demoWears } from "./demoNumbers"

// LOAD SAMPLE CLOSET. A new visitor's closet is empty, which shows them
// nothing of the app, so an empty closet can take a copy of a sample one:
// pieces and outfits the owner published from theirs, ready to sort, open,
// build outfits with, or delete.
//
// The owner publishes it from the terminal, with the recovery code of the
// closet to copy (SETTINGS → DATA & BACKUP), and again whenever it should
// change:
//
//   npx convex run sample:publish '{"code": "XXXXX-XXXXX-XXXXX-XXXXX-XXXXX"}'
//
// Pieces that shouldn't be in it are named in leaveOut, each by words of its
// name, brand, type or code, any order, any case; the outfits made with them
// stay out too. A name that matches nothing stops the publish, so a typo
// can't let a piece through, and says which pieces come closest:
//
//   npx convex run sample:publish '{"code": "…", "leaveOut": ["dove", "wb-01"]}'
//
// With "dryRun": true it changes nothing, and says what it would publish and
// leave out, to check first. Either way it says what's different from the
// sample there was (sinceLast). A browser that's showing the demo has a code
// too, and publishing that closet would only put the same demo back, so it's
// turned down.
//
// A copy has its own documents but shares the files, photos and outfit
// pictures alike, rather than duplicating them for everyone who looks.
// They're listed in sampleFiles, which convex/files.ts never deletes, so
// nothing a closet does to its copy, or the owner to the original, takes a
// file out from under the rest.

// The sample's own documents belong to this. It isn't a key, so no device
// can be it, read it or change it.
export const SAMPLE = "sample"

// What's in a sample: the pieces, then the outfits made of them.
const TABLES = ["items", "outfits"] as const
type SampleTable = (typeof TABLES)[number]

// Not copied: a sample starts unworn, and without the errors the owner's
// closet had (an outfit without a picture just has it made again). Nor what
// the owner paid for a piece, its size, the shape it's in or whether it's out
// of season: those stay theirs, and a demo's pieces get made-up wears and prices instead
// (convex/demoNumbers.ts). Nor the photos as they were taken, which have the
// owner's room in them.
const LEFT_OUT: Record<SampleTable, Set<string>> = {
  items: new Set(["timesWorn", "example", "itemValue", "size", "condition", "shareToken", "sharePrice", "outOfSeason", "demoWears", "frontTakenImageId", "backTakenImageId", "uncut"]),
  outfits: new Set(["lastWornAt", "previousWornAt", "timesWorn", "lookError", "lookFailedAt", "analysisError", "analysisAskedAt", "namedEarly", "needsAnalysis", "shareToken"]),
}

/**
 * Copies one closet's pieces and outfits into another, an outfit's pieces
 * pointing at their copies. Files aren't copied: the copies point at the
 * same ones, each passed to `onFile`. An outfit that points at a piece that
 * no longer exists leaves it out, as a backup does. Pieces in `skip` aren't
 * copied, and nor is any outfit made with one of them.
 */
async function copyCloset(
  ctx: MutationCtx,
  from: string,
  to: string,
  onFile: (file: Id<"_storage">) => Promise<void>,
  asExamples = false,
  skip: ReadonlySet<string> = new Set()
): Promise<Record<SampleTable, number>> {
  const newIds = new Map<string, Map<string, string>>()
  const counts: Record<SampleTable, number> = { items: 0, outfits: 0 }
  for (const table of TABLES) {
    const shape = shapeOf(table)
    const jobs = jobFields(table)
    const ids = new Map<string, string>()
    newIds.set(table, ids)
    // Oldest first, as they were made.
    const docs = await ctx.db
      .query(table)
      .withIndex("by_owner", (q) => q.eq("owner", from))
      .collect()
    const made = asExamples && table === "items" ? demoWears(docs as Doc<"items">[]) : []
    for (const [at, doc] of docs.entries()) {
      if (skip.has(doc._id)) continue
      if (table === "outfits" && pieceIdsOf(doc as Doc<"outfits">).some((id) => skip.has(id))) continue
      const fields: Record<string, unknown> = {}
      for (const [field, value] of Object.entries(doc)) {
        if (field.startsWith("_") || field === "owner" || jobs.has(field) || LEFT_OUT[table].has(field)) continue
        fields[field] = value
      }
      const files: Id<"_storage">[] = []
      let copy: unknown
      try {
        copy = swapIds(
          fields,
          shape,
          (target, id) => {
            if (target !== "_storage") return newIds.get(target)?.get(id)
            files.push(id as Id<"_storage">)
            return id
          },
          false,
          { count: 0 }
        )
      } catch (error) {
        if (error instanceof MissingLink) continue
        throw error
      }
      // Loaded into a closet, the pieces are its example pieces
      // (convex/examples.ts), with made-up wears and prices.
      const marked = asExamples && table === "items" ? { example: true, demoWears: made[at], timesWorn: made[at].length, itemValue: demoPrice(doc as Doc<"items">) } : {}
      ids.set(doc._id, await ctx.db.insert(table, { ...(copy as object), ...marked, owner: to } as never))
      for (const file of files) await onFile(file)
      counts[table]++
    }
  }
  return counts
}

const counts = v.object({ pieces: v.number(), outfits: v.number() })

// Words of a piece's name, or of a name in leaveOut: lowercase letters and
// digits, so "WB-01" is "wb 01" and "Yeezy WB-01" has both. A plural is its
// singular ("hoodies" is "hoodie"), and "grey" is "gray".
const wordsOf = (text: string) =>
  text
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean)
    .map((word) => (word === "grey" ? "gray" : word.length > 3 && word.endsWith("s") && !word.endsWith("ss") ? word.slice(0, -1) : word))

// What a piece can be named by: its name, brand, type and code.
const pieceWords = (piece: Doc<"items">) =>
  new Set(wordsOf(`${piece.name ?? ""} ${piece.brand ?? ""} ${piece.subcategory ?? ""} ${piece.code}`))

const nameOf = (piece: Doc<"items">) => piece.name ?? piece.code

/**
 * What's different about these pieces from the sample there is now, by name:
 * the ones it doesn't have, the ones only it has, and the ones it shows with
 * another front photo. The same photo is the same piece; of the rest, the
 * same code is, one for one, as two pieces can have the same code.
 */
async function sinceLastSample(ctx: MutationCtx, pieces: Doc<"items">[]) {
  const last = await ctx.db
    .query("items")
    .withIndex("by_owner", (q) => q.eq("owner", SAMPLE))
    .collect()
  // Takes the one that matches out of `last`, so nothing's matched twice.
  const take = (match: (piece: Doc<"items">) => boolean) => {
    const at = last.findIndex(match)
    return at >= 0 && last.splice(at, 1).length > 0
  }
  const others = pieces.filter((piece) => !take((was) => was.frontImageId === piece.frontImageId && (piece.frontImageId !== undefined || was.code === piece.code)))
  const added: string[] = []
  const newPhotos: string[] = []
  for (const piece of others) (take((was) => was.code === piece.code) ? newPhotos : added).push(nameOf(piece))
  return { added, removed: last.map(nameOf), newPhotos }
}

/**
 * The pieces that leaveOut names: each entry names every
 * piece whose name, brand, type or code has all its words. Throws for an
 * entry that names nothing, with the pieces that come closest.
 */
function piecesNamed(pieces: Doc<"items">[], leaveOut: string[], published: boolean): Doc<"items">[] {
  const named = new Map<string, Doc<"items">>()
  const unmatched: string[] = []
  for (const entry of leaveOut) {
    const wanted = wordsOf(entry)
    const hits = pieces.filter((piece) => {
      const words = pieceWords(piece)
      return wanted.length > 0 && wanted.every((word) => words.has(word))
    })
    if (hits.length === 0) {
      // Up to three pieces with the most of its words.
      const close = pieces
        .map((piece) => ({ piece, shared: wanted.filter((word) => pieceWords(piece).has(word)).length }))
        .filter(({ shared }) => shared > 0)
        .sort((a, b) => b.shared - a.shared)
        .slice(0, 3)
        .map(({ piece }) => `"${nameOf(piece)}"`)
      unmatched.push(`"${entry}"${close.length > 0 ? ` (closest: ${close.join(", ")})` : ""}`)
    }
    for (const hit of hits) named.set(hit._id, hit)
  }
  if (unmatched.length > 0) {
    throw new ConvexError(
      `${published ? "Nothing was published" : "Checked, nothing changed"}: no piece is named ${unmatched.join(", ")}. ` +
        "Use words from the piece's name, brand or code as the closet shows them."
    )
  }
  return [...named.values()]
}

/**
 * Makes the closet of the device whose recovery code is given the sample, in
 * place of the last one, without the pieces leaveOut names or the outfits
 * made with them. The last one's files stay: closets that loaded it may
 * still show them.
 */
export const publish = internalMutation({
  args: { code: v.string(), leaveOut: v.optional(v.array(v.string())), dryRun: v.optional(v.boolean()) },
  returns: v.object({
    pieces: v.number(),
    outfits: v.number(),
    // What leaveOut kept out, by name, to check it's what was meant.
    leftOut: v.optional(v.array(v.string())),
    outfitsLeftOut: v.optional(v.number()),
    // What's different from the last sample, by name (sinceLastSample): all
    // empty when it's the same pieces with the same photos.
    sinceLast: v.object({ added: v.array(v.string()), removed: v.array(v.string()), newPhotos: v.array(v.string()) }),
    // A dry run's: the pieces it would publish, by name.
    wouldPublish: v.optional(v.array(v.string())),
    // And how many of those pieces and outfits have no small picture yet
    // (app/smallPhotos.ts). A demo has only the ones that are published with
    // it, so it's worth waiting for the closet's to be made: opening the
    // closet and the outfits page does it.
    withoutSmallPictures: v.optional(v.object({ pieces: v.number(), outfits: v.number() })),
  }),
  handler: async (ctx, args) => {
    const from = keyFromCode(args.code)
    if (!from) throw new ConvexError("That isn't a recovery code. Copy it from SETTINGS → DATA & BACKUP → CODES & BACKUPS.")
    const pieces = await ctx.db
      .query("items")
      .withIndex("by_owner", (q) => q.eq("owner", from))
      .collect()
    // A browser showing the demo has its own copy of the sample, and a code
    // for it. Publishing that would say it had worked and change nothing.
    if (pieces.length > 0 && pieces.every((piece) => piece.example === true)) {
      throw new ConvexError(
        `${args.dryRun ? "Checked, nothing changed" : "Nothing was published"}: that's the code of a browser that's showing the demo, ` +
          "so it would only publish the same demo again. Copy the code from SETTINGS → DATA & BACKUP → CODES & BACKUPS where you see your own pieces."
      )
    }
    // Checked before the last sample goes, so a bad name leaves it in place.
    const leftOut = args.leaveOut ? piecesNamed(pieces, args.leaveOut, !args.dryRun) : []
    const skip = new Set<string>(leftOut.map((piece) => piece._id))
    const kept = pieces.filter((piece) => !skip.has(piece._id))
    const sinceLast = await sinceLastSample(ctx, kept)
    if (args.dryRun) {
      // What copyCloset would copy: every piece not left out, and every
      // outfit all of whose pieces are copied.
      const keptIds = new Set<string>(kept.map((piece) => piece._id))
      const outfits = await ctx.db
        .query("outfits")
        .withIndex("by_owner", (q) => q.eq("owner", from))
        .collect()
      const whole = outfits.filter((outfit) => pieceIdsOf(outfit).every((id) => keptIds.has(id)))
      return {
        pieces: kept.length,
        outfits: whole.length,
        leftOut: leftOut.map(nameOf),
        outfitsLeftOut: outfits.filter((outfit) => pieceIdsOf(outfit).some((id) => skip.has(id))).length,
        sinceLast,
        wouldPublish: kept.map(nameOf),
        withoutSmallPictures: {
          pieces: kept.filter((piece) => piece.frontImageId && !smallCopyOf(piece, "front")).length,
          outfits: whole.filter((outfit) => !outfit.pictureId).length,
        },
      }
    }
    for (const table of TABLES) {
      const old = await ctx.db
        .query(table)
        .withIndex("by_owner", (q) => q.eq("owner", SAMPLE))
        .collect()
      for (const doc of old) await ctx.db.delete(table, doc._id)
    }
    const copied = await copyCloset(
      ctx,
      from,
      SAMPLE,
      async (file) => {
        if (!(await isSampleFile(ctx, file))) await ctx.db.insert("sampleFiles", { file })
      },
      false,
      skip
    )
    if (copied.items === 0) throw new ConvexError("That closet has no pieces to publish")
    if (!args.leaveOut) return { pieces: copied.items, outfits: copied.outfits, sinceLast }
    const outfits = await ctx.db
      .query("outfits")
      .withIndex("by_owner", (q) => q.eq("owner", from))
      .collect()
    return {
      pieces: copied.items,
      outfits: copied.outfits,
      leftOut: leftOut.map(nameOf),
      outfitsLeftOut: outfits.filter((outfit) => pieceIdsOf(outfit).some((id) => skip.has(id))).length,
      sinceLast,
    }
  },
})

/** How big the sample is, for the offer to load it; null when there isn't one. */
export const sampleInfo = query({
  args: { device: v.string() },
  returns: v.union(v.null(), counts),
  handler: async (ctx, args) => {
    ownerOf(args.device)
    const pieces = await ctx.db
      .query("items")
      .withIndex("by_owner", (q) => q.eq("owner", SAMPLE))
      .take(LIMITS.items)
    if (pieces.length === 0) return null
    const outfits = await ctx.db
      .query("outfits")
      .withIndex("by_owner", (q) => q.eq("owner", SAMPLE))
      .take(1000)
    return { pieces: pieces.length, outfits: outfits.length }
  },
})

/** LOAD SAMPLE CLOSET: a copy of the sample, into a closet with no pieces. */
export const loadSample = mutation({
  args: { device: v.string() },
  returns: counts,
  handler: async (ctx, args) => {
    const owner = ownerOf(args.device)
    const own = await ctx.db
      .query("items")
      .withIndex("by_owner", (q) => q.eq("owner", owner))
      .first()
    if (own) throw new ConvexError("The sample closet only goes into an empty closet")
    const copied = await copyCloset(ctx, SAMPLE, owner, async () => {}, true)
    if (copied.items === 0) throw new ConvexError("There's no sample closet to load yet")
    return { pieces: copied.items, outfits: copied.outfits }
  },
})

/**
 * START THE DEMO OVER (SETTINGS): a demo closet, one with only example
 * pieces, goes back to the sample as it was published, whatever's been
 * deleted, changed or made in it since. A closet with pieces of its own
 * isn't a demo any more, and is left alone.
 */
export const restartDemo = mutation({
  args: { device: v.string() },
  returns: counts,
  handler: async (ctx, args) => {
    const owner = ownerOf(args.device)
    const own = (
      await ctx.db
        .query("items")
        .withIndex("by_owner", (q) => q.eq("owner", owner))
        .collect()
    ).some((piece) => piece.example !== true)
    if (own) throw new ConvexError("Only a demo closet, with no pieces of your own, can start over")
    const sample = await ctx.db
      .query("items")
      .withIndex("by_owner", (q) => q.eq("owner", SAMPLE))
      .first()
    if (!sample) throw new ConvexError("There's no sample closet to load yet")
    await removeExamples(ctx, owner)
    const copied = await copyCloset(ctx, SAMPLE, owner, async () => {}, true)
    return { pieces: copied.items, outfits: copied.outfits }
  },
})
