import { internalAction, internalMutation, internalQuery, mutation, query, type ActionCtx, type MutationCtx } from "./_generated/server"
import { internal } from "./_generated/api"
import type { Doc, Id } from "./_generated/dataModel"
import { ConvexError, v } from "convex/values"
import { messageOf, spendAi } from "./aiBudget"
import { mayUseAi } from "./aiChoice"
import { AI_OFF } from "./aiOff"
import { clip } from "./clip"
import { ownerOf, owns } from "./device"
import { imageSize, makeProductPhoto, MAX_INPUT_SIDE, MAX_TAKEN_SIDE } from "./enhance"
import { claimUploads, deleteFiles, discard, originalOf, takenOf } from "./files"

// Pieces' photos on their way to being enhanced (ENHANCE PHOTOS): one row for
// each, from when it's asked for till the new photo's on the piece. It's kept
// here, and not only by the page that asked, so that it always finishes: with
// the page left, another tab in front, the phone locked, or the app closed.
//
//   asked    Only for a piece from before its photos were kept as they were
//            taken: a browser of the closet's (components/Enhancements.tsx)
//            puts the plain cut-out on a backdrop and sends that (send).
//   making   Google's making the picture (make), whatever browsers there are:
//            from the photo as it was taken, which this starts with, so what
//            taking out the background may have lost isn't.
//   made     A browser cuts it out, and it goes on the piece (finish).
//   failed   Why, for the piece's page to say till it's been seen (dismiss).
//
// A back is made after its front, and shown it, so that the two match: the
// colour, the material, the shape (likeItsFront in convex/enhance.ts). It
// waits, still `making`, till Google's done with the front, and goes without
// if that didn't work. One asked for by itself has the front the piece has.
//
// Any browser with the closet open does the parts that take one, whichever
// asked; the one that's at it says so first (claim), and if it goes, another
// can, a while after, or the same one when it's back.

export const vSide = v.union(v.literal("front"), v.literal("back"))
type Side = "front" | "back"
const vBackdrop = v.union(v.literal("WHITE"), v.literal("GREY"))

// How long a browser that's said it's at one has before another can be.
export const CLAIM_MS = 90 * 1000
// A making that's not been heard of for this long isn't coming: an action has
// ten minutes at most.
const LOST_MS = 11 * 60 * 1000
// How long one waits for a browser to do its part.
const KEPT_MS = 7 * 24 * 60 * 60 * 1000
// Between tries, when Google's too busy or didn't answer.
const AGAIN_MS = [5_000, 20_000, 60_000]
const LONGEST_WHY = 300

const jobOf = (ctx: MutationCtx, item: Id<"items">, side: Side) =>
  ctx.db
    .query("enhancements")
    .withIndex("by_item", (q) => q.eq("item", item).eq("side", side))
    .first()

/** Lets go of one, and whatever was made on the way. The piece's photos aren't its to delete. */
async function forget(ctx: MutationCtx, job: Doc<"enhancements">): Promise<void> {
  await deleteFiles(ctx, [job.input, job.raw])
  await ctx.db.delete("enhancements", job._id)
}

/** For a photo that's been replaced, or a piece that's been deleted: what was being made of it isn't wanted. */
export async function forgetEnhancing(ctx: MutationCtx, item: Id<"items">, side?: Side): Promise<void> {
  for (const one of side ? [side] : (["front", "back"] as const)) {
    const job = await jobOf(ctx, item, one)
    if (job) await forget(ctx, job)
  }
  if (side === "front") await frontIsDone(ctx, item)
}

/** Nothing more's coming of a front, or it's made: a back that was waiting for it is started on. */
async function frontIsDone(ctx: MutationCtx, item: Id<"items">): Promise<void> {
  const back = await jobOf(ctx, item, "back")
  if (!back?.waits) return
  await ctx.db.patch("enhancements", back._id, { waits: undefined })
  await startMaking(ctx, back._id)
}

/** The switch turned on or off while a photo's being made: it's finished all the same, and shown or kept by. */
export async function showOnceMade(ctx: MutationCtx, item: Id<"items">, side: Side, shown: boolean): Promise<void> {
  const job = await jobOf(ctx, item, side)
  if (job && job.step !== "failed") await ctx.db.patch("enhancements", job._id, { aside: shown ? undefined : true })
}

/**
 * What a side's enhanced from: the photo as it was taken, or the plain
 * cut-out on a piece from before those were kept. A second go starts from it
 * too, never from the first one's.
 */
