import {
  query,
  mutation,
  internalMutation,
  internalQuery,
  type MutationCtx,
  type QueryCtx,
} from "./_generated/server"
import { ConvexError, v } from "convex/values"
import { forgetWears, keepWorn, logWear, unlogWear } from "./wears"
import { internal } from "./_generated/api"
import { Doc, Id } from "./_generated/dataModel"
import { bin, moveWears } from "./deleted"
import { binOf, ownerBehind, ownerOf, owns } from "./device"
import { mayUseAi } from "./aiChoice"
import { ALLOWANCE_USED } from "./enhance"
import { isDailyLimit } from "./aiBudget"
import { claimMade, deleteFiles, discard, LARGEST_PICTURE, smallCopyOf } from "./files"
import { forgetPosts } from "./posts"
import { LONGEST_TAG, MOST_TAGS } from "./outfitTags"
import { forOthers } from "./wordFilter"

// A piece as one closet sees it: missing if it's been deleted, or if it's
// another device's. An outfit only ever shows pieces from its own closet.
async function pieceOf(ctx: QueryCtx, owner: string, id: Id<"items"> | undefined) {
  if (!id) return null
  const item = await ctx.db.get(id)
  return owns(item, owner) ? item : null
}

// Pieces as read for one query, each once however many outfits it's in:
// reading them again for every outfit is most of what listing outfits costs.
type PiecesRead = Map<Id<"items">, ReturnType<typeof readPiece>>

async function readPiece(ctx: QueryCtx, owner: string, id: Id<"items">) {
  const item = await pieceOf(ctx, owner, id)
  if (!item) return null
  const small = smallCopyOf(item, "front")
  return {
    item,
    frontImageUrl: item.frontImageId ? await ctx.storage.getUrl(item.frontImageId) : null,
    frontSmallUrl: small ? await ctx.storage.getUrl(small) : null,
  }
}

// Whether a scheduled job (an outfit's picture or its rating) is still to
// run or running. A job that's finished, failed or been cancelled isn't, and
// Convex forgets finished jobs after a week, which reads the same.
async function running(ctx: QueryCtx, job: Id<"_scheduled_functions"> | undefined): Promise<boolean> {
  if (!job) return false
  const state = (await ctx.db.system.get("_scheduled_functions", job))?.state.kind
  return state === "pending" || state === "inProgress"
}

// Whether outfits are pictured on the model (convex/look.ts). Off for now:
// the pictures weren't coming out consistently enough, so an outfit is shown
// as its pieces laid out flat instead (components/FlatLay.tsx), and Settings
// has it as coming soon, under OUTFIT VIEW. Nothing's asked of Cloudflare while
// it's off, and the pictures outfits already have are kept. To turn it back
// on: npx convex env set OUTFIT_MODELS on, and add Cloudflare to PRIVACY
// (app/privacy/page.tsx), since it'd be sent the pieces' photos.
export function modelsOn(): boolean {
  return process.env.OUTFIT_MODELS === "on"
}

// Asks for the outfit's picture (convex/look.ts), in `delayMs`, and notes
// the request so its page and the outfits page can say it's being made.
// Nothing while pictures are off (modelsOn).
async function startLook(ctx: MutationCtx, id: Id<"outfits">, delayMs = 0, reroll = false) {
  if (!modelsOn()) return
  const job = await ctx.scheduler.runAfter(delayMs, internal.look.makeLook, reroll ? { id, reroll } : { id })
  await ctx.db.patch("outfits", id, { lookJob: job, lookError: undefined, lookFailedAt: undefined })
}

// The same for its rating (convex/analyzeOutfit.ts).
async function startAnalysis(ctx: MutationCtx, id: Id<"outfits">) {
  // An outfit saved with AI off is only saved (convex/aiChoice.ts).
  const owner = (await ctx.db.get("outfits", id))?.owner
  if (!owner || !(await mayUseAi(ctx, owner))) return void (await ctx.db.patch("outfits", id, { analysisError: undefined }))
  const job = await ctx.scheduler.runAfter(0, internal.analyzeOutfit.analyzeOutfit, { id })
  await ctx.db.patch("outfits", id, {
    analysisJob: job,
    analysisError: undefined,
    analysisAskedAt: Date.now(),
    namedEarly: undefined,
    needsAnalysis: undefined,
  })
}

// The longest a rating's worth asking after: it's given up on well inside
// the ten minutes Convex gives an action.
const RATING_TAKES_MS = 15 * 60 * 1000

// Whether an outfit's rating is due without anyone asking: it's never had
// one, a piece of it has left the closet since, or it's from before a rating
// gave everything its page shows. Not one that's just gone wrong, which its
// page says and offers to try again; nor an example's, but for a piece taken
// out of it, since every demo has those.
function ratingDue(outfit: Doc<"outfits">, examples: boolean): boolean {
  if (outfit.analysisError) return false
  if (outfit.needsAnalysis) return true
  return !examples && (outfit.analyzedAt === undefined || !outfit.scores || outfit.vibe === undefined || !outfit.seasons)
}

// The kind of picture an outfit gets now. 1: a mannequin on white. 2: the
// outfit builder's model, drawn the way the builder draws it in the dark, in
// greys. 3: in the pieces' own colours, with only the accessories the
// outfit has, but drawn flat, like a cartoon. 4: as 3, but like a photo. 5:
// as 2, in muted versions of the pieces' own colours, but drawn flat. 6: as
// 2, with only the accessories the outfit has, but still flat. 3 to 6 had a
// style example cut off at the neck, and a drawing with gaps where the bag
// was. 7: as 6, on 2's whole style example with its cap taken off, and the
// drawing mended. 8: as 7, told each piece's colours, fabric and cut, and
// which of the drawing's hoodie and jacket the outfit hasn't got. 9: on the
// builder's drawing alone, without 2's example (whose different stance gave
// one picture a third arm), all from one seed, so the model's the same from
// outfit to outfit. 10: as 9, without the bag strap's edge in the drawing
// when there's no bag, another way to a third arm. 11: as 10, by the bigger
// FLUX.2 [klein] 9B instead of the 4B, at 704x1408, but shaded in pencil
// greys, like a cartoon. 12: as 11, as a line drawing in the builder's own
// style, nothing shaded or filled in. An outfit whose picture is of an older
// kind gets a new one (makeMissingLooks).
export const LOOK_VERSION = 12

