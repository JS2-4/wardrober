import { internalAction, internalMutation, mutation, query, type MutationCtx } from "./_generated/server"
import { internal } from "./_generated/api"
import type { Doc, Id } from "./_generated/dataModel"
import { ConvexError, v, type Infer } from "convex/values"
import { keyFromCode, LIMITS, ownerOf } from "./device"
import { deleteFiles, filesOfPiece, isSampleFile, smallCopyOf } from "./files"
import { jobFields, MissingLink, shapeOf, swapIds } from "./backup"
import { forgetPicturesWith, pieceIdsOf, rateAgainWithout, removeOutfit } from "./outfits"
import { forgetPieceRatings } from "./pieceShare"
import { closetAfter } from "./stats"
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
// It goes by what's named each time, not by what was before. To have only the
// pieces and outfits the demo has already, as they are in the closet now (with
// their new photos and names), and nothing that's been left out of it or added
// since, it's "update": true, with or without more to leave out. They can be
// named as the demo has them or as the closet does:
//
//   npx convex run sample:publish '{"code": "…", "update": true, "leaveOut": ["dove"]}'
//
// With "dryRun": true it changes nothing, and says what it would publish and
// leave out, and any name it can't find, to check first. Either way it says
// what's different from the sample there was (sinceLast). A browser that's
// showing the demo has a code too, and publishing that closet would only put
// the same demo back, so it's turned down.
//
// Every closet that has the demo, or some of it still, is brought up to date
// with it after (updateDemos), which can be done by itself too:
//
//   npx convex run sample:updateDemos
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
 * no longer exists leaves it out, as a backup does. What's in `skip` isn't
 * copied, and nor is any outfit made with a piece that's in it.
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

/** What a piece is called, and what it was in the sample, if that's something else. */
const nowCalled = (piece: Doc<"items">, was?: Doc<"items">) => (was && nameOf(was) !== nameOf(piece) ? `${nameOf(was)} → ${nameOf(piece)}` : nameOf(piece))

/**
 * Which of the sample's each of these is a later version of. A copy keeps when
 * it was made, which nothing changes after, so that's the same one whatever's
 * been done to its name and photos; of any made at once, the one that's most
 * like it. The same photo is the same piece too.
 */
function inSample<D extends Doc<"items"> | Doc<"outfits">>(docs: D[], sample: D[]): Map<string, D> {
  const left = [...sample]
  const found = new Map<string, D>()
  const same = (field: string) => (one: D, was: D) => (one as Record<string, unknown>)[field] !== undefined && (one as Record<string, unknown>)[field] === (was as Record<string, unknown>)[field]
  const [made, photo, code] = ["createdAt", "frontImageId", "code"].map(same)
  const ways = [(one: D, was: D) => made(one, was) && photo(one, was), (one: D, was: D) => made(one, was) && code(one, was), made, photo]
  for (const way of ways) {
    for (const one of docs) {
      if (found.has(one._id)) continue
      const at = left.findIndex((was) => way(one, was))
      if (at >= 0) found.set(one._id, left.splice(at, 1)[0])
    }
  }
  return found
}

/**
 * The pieces that leaveOut names: each entry names every piece whose name,
 * brand, type or code has all its words, as it is now or as the sample has it.
 * And the entries that name nothing, with the pieces that come closest.
 */
function piecesNamed(pieces: Doc<"items">[], leaveOut: string[], were: Map<string, Doc<"items">>) {
  const named = new Set<string>()
  const notFound: string[] = []
  const wordsFor = (piece: Doc<"items">) => {
    const was = were.get(piece._id)
    return [pieceWords(piece), ...(was ? [pieceWords(was)] : [])]
  }
  for (const entry of leaveOut) {
    const wanted = wordsOf(entry)
    const hits = pieces.filter((piece) => wanted.length > 0 && wordsFor(piece).some((words) => wanted.every((word) => words.has(word))))
    if (hits.length === 0) {
      // Up to three pieces with the most of its words.
      const close = pieces
        .map((piece) => ({ piece, shared: Math.max(...wordsFor(piece).map((words) => wanted.filter((word) => words.has(word)).length)) }))
        .filter(({ shared }) => shared > 0)
        .sort((a, b) => b.shared - a.shared)
        .slice(0, 3)
        .map(({ piece }) => `"${nowCalled(piece, were.get(piece._id))}"`)
      notFound.push(`"${entry}"${close.length > 0 ? ` (closest: ${close.join(", ")})` : ""}`)
    }
    for (const hit of hits) named.add(hit._id)
  }
  return { named, notFound }
}