const sourceOf = (item: Doc<"items">, side: Side) => takenOf(item, side) ?? originalOf(item, side)

/** On to Google's part, and what to do if it's never heard of again. */
async function startMaking(ctx: MutationCtx, job: Id<"enhancements">): Promise<void> {
  await ctx.scheduler.runAfter(0, internal.enhancements.make, { job })
  await ctx.scheduler.runAfter(LOST_MS, internal.enhancements.lost, { job })
}

/** The same, once its front's made, for a back whose front is on its way. */
async function makeInTurn(ctx: MutationCtx, item: Id<"items">, side: Side, job: Id<"enhancements">): Promise<void> {
  const front = side === "back" ? await jobOf(ctx, item, "front") : null
  if (front?.step === "asked" || front?.step === "making") await ctx.db.patch("enhancements", job, { waits: true })
  else await startMaking(ctx, job)
}

/** Asks for these sides of a piece to be enhanced, in place of any that's under way. */
export const ask = mutation({
  args: { device: v.string(), id: v.id("items"), sides: v.array(vSide) },
  returns: v.null(),
  handler: async (ctx, args) => {
    const owner = ownerOf(args.device)
    const item = await ctx.db.get("items", args.id)
    if (!owns(item, owner)) throw new ConvexError("That piece isn't here any more")
    if (!(await mayUseAi(ctx, owner))) throw new ConvexError(AI_OFF)
    // The front first, for the back to wait for.
    for (const side of (["front", "back"] as const).filter((side) => args.sides.includes(side))) {
      const of = sourceOf(item, side)
      if (!of) continue
      // A back that was waiting for the last one waits for this one.
      const before = await jobOf(ctx, item._id, side)
      if (before) await forget(ctx, before)
      const taken = of === takenOf(item, side)
      const job = await ctx.db.insert("enhancements", { owner, item: item._id, side, of, step: taken ? "making" : "asked", at: Date.now() })
      if (taken) await makeInTurn(ctx, item._id, side, job)
      await ctx.scheduler.runAfter(KEPT_MS, internal.enhancements.expire, { job })
    }
    return null
  },
})

const vJob = v.object({
  _id: v.id("enhancements"),
  item: v.id("items"),
  side: vSide,
  step: v.union(v.literal("asked"), v.literal("making"), v.literal("made"), v.literal("failed")),
  // What its next part starts from: the plain cut-out, or Google's picture.
  photoUrl: v.union(v.string(), v.null()),
  // The cut-out's, for what comes back to be held up against, if it was made
  // from that.
  shape: v.union(v.null(), v.object({ coverage: v.number(), aspect: v.number() })),
  category: v.string(),
  subcategory: v.union(v.string(), v.null()),
  // It won't be shown once it's there: the switch has been turned off since.
  aside: v.boolean(),
  error: v.union(v.string(), v.null()),
  // Which browser's at it, and since when.
  by: v.union(v.string(), v.null()),
  since: v.union(v.number(), v.null()),
})

/** This closet's, for its browsers to do their parts of, and to say what's being enhanced. */
export const mine = query({
  args: { device: v.string() },
  returns: v.array(vJob),
  handler: async (ctx, args) => {
    const jobs = await ctx.db
      .query("enhancements")
      .withIndex("by_owner", (q) => q.eq("owner", ownerOf(args.device)))
      .collect()
    const out = []
    for (const job of jobs) {
      const item = await ctx.db.get("items", job.item)
      if (!owns(item, job.owner)) continue
      const from = job.step === "asked" ? job.of : job.step === "made" ? job.raw : undefined
      out.push({
        _id: job._id,
        item: job.item,
        side: job.side,
        step: job.step,
        photoUrl: from ? await ctx.storage.getUrl(from) : null,
        shape: job.shape ?? null,
        category: item.category,
        subcategory: item.subcategory ?? null,
        aside: job.aside === true,
        error: job.error ?? null,
        by: job.by ?? null,
        since: job.since ?? null,
      })
    }
    return out
  },
})

/** One of this closet's own, if it's at that step still. */
async function atStep(ctx: MutationCtx, device: string, id: Id<"enhancements">, steps: Doc<"enhancements">["step"][]) {
  const job = await ctx.db.get("enhancements", id)
  return owns(job, ownerOf(device)) && steps.includes(job.step) ? job : null
}