// What the pages need to know about an outfit's picture: the picture,
// whether a new one's being made, and whether it's of an older kind.
async function lookStatus(ctx: QueryCtx, outfit: Doc<"outfits">) {
  return {
    lookImageUrl: outfit.lookImageId ? await ctx.storage.getUrl(outfit.lookImageId) : null,
    lookMaking: await running(ctx, outfit.lookJob),
    lookOutdated: outfit.lookImageId !== undefined && (outfit.lookVersion ?? 1) < LOOK_VERSION,
  }
}

export const getAllOutfits = query({
  args: { device: v.string() },
  handler: async (ctx, args) => {
    const owner = ownerOf(args.device)
    const outfits = await ctx.db
      .query("outfits")
      .withIndex("by_owner", (q) => q.eq("owner", owner))
      .order("desc")
      .collect()

    const read: PiecesRead = new Map()
    return await Promise.all(
      outfits.map(async (outfit) => {
        // Its pieces still in the closet, each with its photo and what it's
        // worn as: what its card lays out (components/FlatLay.tsx).
        const { pieces, examples } = await readPieces(ctx, owner, outfit, read)
        const photoOf = (slot: string) => pieces.find((piece) => piece.slot === slot)?.frontImageUrl ?? null
        // Only asked of those with no name or asked about lately, which are few.
        const analyzing =
          (!outfit.name || (outfit.analysisAskedAt ?? 0) > Date.now() - RATING_TAKES_MS) && (await running(ctx, outfit.analysisJob))
        return {
          ...outfit,
          pieces,
          analyzing,
          // An outfit whose analysis is still going is being named, whether
          // it's new or its pieces have changed, until it's said what its name
          // is, which comes before the rest: its card shows that rather than a
          // name it may not keep.
          naming: analyzing && !outfit.namedEarly,
          shirtImageUrl: photoOf("SHIRT"),
          pantsImageUrl: photoOf("PANTS"),
          shoesImageUrl: photoOf("FOOTWEAR"),
          hoodieImageUrl: photoOf("OUTERWEAR 1"),
          jacketImageUrl: photoOf("OUTERWEAR 2"),
          accessoryImageUrls: pieces
            .filter((piece) => piece.slot === "ACCESSORY")
            .flatMap((piece) => (piece.frontImageUrl ? [piece.frontImageUrl] : [])),
          // What the outfits page counts: its pieces still in the closet.
          pieceCount: pieces.length,
          // Made with any of the demo's pieces, which goes for good when it's
          // deleted (deleteOutfit).
          example: examples,
          ...(await pictureStatus(ctx, outfit, pieces, examples)),
          // The outfit's model picture (paused for now: modelsOn), and
          // whether one is on its way.
          ...(await lookStatus(ctx, outfit)),
        }
      })
    )
  },
})

// What each kind of piece is worn as in an outfit, in the order an outfit
// lists them. OUTERWEAR 1 is the layer under OUTERWEAR 2.
const SLOTS = [
  ["shirtId", "SHIRT"],
  ["longSleeveId", "LONG SLEEVE"],
  ["pantsId", "PANTS"],
  ["shoesId", "FOOTWEAR"],
  ["hoodieId", "OUTERWEAR 1"],
  ["jacketId", "OUTERWEAR 2"],
] as const

// An outfit's pieces, in that order, each with what it's worn as.
export async function piecesOf(ctx: QueryCtx, owner: string, outfit: Doc<"outfits">) {
  return (await readPieces(ctx, owner, outfit)).pieces
}

/** An outfit's name and tags as whoever's looking is shown them: its own closet, or anyone else. */
export const outfitShown = ({ name, tags = [] }: Doc<"outfits">, yours: boolean) =>
  yours ? { name, tags } : { name: forOthers(name), tags: tags.filter(forOthers) }

/** And its pieces. */
export function piecesShown(pieces: Awaited<ReturnType<typeof piecesOf>>, yours: boolean) {
  return pieces.map(({ frontImageId, ...piece }) => {
    void frontImageId
    return yours ? piece : { ...piece, name: forOthers(piece.name), brand: forOthers(piece.brand) }
  })
}

// The same, and whether any is one of the demo's (convex/examples.ts).
async function readPieces(ctx: QueryCtx, owner: string, outfit: Doc<"outfits">, read: PiecesRead = new Map()) {
  const slotted: { id: Id<"items">; slot: string }[] = []
  for (const [field, slot] of SLOTS) {
    const id = outfit[field]
    if (id) slotted.push({ id, slot })
  }
  for (const id of outfit.accessoryIds) slotted.push({ id, slot: "ACCESSORY" })

  const found = await Promise.all(
    slotted.map(({ id }) => {
      if (!read.has(id)) read.set(id, readPiece(ctx, owner, id))
      return read.get(id)!
    })
  )

  const pieces = []
  let examples = false
  for (const [i, piece] of found.entries()) {
    if (!piece) continue
    const { item, frontImageUrl, frontSmallUrl } = piece
    if (item.example) examples = true
    pieces.push({
      _id: item._id,
      category: item.category,
      subcategory: item.subcategory,
      code: item.code,
      name: item.name,
      brand: item.brand,
      slot: slotted[i].slot,
      frontImageId: item.frontImageId,
      frontImageUrl,
      // Its small copy, for wherever it's shown small; null until it's made.
      frontSmallUrl,
      // A shoe facing left, turned to face right wherever it's shown.
      needsFlip: item.needsFlip,
    })
  }
  return { pieces, examples }
}