/**
 * Makes the closet of the device whose recovery code is given the sample, in
 * place of the last one, without the pieces leaveOut names or the outfits
 * made with them; `update`, only what the last one had. The last one's files
 * stay: closets that loaded it may still show them.
 */
export const publish = internalMutation({
  args: { code: v.string(), leaveOut: v.optional(v.array(v.string())), update: v.optional(v.boolean()), dryRun: v.optional(v.boolean()) },
  returns: v.object({
    pieces: v.number(),
    outfits: v.number(),
    // What leaveOut kept out, by name, to check it's what was meant. One
    // that's been renamed since the last sample is "its name there → its name
    // now", here and below.
    leftOut: v.optional(v.array(v.string())),
    outfitsLeftOut: v.optional(v.number()),
    // A dry run's: what leaveOut names that nothing's called, and what's
    // closest. Publishing stops at these.
    notFound: v.optional(v.array(v.string())),
    // An update's: what the closet has that the sample didn't, and still
    // doesn't.
    notInDemo: v.optional(v.object({ pieces: v.array(v.string()), outfits: v.number() })),
    // What's different from the last sample, by name: all empty when it's the
    // same pieces with the same photos and names.
    sinceLast: v.object({ added: v.array(v.string()), removed: v.array(v.string()), newPhotos: v.array(v.string()), newNames: v.array(v.string()) }),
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
    const nothing = args.dryRun ? "Checked, nothing changed" : "Nothing was published"
    const all = async <Table extends SampleTable>(table: Table, owner: string) =>
      (await ctx.db
        .query(table as "items")
        .withIndex("by_owner", (q) => q.eq("owner", owner))
        .collect()) as unknown[] as Doc<Table>[]
    const pieces = await all("items", from)
    // A browser showing the demo has its own copy of the sample, and a code
    // for it. Publishing that would say it had worked and change nothing.
    if (pieces.length > 0 && pieces.every((piece) => piece.example === true)) {
      throw new ConvexError(
        `${nothing}: that's the code of a browser that's showing the demo, ` +
          "so it would only publish the same demo again. Copy the code from SETTINGS → DATA & BACKUP → CODES & BACKUPS where you see your own pieces."
      )
    }
    if (pieces.length === 0) throw new ConvexError("That closet has no pieces to publish")
    const outfits = await all("outfits", from)
    const [lastPieces, lastOutfits] = [await all("items", SAMPLE), await all("outfits", SAMPLE)]
    if (args.update && lastPieces.length === 0) throw new ConvexError(`${nothing}: there's no demo to update yet`)
    const [were, outfitsWere] = [inSample(pieces, lastPieces), inSample(outfits, lastOutfits)]

    // Checked before the last sample goes, so a bad name leaves it in place.
    const { named, notFound } = piecesNamed(pieces, args.leaveOut ?? [], were)
    if (notFound.length > 0 && !args.dryRun) {
      throw new ConvexError(
        `${nothing}: no piece is named ${notFound.join(", ")}. Use words from the piece's name, brand or code as the closet or the demo shows them.`
      )
    }
    const others = args.update ? pieces.filter((piece) => !were.has(piece._id)) : []
    const otherOutfits = args.update ? outfits.filter((outfit) => !outfitsWere.has(outfit._id)) : []
    const skip = new Set<string>([...named, ...[...others, ...otherOutfits].map((one) => one._id)])
    const kept = pieces.filter((piece) => !skip.has(piece._id))
    if (kept.length === 0) throw new ConvexError(`${nothing}: that would leave nothing in the demo`)
    const called = (piece: Doc<"items">) => nowCalled(piece, were.get(piece._id))
    const madeWith = (outfit: Doc<"outfits">, which: ReadonlySet<string>) => pieceIdsOf(outfit).some((id) => which.has(id))

    const still = new Set<string>(kept.flatMap((piece) => were.get(piece._id)?._id ?? []))
    const said = {
      ...(args.leaveOut && {
        leftOut: pieces.filter((piece) => named.has(piece._id)).map(called),
        outfitsLeftOut: outfits.filter((outfit) => !otherOutfits.includes(outfit) && madeWith(outfit, named)).length,
      }),
      ...(args.update && { notInDemo: { pieces: others.filter((piece) => !named.has(piece._id)).map(nameOf), outfits: otherOutfits.length } }),
      sinceLast: {
        added: kept.filter((piece) => !were.has(piece._id)).map(nameOf),
        removed: lastPieces.filter((was) => !still.has(was._id)).map(nameOf),
        newPhotos: kept.filter((piece) => were.has(piece._id) && were.get(piece._id)!.frontImageId !== piece.frontImageId).map(nameOf),
        newNames: kept.filter((piece) => were.has(piece._id) && nameOf(were.get(piece._id)!) !== nameOf(piece)).map(called),
      },
    }
    if (args.dryRun) {
      // What copyCloset would copy: every piece not left out, and every
      // outfit all of whose pieces are copied.
      const keptIds = new Set<string>(kept.map((piece) => piece._id))
      const whole = outfits.filter((outfit) => !skip.has(outfit._id) && pieceIdsOf(outfit).every((id) => keptIds.has(id)))
      return {
        pieces: kept.length,
        outfits: whole.length,
        ...said,
        ...(notFound.length > 0 && { notFound }),
        wouldPublish: kept.map(called),
        withoutSmallPictures: {
          pieces: kept.filter((piece) => piece.frontImageId && !smallCopyOf(piece, "front")).length,
          outfits: whole.filter((outfit) => !outfit.pictureId).length,
        },
      }
    }
    for (const was of lastPieces) await ctx.db.delete("items", was._id)
    for (const was of lastOutfits) await ctx.db.delete("outfits", was._id)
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
    await ctx.scheduler.runAfter(0, internal.sample.updateDemos, {})
    return { pieces: copied.items, outfits: copied.outfits, ...said }
  },
})

// What's a closet's own on its copy of something in the sample, and stays as it
// is when that's brought up to date.
const THEIRS: Record<SampleTable, Set<string>> = {
  items: new Set([...LEFT_OUT.items, "favorite", "deletedAt"]),
  outfits: new Set([...LEFT_OUT.outfits, "favorite", "deletedAt"]),
}

/** What to change on a copy for it to be as the sample has it, `mine` being the ids it has its pieces by. */
function asSampled<Table extends SampleTable>(table: Table, copy: Doc<Table>, sampled: Doc<Table>, mine: Map<string, string> = new Map()): Record<string, unknown> {
  const [theirs, jobs] = [new Set(THEIRS[table]), jobFields(table)]
  if (table === "outfits" && (copy as unknown as Doc<"outfits">).tagsEdited) theirs.add("tags").add("tagsEdited")
  const counts = (field: string) => !field.startsWith("_") && field !== "owner" && !jobs.has(field) && !theirs.has(field)
  const fields = Object.fromEntries(Object.entries(sampled).filter(([field]) => counts(field)))
  const swapped = swapIds(fields, shapeOf(table), (target, id) => (target === "_storage" ? id : mine.get(id)), false, { count: 0 }) as Record<string, unknown>
  for (const field of Object.keys(copy)) if (counts(field) && !(field in swapped)) swapped[field] = undefined
  return swapped
}

// An outfit that came with the demo is from before its closet had it. One
// that's made there is made and saved at once.
const CAME_WITH_MS = 60 * 1000
const cameWith = (outfit: Doc<"outfits">) => outfit._creationTime - outfit.createdAt > CAME_WITH_MS

/**
 * Brings the next closet after this one that has any of the demo up to date
 * with the sample: its example pieces, and the outfits that came with them,
 * are as the sample has them now, and what the sample hasn't got any more is
 * gone. What's been made there stays: an outfit with a piece that's gone goes
 * on without it, as when a piece is deleted. So do an example piece with a
 * photo of their own on it, hearts, wears and prices. null when there are no
 * more closets.
 */
export const updateNext = internalMutation({
  args: { after: v.string() },
  returns: v.union(v.null(), v.object({ closet: v.string(), updated: v.number(), removed: v.number() })),
  handler: async (ctx, args) => {
    const owner = await closetAfter(ctx, args.after)
    if (owner === null) return null
    const all = async <Table extends SampleTable>(table: Table, whose: string) =>
      (await ctx.db
        .query(table as "items")
        .withIndex("by_owner", (q) => q.eq("owner", whose))
        .collect()) as unknown[] as Doc<Table>[]
    const examples = []
    const pieces = await all("items", owner)
    for (const piece of pieces) {
      if (piece.example && (!piece.frontImageId || (await isSampleFile(ctx, piece.frontImageId)))) examples.push(piece)
    }
    const sample = examples.length > 0 ? await all("items", SAMPLE) : []
    if (sample.length === 0) return { closet: owner, updated: 0, removed: 0 }
    const sampled = inSample(examples, sample)
    // A demo from before all of what's in the sample now.
    if (sampled.size === 0 && examples.length === pieces.length) {
      await removeExamples(ctx, owner)
      return { closet: owner, updated: (await copyCloset(ctx, SAMPLE, owner, async () => {}, true)).items, removed: examples.length }
    }

    const going = examples.filter((piece) => !sampled.has(piece._id))
    const gone = new Set<string>(going.map((piece) => piece._id))
    for (const outfit of await all("outfits", owner)) {
      if (cameWith(outfit) && pieceIdsOf(outfit).some((id) => gone.has(id))) await removeOutfit(ctx, outfit)
    }
    for (const piece of going) {
      await forgetPicturesWith(ctx, owner, piece._id)
      await rateAgainWithout(ctx, owner, piece._id)
      await deleteFiles(ctx, filesOfPiece(piece))
      await forgetPieceRatings(ctx, piece._id)
      await ctx.db.delete("items", piece._id)
    }

    // The sample's ids for its pieces, as this closet's for its copies.
    const mine = new Map<string, string>()
    for (const piece of examples) {
      const now = sampled.get(piece._id)
      if (!now) continue
      mine.set(now._id, piece._id)
      const change = asSampled("items", piece, now)
      const kept = new Set<unknown>(Object.values(change))
      await ctx.db.patch("items", piece._id, change as Partial<Doc<"items">>)
      await deleteFiles(ctx, filesOfPiece(piece).filter((file) => !kept.has(file)))
    }
    const outfits = (await all("outfits", owner)).filter(cameWith)
    const outfitsSampled = inSample(outfits, await all("outfits", SAMPLE))
    for (const outfit of outfits) {
      const now = outfitsSampled.get(outfit._id)
      if (!now) continue
      // Made of something else here since, it's theirs.
      const [madeOf, ofNow] = [pieceIdsOf(outfit), pieceIdsOf(now).map((id) => mine.get(id))]
      if (madeOf.length !== ofNow.length || !madeOf.every((id) => ofNow.includes(id))) continue
      await ctx.db.patch("outfits", outfit._id, asSampled("outfits", outfit, now, mine) as Partial<Doc<"outfits">>)
    }
    return { closet: owner, updated: examples.length - going.length, removed: going.length }
  },
})

const vBroughtUpToDate = v.object({ demos: v.number(), piecesUpdated: v.number(), piecesRemoved: v.number() })

/** Brings every closet that has any of the demo up to date with it (updateNext), and says how many, and what came of it. */
export const updateDemos = internalAction({
  args: {},
  returns: vBroughtUpToDate,
  handler: async (ctx): Promise<Infer<typeof vBroughtUpToDate>> => {
    const done = { demos: 0, piecesUpdated: 0, piecesRemoved: 0 }
    for (let after = ""; ; ) {
      const next: { closet: string; updated: number; removed: number } | null = await ctx.runMutation(internal.sample.updateNext, { after })
      if (!next) break
      after = next.closet
      if (next.updated + next.removed > 0) done.demos++
      done.piecesUpdated += next.updated
      done.piecesRemoved += next.removed
    }
    console.log(`Demos brought up to date: ${done.demos} (${done.piecesUpdated} pieces, and ${done.piecesRemoved} taken out)`)
    return done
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