/** A browser saying it's at one's next part, so that two aren't. False if another is. */
export const claim = mutation({
  args: { device: v.string(), job: v.id("enhancements"), by: v.string() },
  returns: v.boolean(),
  handler: async (ctx, args) => {
    const job = await atStep(ctx, args.device, args.job, ["asked", "made"])
    const by = args.by.slice(0, 40)
    if (!job || (job.by !== undefined && job.by !== by && Date.now() - (job.since ?? 0) < CLAIM_MS)) return false
    await ctx.db.patch("enhancements", job._id, { by, since: Date.now() })
    return true
  },
})

/** The cut-out on its backdrop, just uploaded: off it goes to Google. False if it isn't wanted any more. */
export const send = mutation({
  args: { device: v.string(), job: v.id("enhancements"), input: v.id("_storage"), backdrop: vBackdrop, shape: v.object({ coverage: v.number(), aspect: v.number() }) },
  returns: v.boolean(),
  handler: async (ctx, args) => {
    const job = await atStep(ctx, args.device, args.job, ["asked"])
    if (!job) {
      await discard(ctx, args.input)
      return false
    }
    await claimUploads(ctx, job.owner, [args.input])
    await ctx.db.patch("enhancements", job._id, {
      step: "making",
      input: args.input,
      backdrop: args.backdrop,
      shape: args.shape,
      by: undefined,
      since: undefined,
    })
    await makeInTurn(ctx, job.item, job.side, job._id)
    return true
  },
})

export const toMake = internalQuery({
  args: { job: v.id("enhancements") },
  handler: async (ctx, args) => {
    const job = await ctx.db.get("enhancements", args.job)
    const item = job && (await ctx.db.get("items", job.item))
    if (!job || job.step !== "making" || !owns(item, job.owner)) return null
    // Without one that a browser sent, it's the photo as it was taken.
    const [input, backdrop] = job.input ? [job.input, job.backdrop ?? ("WHITE" as const)] : [job.of, null]
    // For a back to match: Google's picture of the front, still on its
    // backdrop, or the finished one, cut out of it.
    const front = job.side === "back" ? await ctx.db.query("enhancements").withIndex("by_item", (q) => q.eq("item", job.item).eq("side", "front")).first() : null
    const [frontMade, frontKept] = job.side === "back" ? [front?.raw ?? null, item.frontEnhancedImageId ?? null] : [null, null]
    return { owner: job.owner, input, backdrop, side: job.side, category: item.category, subcategory: item.subcategory, frontMade, frontKept }
  },
})

/** A back's front, to be made to match, or null: it's made without, rather than not at all. */
async function frontToMatch(ctx: ActionCtx, { frontMade, frontKept }: { frontMade: Id<"_storage"> | null; frontKept: Id<"_storage"> | null }): Promise<Uint8Array | null> {
  try {
    const made = frontMade && (await ctx.storage.get(frontMade))
    if (made) return new Uint8Array(await made.arrayBuffer())
    // It's been finished with since, or was a while ago.
    const kept: Id<"_storage"> | null = frontKept && (await ctx.runAction(internal.frontPhoto.onBackdrop, { photo: frontKept }))
    const file = kept && (await ctx.storage.get(kept))
    if (!file) return null
    const photo = new Uint8Array(await file.arrayBuffer())
    await ctx.storage.delete(kept)
    return photo
  } catch (error) {
    console.warn("A back's made without its front to match:", error)
    return null
  }
}

/** Google's part. A busy moment of theirs is waited out; anything else is why it failed. */
export const make = internalAction({
  args: { job: v.id("enhancements"), tried: v.optional(v.number()) },
  returns: v.null(),
  handler: async (ctx, args) => {
    const tried = args.tried ?? 0
    const job = await ctx.runQuery(internal.enhancements.toMake, { job: args.job })
    if (!job) return null
    try {
      const file = await ctx.storage.get(job.input)
      if (!file) throw new ConvexError("The photo sent for clean-up is gone")
      const photo = new Uint8Array(await file.arrayBuffer())
      const size = imageSize(photo)
      const most = job.backdrop ? MAX_INPUT_SIDE : MAX_TAKEN_SIDE
      if (!size || size.width > most || size.height > most) throw new ConvexError("The photo couldn't be prepared")
      // One of this closet's photos for the day, however many tries it takes.
      if (tried === 0) await spendAi(ctx, job.owner, "enhance")
      const made = await makeProductPhoto(ctx, photo, { ...job, side: job.side === "front" ? "FRONT" : "BACK" }, await frontToMatch(ctx, job))
      if ("raw" in made) await ctx.runMutation(internal.enhancements.made, { job: args.job, raw: made.raw })
      else if (made.busy && tried < AGAIN_MS.length) {
        await ctx.scheduler.runAfter(AGAIN_MS[tried], internal.enhancements.make, { job: args.job, tried: tried + 1 })
      } else await ctx.runMutation(internal.enhancements.failed, { job: args.job, why: made.why })
    } catch (error) {
      await ctx.runMutation(internal.enhancements.failed, { job: args.job, why: messageOf(error) })
    }
    return null
  },
})