// How outfits are laid out (app/outfits/flatLay.ts) and pictured
// (app/smallPhotos.worker.ts). One more whenever either changes, so that
// every outfit's picture is made again.
export const PICTURE_VERSION = 1

/**
 * What an outfit's picture is of: its pieces' photos, what each is worn as,
 * and everything else that places them, as one short word. null when there's
 * nothing to picture.
 */
export function pictureKeyOf(
  pieces: { slot: string; category: string; subcategory?: string; needsFlip?: boolean; frontImageId?: Id<"_storage"> }[]
): string | null {
  const shown = pieces.filter((piece) => piece.frontImageId)
  if (shown.length === 0) return null
  const text = shown
    .map((piece) => [piece.slot, piece.category, piece.subcategory ?? "", piece.needsFlip === true, piece.frontImageId].join("|"))
    .join("\n")
  // cyrb53, a small hash with room enough that two never meet here.
  let [a, b] = [0xdeadbeef, 0x41c6ce57]
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i)
    a = Math.imul(a ^ code, 2654435761)
    b = Math.imul(b ^ code, 1597334677)
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909)
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909)
  return `${PICTURE_VERSION}-${(4294967296 * (2097151 & b) + (a >>> 0)).toString(36)}`
}

/** The outfit's pieces in one picture, if it has one that's up to date. */
export async function pictureUrlOf(ctx: QueryCtx, outfit: Doc<"outfits">, pieces: Parameters<typeof pictureKeyOf>[0]): Promise<string | null> {
  const current = outfit.pictureId !== undefined && outfit.pictureOf === pictureKeyOf(pieces)
  return current ? await ctx.storage.getUrl(outfit.pictureId!) : null
}

// For the closet itself: the picture, or what the browser's to make one of
// (app/smallPhotos.ts). Not of the demo's pieces: every visitor would make
// and keep their own.
async function pictureStatus(ctx: QueryCtx, outfit: Doc<"outfits">, pieces: Parameters<typeof pictureKeyOf>[0], examples: boolean) {
  const pictureUrl = await pictureUrlOf(ctx, outfit, pieces)
  return { pictureUrl, pictureToMake: pictureUrl || examples ? null : pictureKeyOf(pieces) }
}

// How many pictures one call saves, as MOST_COPIES in convex/items.ts.
export const MOST_PICTURES = 20

/**
 * Outfits' pictures, just made and uploaded by the browser, each of what
 * `of` says. One that's out of date already, or that another device got to
 * first, is thrown away.
 */
export const savePictures = mutation({
  args: {
    device: v.string(),
    pictures: v.array(v.object({ id: v.id("outfits"), of: v.string(), picture: v.id("_storage") })),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const owner = ownerOf(args.device)
    if (args.pictures.length > MOST_PICTURES) throw new ConvexError("That's too many at once")
    for (const { id, of, picture } of args.pictures) {
      const outfit = await ctx.db.get("outfits", id)
      const wanted = owns(outfit, owner)
        ? await readPieces(ctx, owner, outfit).then(({ pieces, examples }) => pictureStatus(ctx, outfit, pieces, examples))
        : null
      if (!owns(outfit, owner) || wanted?.pictureToMake !== of) {
        await discard(ctx, picture)
        continue
      }
      if (!(await claimMade(ctx, owner, picture, LARGEST_PICTURE))) continue
      await deleteFiles(ctx, [outfit.pictureId])
      await ctx.db.patch("outfits", id, { pictureId: picture, pictureOf: of })
    }
    return null
  },
})

/**
 * For a piece that's going: the outfits it's in are rated again without it,
 * each as its page is next opened rather than all of them now.
 */
export async function rateAgainWithout(ctx: MutationCtx, owner: string, item: Id<"items">): Promise<void> {
  const outfits = await ctx.db
    .query("outfits")
    .withIndex("by_owner", (q) => q.eq("owner", owner))
    .collect()
  for (const outfit of outfits) {
    if (!outfit.needsAnalysis && pieceIdsOf(outfit).includes(item)) await ctx.db.patch("outfits", outfit._id, { needsAnalysis: true })
  }
}

/**
 * For a piece that's going, or a photo of one: the pictures of the outfits
 * it's in go too, since they show it. The browser makes them again without.
 */
export async function forgetPicturesWith(ctx: MutationCtx, owner: string, item: Id<"items">): Promise<void> {
  const outfits = await ctx.db
    .query("outfits")
    .withIndex("by_owner", (q) => q.eq("owner", owner))
    .collect()
  for (const outfit of outfits) {
    if (!outfit.pictureId || !pieceIdsOf(outfit).includes(item)) continue
    await deleteFiles(ctx, [outfit.pictureId])
    await ctx.db.patch("outfits", outfit._id, { pictureId: undefined, pictureOf: undefined })
  }
}

/**
 * Whether this closet has an outfit of its own pieces: not one made with any
 * of the demo's, which goes when they do (convex/examples.ts).
 */
export const hasOwn = query({
  args: { device: v.string() },
  returns: v.boolean(),
  handler: async (ctx, args) => {
    const owner = ownerOf(args.device)
    for await (const outfit of ctx.db.query("outfits").withIndex("by_owner", (q) => q.eq("owner", owner))) {
      const pieces = await Promise.all(pieceIdsOf(outfit).map((id) => ctx.db.get("items", id)))
      if (!pieces.some((piece) => piece?.example)) return true
    }
    return false
  },
})

export const getOutfit = query({
  args: { device: v.string(), id: v.id("outfits") },
  handler: async (ctx, args) => {
    const owner = ownerOf(args.device)
    const outfit = await ctx.db.get(args.id)
    if (!owns(outfit, owner)) return null

    const { pieces, examples } = await readPieces(ctx, owner, outfit)
    const analyzing = await running(ctx, outfit.analysisJob)
    return {
      ...outfit,
      pieces,
      example: examples,
      ...(await pictureStatus(ctx, outfit, pieces, examples)),
      ...(await lookStatus(ctx, outfit)),
      analyzing,
      // For its page to ask for, as it opens (requestAnalysis).
      due: !analyzing && ratingDue(outfit, examples) && (await mayUseAi(ctx, owner)),
    }
  },
})

// An outfit's pieces for the AI that rates it and the one that makes its
// picture, which run on their own (scheduled) and so have no device to ask
// as. null once the outfit's been deleted. With what analysis found of each
// piece's colours (most prominent first), fabric and cut, which the picture
// is told alongside the photo.
export const forAI = internalQuery({
  args: { id: v.id("outfits") },
  handler: async (ctx, args) => {
    const outfit = await ctx.db.get(args.id)
    if (!outfit?.owner || ownerBehind(outfit.owner) !== null) return null
    const pieces = await piecesOf(ctx, outfit.owner, outfit)
    return {
      // Whose AI it's spent from (convex/aiBudget.ts).
      owner: outfit.owner,
      // What's being rated, to say so with what's found (saveOutfitAnalysis).
      of: madeOf(outfit),
      pieces: await Promise.all(
        pieces.map(async (piece) => {
          const item = await ctx.db.get(piece._id)
          const colors = item?.colors?.length ? item.colors : item?.primaryColor ? [item.primaryColor] : []
          return {
            ...piece,
            colors: colors.map((color) => color.name),
            material: item?.material,
            silhouette: item?.silhouette,
            description: item?.description,
            beltLoops: item?.beltLoops,
            // A fragrance's scent, which is what the rating judges it by.
            fragranceNotes: item?.fragranceNotes,
            longevity: item?.longevity,
            projection: item?.projection,
            whenToApply: item?.whenToApply,
          }
        })
      ),
    }
  },
})

// The category every piece of an outfit has to be from, by where it's worn.
const SLOT_CATEGORIES = {
  shirtId: "SHIRTS",
  longSleeveId: "SHIRTS",
  pantsId: "PANTS",
  shoesId: "SHOES",
  hoodieId: "OUTERWEAR",
  jacketId: "OUTERWEAR",
} as const

// More than anyone wears. Each piece's photo goes to AI with the outfit's
// rating, so without a limit one outfit could send a whole closet.
export const MOST_ACCESSORIES = 20

// The pieces an outfit is made of, as the builder sends them.
const pieceArgs = {
  shirtId: v.optional(v.id("items")),
  longSleeveId: v.optional(v.id("items")),
  pantsId: v.optional(v.id("items")),
  shoesId: v.optional(v.id("items")),
  hoodieId: v.optional(v.id("items")),
  jacketId: v.optional(v.id("items")),
  accessoryIds: v.array(v.id("items")),
}
type Pieces = {
  shirtId?: Id<"items">
  longSleeveId?: Id<"items">
  pantsId?: Id<"items">
  shoesId?: Id<"items">
  hoodieId?: Id<"items">
  jacketId?: Id<"items">
  accessoryIds: Id<"items">[]
}

// Throws unless the pieces can be an outfit: at least one, each of this
// closet, of the part it's in, and none twice. Without a shirt, pants or
// footwear, the builder asks if that's what's meant (app/outfits/new).
async function checkPieces(ctx: QueryCtx, owner: string, args: Pieces): Promise<void> {
  if (args.longSleeveId && !args.shirtId) throw new ConvexError("Pick a shirt to go over the long sleeve")
  if (args.accessoryIds.length > MOST_ACCESSORIES) {
    throw new ConvexError(`An outfit can have up to ${MOST_ACCESSORIES} accessories`)
  }
  const wanted: { id: Id<"items">; category: string }[] = []
  for (const [field, category] of Object.entries(SLOT_CATEGORIES)) {
    const id = args[field as keyof typeof SLOT_CATEGORIES]
    if (id) wanted.push({ id, category })
  }
  for (const id of args.accessoryIds) wanted.push({ id, category: "ACCESSORIES" })
  if (wanted.length === 0) throw new ConvexError("Pick a piece first")

  const seen = new Set<string>()
  for (const { id, category } of wanted) {
    const piece = await pieceOf(ctx, owner, id)
    if (!piece) throw new ConvexError("That piece isn't in this closet")
    if (piece.category !== category) throw new ConvexError("That piece doesn't go in that part of an outfit")
    if (seen.has(id)) throw new ConvexError("An outfit can't hold the same piece twice")
    seen.add(id)
  }
}

// `wornOn`: made for a day of the calendar, and on it as soon as it's made.
// Both or neither: a day that can't take it says so, and nothing's saved.
export const createOutfit = mutation({
  args: { device: v.string(), ...pieceArgs, wornOn: v.optional(v.object({ day: v.string(), tzOffset: v.number() })) },
  returns: v.id("outfits"),
  handler: async (ctx, args) => {
    const owner = ownerOf(args.device)
    await checkPieces(ctx, owner, args)
    const id = await ctx.db.insert("outfits", {
      owner,
      shirtId: args.shirtId,
      longSleeveId: args.longSleeveId,
      pantsId: args.pantsId,
      shoesId: args.shoesId,
      hoodieId: args.hoodieId,
      jacketId: args.jacketId,
      accessoryIds: args.accessoryIds,
      createdAt: Date.now(),
    })
    if (args.wornOn) await logWear(ctx, owner, (await ctx.db.get(id))!, args.wornOn.day, args.wornOn.tzOffset)
    // Rated and pictured straight away, in the background: saving doesn't
    // wait for either, and both carry on if the page is closed.
    await startAnalysis(ctx, id)
    await startLook(ctx, id)
    return id
  },
})