export const made = internalMutation({
  args: { job: v.id("enhancements"), raw: v.id("_storage") },
  returns: v.null(),
  handler: async (ctx, args) => {
    const job = await ctx.db.get("enhancements", args.job)
    if (!job || job.step !== "making") {
      await ctx.storage.delete(args.raw)
      return null
    }
    await deleteFiles(ctx, [job.input])
    await ctx.db.insert("fileOwners", { file: args.raw, owner: job.owner })
    await ctx.db.patch("enhancements", job._id, { step: "made", raw: args.raw, input: undefined })
    if (job.side === "front") await frontIsDone(ctx, job.item)
    return null
  },
})

async function fail(ctx: MutationCtx, job: Doc<"enhancements">, why: string): Promise<void> {
  await deleteFiles(ctx, [job.input, job.raw])
  await ctx.db.patch("enhancements", job._id, { step: "failed", error: clip(why, LONGEST_WHY), input: undefined, raw: undefined, waits: undefined, by: undefined, since: undefined })
  if (job.side === "front") await frontIsDone(ctx, job.item)
}

export const failed = internalMutation({
  args: { job: v.id("enhancements"), why: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const job = await ctx.db.get("enhancements", args.job)
    if (job?.step === "making") await fail(ctx, job, args.why)
    return null
  },
})

export const lost = internalMutation({
  args: { job: v.id("enhancements") },
  returns: v.null(),
  handler: async (ctx, args) => {
    const job = await ctx.db.get("enhancements", args.job)
    if (job?.step === "making") await fail(ctx, job, "It took too long. Try again")
    return null
  },
})

export const expire = internalMutation({
  args: { job: v.id("enhancements") },
  returns: v.null(),
  handler: async (ctx, args) => {
    const job = await ctx.db.get("enhancements", args.job)
    if (!job) return null
    await forget(ctx, job)
    if (job.side === "front") await frontIsDone(ctx, job.item)
    return null
  },
})

/**
 * The finished photo, cut out and just uploaded: it goes on the piece, and on
 * show, unless the switch has been turned off since. The plain one's always
 * kept, or put there after if it isn't made yet (convex/cutOuts.ts). False if it isn't wanted any more, and then it's thrown away.
 */
export const finish = mutation({
  args: { device: v.string(), job: v.id("enhancements"), photo: v.id("_storage") },
  returns: v.boolean(),
  handler: async (ctx, args) => {
    const job = await atStep(ctx, args.device, args.job, ["made"])
    const item = job && (await ctx.db.get("items", job.item))
    if (!job || !owns(item, job.owner) || sourceOf(item, job.side) !== job.of) {
      await discard(ctx, args.photo)
      if (job) await forget(ctx, job)
      return false
    }
    await claimUploads(ctx, job.owner, [args.photo])
    const front = job.side === "front"
    const before = front ? item.frontEnhancedImageId : item.backEnhancedImageId
    const original = originalOf(item, job.side)
    if (before !== original) await deleteFiles(ctx, [before])
    const show = job.aside ? original : args.photo
    await ctx.db.patch(
      "items",
      item._id,
      front
        ? { frontImageId: show, frontOriginalImageId: original, frontEnhancedImageId: args.photo }
        : { backImageId: show, backOriginalImageId: original, backEnhancedImageId: args.photo }
    )
    await forget(ctx, job)
    return true
  },
})

/** A browser saying that what came back can't be used, and why. */
export const giveUp = mutation({
  args: { device: v.string(), job: v.id("enhancements"), why: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const job = await atStep(ctx, args.device, args.job, ["asked", "made"])
    if (job) await fail(ctx, job, args.why)
    return null
  },
})

/** Why a piece's last ones failed has been seen. */
export const dismiss = mutation({
  args: { device: v.string(), id: v.id("items") },
  returns: v.null(),
  handler: async (ctx, args) => {
    for (const side of ["front", "back"] as const) {
      const job = await jobOf(ctx, args.id, side)
      if (job?.step === "failed" && owns(job, ownerOf(args.device))) await forget(ctx, job)
    }
    return null
  },
})