// The pencil on an outfit's page: its pieces changed in the builder. It's
// the same outfit (its tags, favourite and wear stay), rated and pictured
// again for what it's made of now. Saved with nothing changed, it isn't.
export const updateOutfit = mutation({
  args: { device: v.string(), id: v.id("outfits"), ...pieceArgs },
  returns: v.null(),
  handler: async (ctx, args) => {
    const owner = ownerOf(args.device)
    const outfit = await ctx.db.get(args.id)
    if (!owns(outfit, owner)) throw new ConvexError("Outfit not found")
    await checkPieces(ctx, owner, args)
    if (madeOf(outfit) === madeOf(args) && outfit.analyzedAt !== undefined && !outfit.needsAnalysis) return null
    if (madeOf(outfit) !== madeOf(args)) await keepWorn(ctx, outfit)
    await ctx.db.patch("outfits", args.id, {
      shirtId: args.shirtId,
      longSleeveId: args.longSleeveId,
      pantsId: args.pantsId,
      shoesId: args.shoesId,
      hoodieId: args.hoodieId,
      jacketId: args.jacketId,
      accessoryIds: args.accessoryIds,
    })
    for (const job of [outfit.lookJob, outfit.analysisJob]) {
      if (job && (await ctx.db.system.get("_scheduled_functions", job))?.state.kind === "pending") {
        await ctx.scheduler.cancel(job)
      }
    }
    await startAnalysis(ctx, args.id)
    await startLook(ctx, args.id)
    return null
  },
})

// The tags on an outfit's page, as changed there: + adds one, tapping one
// takes it off. Up to eight, each up to 20 characters, no repeats.
export const setTags = mutation({
  args: { device: v.string(), id: v.id("outfits"), tags: v.array(v.string()) },
  returns: v.null(),
  handler: async (ctx, args) => {
    const outfit = await ctx.db.get(args.id)
    if (!owns(outfit, ownerOf(args.device))) throw new ConvexError("Outfit not found")
    const tags: string[] = []
    for (const raw of args.tags) {
      const tag = raw.replace(/\s+/g, " ").trim().toLowerCase().slice(0, LONGEST_TAG)
      if (tag && !tags.includes(tag)) tags.push(tag)
    }
    await ctx.db.patch("outfits", args.id, { tags: tags.slice(0, MOST_TAGS), tagsEdited: true })
    return null
  },
})

// The heart on an outfit: FAVORITES on the outfits page.
export const toggleFavorite = mutation({
  args: { device: v.string(), id: v.id("outfits") },
  returns: v.null(),
  handler: async (ctx, args) => {
    const outfit = await ctx.db.get(args.id)
    if (!owns(outfit, ownerOf(args.device))) throw new ConvexError("Outfit not found")
    await ctx.db.patch("outfits", args.id, { favorite: !outfit.favorite })
    return null
  },
})

// WORE IT TODAY on an outfit's page, and pressing it again to take it back:
// today on the calendar (convex/wears.ts). Wearing an outfit is a wear for
// each of its pieces too (their Times worn). `today` is when the day began
// where you are, so that a day's wear counts once however often it's
// pressed.
export const setWornToday = mutation({
  args: { device: v.string(), id: v.id("outfits"), today: v.number(), worn: v.boolean() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const owner = ownerOf(args.device)
    const outfit = await ctx.db.get(args.id)
    if (!owns(outfit, owner)) throw new ConvexError("Outfit not found")
    // A day starts at most a day and a bit ago, wherever you are.
    const now = Date.now()
    if (args.today > now + 5 * 60 * 1000 || args.today < now - 26 * 60 * 60 * 1000) {
      throw new ConvexError("That isn't today")
    }
    // Today, as a day on the calendar (convex/wears.ts): `today` is midnight
    // where the phone is, so the UTC day half a day on is that day, and how
    // far it is from that day's UTC midnight is the phone's time zone.
    const day = new Date(args.today + 12 * 60 * 60 * 1000).toISOString().slice(0, 10)
    const tzOffset = Math.round((args.today - Date.parse(`${day}T00:00:00Z`)) / 60_000)
    if (args.worn) await logWear(ctx, owner, outfit, day, tzOffset)
    else await unlogWear(ctx, owner, outfit, day, tzOffset)
    return null
  },
})

// Rates an outfit (again): from its page, by itself when it's due
// (ratingDue), or on TRY AGAIN when the last didn't work out. Nothing new is
// asked while a rating is still under way.
export const requestAnalysis = mutation({
  args: { device: v.string(), id: v.id("outfits") },
  returns: v.null(),
  handler: async (ctx, args) => {
    const outfit = await ctx.db.get(args.id)
    if (!owns(outfit, ownerOf(args.device))) throw new ConvexError("Outfit not found")
    if (!(await running(ctx, outfit.analysisJob))) await startAnalysis(ctx, args.id)
    return null
  },
})

// Makes an outfit's picture again, or for the first time if making it on
// save didn't work out. Nothing new is asked while one is still being made.
export const requestLook = mutation({
  args: { device: v.string(), id: v.id("outfits") },
  returns: v.null(),
  handler: async (ctx, args) => {
    const outfit = await ctx.db.get(args.id)
    if (!owns(outfit, ownerOf(args.device))) throw new ConvexError("Outfit not found")
    // Asked again for a picture that's already the latest kind: a different
    // one, not the same one from the same seed (convex/look.ts).
    const reroll = outfit.lookImageId !== undefined && (outfit.lookVersion ?? 1) >= LOOK_VERSION
    if (!(await running(ctx, outfit.lookJob))) await startLook(ctx, args.id, 0, reroll)
    return null
  },
})

// How many pictures for older outfits one visit to the outfits page asks
// for, and how far apart: about the free day's worth of the Cloudflare
// allowance at most (about 1,500 of its 10,000 neurons each: see
// convex/look.ts), and gently enough not to bunch up.
const MISSING_LOOKS_AT_ONCE = 6
const MISSING_LOOKS_APART_MS = 6000
const DAY_MS = 24 * 60 * 60 * 1000

// What an outfit's picture says when the Cloudflare keys aren't on the
// deployment (convex/look.ts). It isn't the outfit's fault, so once the keys
// are there, opening the outfits page asks again (makeMissingLooks).
export const LOOK_NOT_SET_UP =
  "Outfit pictures aren't set up yet. Run: npx convex env set CLOUDFLARE_ACCOUNT_ID <id> and npx convex env set CLOUDFLARE_API_TOKEN <token>"

export function cloudflareKeys(): { accountId: string; token: string } | null {
  const accountId = process.env.CLOUDFLARE_ACCOUNT_ID
  const token = process.env.CLOUDFLARE_API_TOKEN
  return accountId && token ? { accountId, token } : null
}

// Pictures for the outfits that should have a new one by now: those saved
// before there were any, which have never had one asked for; those whose
// last try failed only because Cloudflare wasn't set up; those whose picture
// is of an older kind (LOOK_VERSION), which stays up until its new one's
// made; and those still needing one whose last try was turned away because
// the day's free allowance was spent, once that's been renewed (at midnight
// UTC). Each is asked for once. One that fails for any other reason isn't
// tried again by itself; its page offers TRY AGAIN. Nothing's asked while
// Cloudflare still isn't set up, or for an outfit whose new picture is
// already being made. The outfits page calls this.
export const makeMissingLooks = mutation({
  args: { device: v.string() },
  returns: v.number(),
  handler: async (ctx, args) => {
    const owner = ownerOf(args.device)
    if (!modelsOn() || !cloudflareKeys()) return 0
    const outfits = await ctx.db
      .query("outfits")
      .withIndex("by_owner", (q) => q.eq("owner", owner))
      .order("desc")
      .collect()
    // The free allowance is renewed at midnight UTC.
    const today = Math.floor(Date.now() / DAY_MS) * DAY_MS
    const missing = []
    for (const outfit of outfits) {
      if (missing.length === MISSING_LOOKS_AT_ONCE) break
      if (await running(ctx, outfit.lookJob)) continue
      const neverAsked = !outfit.lookImageId && !outfit.lookJob
      const notSetUp = !outfit.lookImageId && outfit.lookError === LOOK_NOT_SET_UP
      const outdated = outfit.lookImageId && (outfit.lookVersion ?? 1) < LOOK_VERSION && !outfit.lookError
      const needsOne = !outfit.lookImageId || (outfit.lookVersion ?? 1) < LOOK_VERSION
      // Cloudflare's free allowance, or the day's AI for this device or the
      // demo (convex/aiBudget.ts): all renewed at midnight UTC.
      const usedUp = outfit.lookError === ALLOWANCE_USED || isDailyLimit(outfit.lookError)
      const allowanceBack = needsOne && usedUp && (outfit.lookFailedAt ?? 0) < today
      if (neverAsked || notSetUp || outdated || allowanceBack) missing.push(outfit)
    }
    for (const [i, outfit] of missing.entries()) {
      await startLook(ctx, outfit._id, i * MISSING_LOOKS_APART_MS)
    }
    return missing.length
  },
})

// Deletes an outfit and its picture, and calls off anything still to be done
// for it. Unlike items.deleteItem, it leaves every piece in it alone: an
// outfit only holds references to items that stay in the closet.
export const deleteOutfit = mutation({
  args: { device: v.string(), id: v.id("outfits") },
  handler: async (ctx, args) => {
    const owner = ownerOf(args.device)
    const outfit = await ctx.db.get(args.id)
    if (!owns(outfit, owner)) return
    // One made with any of the demo's pieces goes. One of yours is in RECENTLY
    // DELETED until it does (convex/deleted.ts).
    const pieces = await Promise.all(pieceIdsOf(outfit).map((id) => ctx.db.get("items", id)))
    if (pieces.some((piece) => piece?.example)) return await removeOutfit(ctx, outfit)
    await stopJobs(ctx, outfit)
    await forgetVisitorRatings(ctx, outfit._id)
    await forgetPosts(ctx, { outfitId: outfit._id })
    await moveWears(ctx, outfit._id, binOf(owner))
    await bin(ctx, "outfits", outfit)
  },
})

// SHARE (app/outfits/[id]/page.web.tsx): a link anyone can open to see an
// outfit, read-only (sharedOutfit, app/look/[token]/page.web.tsx): its picture,
// its name and its pieces, and stars to give it (rateShared). Not its
// analysis, and nothing else of the closet. The token is made
// in the browser from its own random source, as a device's key is
// (contexts/device.ts): 20 characters, a-z and 2-7. An outfit that's shared
// already keeps its link.
export const SHARE_TOKEN = /^[a-z2-7]{20}$/

export const shareOutfit = mutation({
  args: { device: v.string(), id: v.id("outfits"), token: v.string() },
  returns: v.string(),
  handler: async (ctx, args) => {
    const outfit = await ctx.db.get(args.id)
    if (!owns(outfit, ownerOf(args.device))) throw new ConvexError("That outfit isn't in this closet")
    if (outfit.shareToken) return outfit.shareToken
    if (!SHARE_TOKEN.test(args.token)) throw new ConvexError("That isn't a share link")
    const taken = await ctx.db
      .query("outfits")
      .withIndex("by_shareToken", (q) => q.eq("shareToken", args.token))
      .first()
    if (taken) throw new ConvexError("That link is taken. Try again")
    await ctx.db.patch("outfits", outfit._id, { shareToken: args.token })
    return args.token
  },
})

/** STOP SHARING: the outfit's link stops working, for good. */
export const stopSharing = mutation({
  args: { device: v.string(), id: v.id("outfits") },
  returns: v.null(),
  handler: async (ctx, args) => {
    const outfit = await ctx.db.get(args.id)
    if (!owns(outfit, ownerOf(args.device))) return null
    await ctx.db.patch("outfits", outfit._id, { shareToken: undefined })
    return null
  },
})

async function outfitShared(ctx: QueryCtx, token: string) {
  if (!SHARE_TOKEN.test(token)) return null
  const outfit = await ctx.db
    .query("outfits")
    .withIndex("by_shareToken", (q) => q.eq("shareToken", token))
    .first()
  return outfit?.owner ? outfit : null
}

// The browser looking, if it sent a key that is one. A visitor's key is
// only ever used to tell its own stars apart, and never sent back.
export function viewerOf(device: string | undefined): string | null {
  if (device === undefined) return null
  try {
    return ownerOf(device)
  } catch {
    return null
  }
}

/**
 * A shared outfit, for anyone with its link: its picture, name and pieces,
 * and nothing that says whose it is or how it was rated. With the viewing
 * browser's key: whether it's that browser's own outfit, and the stars it
 * gave. null for a link that isn't shared (any more).
 */
export const sharedOutfit = query({
  args: { token: v.string(), device: v.optional(v.string()) },
  handler: async (ctx, args) => {
    const outfit = await outfitShared(ctx, args.token)
    if (!outfit) return null
    const viewer = viewerOf(args.device)
    const yours = viewer === outfit.owner
    const given =
      viewer && !yours
        ? await ctx.db
            .query("visitorRatings")
            .withIndex("by_outfit_rater", (q) => q.eq("outfitId", outfit._id).eq("rater", viewer))
            .unique()
        : null
    const pieces = await piecesOf(ctx, outfit.owner!, outfit)
    return {
      ...outfitShown(outfit, yours),
      description: outfit.description,
      pictureUrl: await pictureUrlOf(ctx, outfit, pieces),
      pieces: piecesShown(pieces, yours),
      yours,
      yourStars: given?.stars ?? null,
    }
  },
})

// How many browsers can rate one outfit: plenty for a link passed around,
// and a ceiling on what anyone making up keys could fill.
export const MOST_VISITOR_RATINGS = 500

/** Stars (1-5) from someone with an outfit's link. Giving it again changes them. */
export const rateShared = mutation({
  args: { device: v.string(), token: v.string(), stars: v.number() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const rater = ownerOf(args.device)
    if (!Number.isInteger(args.stars) || args.stars < 1 || args.stars > 5) {
      throw new ConvexError("Give it 1 to 5 stars")
    }
    const outfit = await outfitShared(ctx, args.token)
    if (!outfit) throw new ConvexError("This outfit isn't shared any more")
    if (outfit.owner === rater) throw new ConvexError("This one's yours: the people you share it with rate it")
    const given = await ctx.db
      .query("visitorRatings")
      .withIndex("by_outfit_rater", (q) => q.eq("outfitId", outfit._id).eq("rater", rater))
      .unique()
    if (given) {
      await ctx.db.patch("visitorRatings", given._id, { stars: args.stars, ratedAt: Date.now() })
      return null
    }
    const all = await ctx.db
      .query("visitorRatings")
      .withIndex("by_outfit_rater", (q) => q.eq("outfitId", outfit._id))
      .take(MOST_VISITOR_RATINGS)
    if (all.length >= MOST_VISITOR_RATINGS) throw new ConvexError("This outfit has all the ratings it can take")
    await ctx.db.insert("visitorRatings", { outfitId: outfit._id, rater, stars: args.stars, ratedAt: Date.now() })
    return null
  },
})

/**
 * The stars people with an outfit's link gave it, added up, for its own
 * closet only: how many, their average, and how many gave each (1 to 5).
 * null for anyone else's outfit.
 */
export const visitorRatings = query({
  args: { device: v.string(), id: v.id("outfits") },
  returns: v.union(
    v.null(),
    v.object({ count: v.number(), average: v.union(v.number(), v.null()), byStars: v.array(v.number()) })
  ),
  handler: async (ctx, args) => {
    const outfit = await ctx.db.get(args.id)
    if (!owns(outfit, ownerOf(args.device))) return null
    const all = await ctx.db
      .query("visitorRatings")
      .withIndex("by_outfit_rater", (q) => q.eq("outfitId", outfit._id))
      .collect()
    const byStars = [0, 0, 0, 0, 0]
    for (const rating of all) byStars[rating.stars - 1]++
    const total = all.reduce((sum, rating) => sum + rating.stars, 0)
    return { count: all.length, average: all.length ? total / all.length : null, byStars }
  },
})

/** Deletes the stars visitors gave an outfit, as it goes. */
export async function forgetVisitorRatings(ctx: MutationCtx, outfitId: Id<"outfits">) {
  const all = await ctx.db
    .query("visitorRatings")
    .withIndex("by_outfit_rater", (q) => q.eq("outfitId", outfitId))
    .collect()
  for (const rating of all) await ctx.db.delete("visitorRatings", rating._id)
}

/** Calls off the picture and the rating still to come. */
async function stopJobs(ctx: MutationCtx, outfit: Doc<"outfits">): Promise<void> {
  for (const job of [outfit.lookJob, outfit.analysisJob]) {
    if (job && (await ctx.db.system.get("_scheduled_functions", job))?.state.kind === "pending") {
      await ctx.scheduler.cancel(job)
    }
  }
}

/**
 * Deletes an outfit for good, its pictures, the picture or rating still to
 * come, and the stars visitors gave it.
 */
export async function removeOutfit(ctx: MutationCtx, outfit: Doc<"outfits">) {
  await stopJobs(ctx, outfit)
  await deleteFiles(ctx, [outfit.lookImageId, outfit.pictureId])
  await ctx.db.delete(outfit._id)
  await forgetVisitorRatings(ctx, outfit._id)
  // Off the closet's profile, if it was on it (convex/posts.ts).
  await forgetPosts(ctx, { outfitId: outfit._id })
  // Its days on the calendar, and their selfies (convex/wears.ts).
  await forgetWears(ctx, outfit._id)
  // Out of any collection of yours it was in (convex/collections.ts), which
  // one in RECENTLY DELETED still is.
  const owner = ownerBehind(outfit.owner) ?? outfit.owner
  const collections = await ctx.db
    .query("collections")
    .withIndex("by_owner", (q) => q.eq("owner", owner))
    .collect()
  for (const collection of collections) {
    if (collection.outfitIds.includes(outfit._id)) {
      await ctx.db.patch("collections", collection._id, { outfitIds: collection.outfitIds.filter((id) => id !== outfit._id) })
    }
  }
}

type Made = Pick<Doc<"outfits">, "shirtId" | "longSleeveId" | "pantsId" | "shoesId" | "hoodieId" | "jacketId" | "accessoryIds">

/** What an outfit's made of, to tell whether that's changed: in whatever order its accessories were picked. */
const madeOf = ({ shirtId, longSleeveId, pantsId, shoesId, hoodieId, jacketId, accessoryIds }: Made): string =>
  [shirtId, pantsId, shoesId, hoodieId, jacketId, ...[...accessoryIds].sort(), ...(longSleeveId ? ["under", longSleeveId] : [])].join()

/** The ids of every piece an outfit is made of. */
export function pieceIdsOf(outfit: Made): Id<"items">[] {
  return [outfit.shirtId, outfit.longSleeveId, outfit.pantsId, outfit.shoesId, outfit.hoodieId, outfit.jacketId, ...outfit.accessoryIds].filter(
    (id): id is Id<"items"> => id !== undefined
  )
}

// A new picture for an outfit, from convex/look.ts. It replaces the last one,
// which is deleted. If the outfit's been deleted while it was being made,
// the picture goes too.
export const saveLook = internalMutation({
  args: { id: v.id("outfits"), storageId: v.id("_storage") },
  returns: v.null(),
  handler: async (ctx, args) => {
    const outfit = await ctx.db.get(args.id)
    if (!outfit) {
      await ctx.storage.delete(args.storageId)
      return null
    }
    if (outfit.lookImageId && outfit.lookImageId !== args.storageId) await deleteFiles(ctx, [outfit.lookImageId])
    await ctx.db.patch("outfits", args.id, {
      lookImageId: args.storageId,
      lookVersion: LOOK_VERSION,
      lookError: undefined,
      lookFailedAt: undefined,
    })
    return null
  },
})

// Why an outfit's picture couldn't be made, and when. Any picture it had
// stays.
export const lookFailed = internalMutation({
  args: { id: v.id("outfits"), error: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    if (await ctx.db.get(args.id)) {
      await ctx.db.patch("outfits", args.id, { lookError: args.error, lookFailedAt: Date.now() })
    }
    return null
  },
})

// Why an outfit couldn't be rated. Any rating it had stays.
export const analysisFailed = internalMutation({
  args: { id: v.id("outfits"), error: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    if (await ctx.db.get(args.id)) await ctx.db.patch("outfits", args.id, { analysisError: args.error })
    return null
  },
})

// Its name, ahead of the rest (nameIt in convex/analyzeOutfit.ts). `of` is
// what was named (madeOf).
export const saveEarlyName = internalMutation({
  args: { id: v.id("outfits"), of: v.string(), name: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const outfit = await ctx.db.get(args.id)
    if (outfit && madeOf(outfit) === args.of) await ctx.db.patch("outfits", args.id, { name: args.name, namedEarly: true })
    return null
  },
})

export const saveOutfitAnalysis = internalMutation({
  args: {
    id: v.id("outfits"),
    // What was rated (madeOf).
    of: v.optional(v.string()),
    name: v.string(),
    description: v.string(),
    kind: v.string(),
    // The criteria's weighted average, to one decimal place.
    rating: v.number(),
    scores: v.object({ cohesion: v.number(), silhouette: v.number(), style: v.number() }),
    scoreNotes: v.object({ cohesion: v.string(), silhouette: v.string(), style: v.string() }),
    criteria: v.object({ silhouette: v.number(), color: v.number(), aesthetic: v.number(), balance: v.number(), texture: v.number(), footwear: v.number(), finishing: v.number() }),
    criteriaNotes: v.object({ silhouette: v.string(), color: v.string(), aesthetic: v.string(), balance: v.string(), texture: v.string(), footwear: v.string(), finishing: v.string() }),
    strengths: v.array(v.string()),
    weaknesses: v.array(v.string()),
    suggestions: v.array(v.string()),
    whenToWear: v.string(),
    seasons: v.array(v.string()),
    occasions: v.array(v.string()),
    styles: v.array(v.string()),
    tags: v.array(v.string()),
    // The impression it gives of whoever wears it: a sentence or two, and a
    // few words for it (OVERVIEW on its page).
    vibe: v.string(),
    vibes: v.array(v.string()),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const { id, of, tags, ...analysis } = args
    const outfit = await ctx.db.get(id)
    // Deleted while it was being rated; or its pieces changed, and what it's
    // made of now is being rated instead (updateOutfit).
    if (!outfit || (of !== undefined && of !== madeOf(outfit))) return null
    await ctx.db.patch("outfits", id, {
      ...analysis,
      // The name it's had since a moment after it was saved stays.
      ...(outfit.namedEarly && outfit.name ? { name: outfit.name } : {}),
      namedEarly: undefined,
      // A fragrance is weighed into whenToWear now; an older rating's note
      // on it goes.
      fragranceNote: undefined,
      // Tags changed on its page are yours, and stay.
      ...(outfit.tagsEdited ? {} : { tags }),
      // What a rating from before the three scores left behind.
      ratingBreakdown: undefined,
      biggestStrength: undefined,
      biggestWeakness: undefined,
      highestImpactImprovement: undefined,
      analysisError: undefined,
      analyzedAt: Date.now(),
    })
    return null
  },
})
