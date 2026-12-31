// @vitest-environment node
// Pieces saved with only the photo as it was taken (convex/cutOuts.ts), so
// that it's enhanced from that and at once: whichever's done first, the plain
// cut-out or the enhanced one, the piece ends up with both; and nobody but its
// owner is ever given the photo as it was taken.
import { convexTest } from "convex-test"
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import schema from "../convex/schema"
import { api, internal } from "../convex/_generated/api"
import type { Id } from "../convex/_generated/dataModel"
import { formatRecoveryCode } from "../contexts/device"
import { MAX_TAKEN_SIDE } from "../convex/enhance"
import { encodePng } from "../convex/lookImages"
import { NOT_YOUR_UPLOAD } from "../convex/files"
import { TAKEN_MAX_SIDE } from "../app/photoMath"
import { yesToAi } from "./yesToAi"

const modules = import.meta.glob("../convex/**/*.*s")
type T = ReturnType<typeof convexTest>
type Side = "front" | "back"
const [A, V] = ["A".repeat(25), "V".repeat(25)]
const NOW = Date.parse("2026-12-31T12:00:00Z")
const shirt = { category: "SHIRTS", subcategory: "LONG SLEEVE", code: "SH-01", name: "White tee" }

const png = (width = 8, height = 8) => encodePng({ width, height, data: new Uint8Array(width * height * 3).fill(200) })
let sent: { text: string; image: string }[] = []
beforeEach(() => {
  vi.useFakeTimers({ now: NOW })
  sent = []
  process.env.GEMINI_API_KEY = "key"
  vi.stubGlobal("fetch", async (_: unknown, init: { body: string }) => {
    const [text, image] = JSON.parse(init.body).contents[0].parts
    sent.push({ text: text.text, image: image.inline_data.data })
    const picture = { inlineData: { mimeType: "image/png", data: Buffer.from(png()).toString("base64") } }
    return new Response(JSON.stringify({ candidates: [{ content: { parts: [picture] }, finishReason: "STOP" }] }))
  })
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  delete process.env.GEMINI_API_KEY
})

const store = (t: T, bytes = png()) => t.run((ctx) => ctx.storage.store(new Blob([new Uint8Array(bytes)], { type: "image/png" })))
const files = (t: T) => t.run(async (ctx) => (await ctx.db.system.query("_storage").collect()).map((file) => file._id as string).sort())
const item = (t: T, id: Id<"items">) => t.run(async (ctx) => (await ctx.db.get("items", id))!)
const waiting = (t: T, device = A) => t.query(api.cutOuts.mine, { device })
const jobs = (t: T) => t.query(api.enhancements.mine, { device: A })
const cutOut = async (t: T, id: Id<"items">, side: Side, of: Id<"_storage">, device = A) => {
  const photo = await store(t)
  return { photo, on: await t.mutation(api.cutOuts.done, { device, id, side, of, photo }) }
}
const make = async (t: T, ms = 1000) => {
  vi.advanceTimersByTime(ms)
  await t.finishInProgressScheduledFunctions()
}
const finish = async (t: T, side: Side = "front") => {
  const photo = await store(t)
  const job = (await jobs(t)).find((one) => one.side === side)!
  expect(job.step).toBe("made")
  expect(await t.mutation(api.enhancements.finish, { device: A, job: job._id, photo })).toBe(true)
  return photo
}

/** A piece just added, with only its photos as they were taken. */
async function added(sides: Side[] = ["front"]) {
  const t = convexTest(schema, modules)
  await yesToAi(t)
  const taken = { front: sides.includes("front") ? await store(t, png(9, 8)) : undefined, back: sides.includes("back") ? await store(t, png(10, 8)) : undefined }
  const id = await t.mutation(api.items.createItem, { device: A, ...shirt, frontTakenImageId: taken.front, backTakenImageId: taken.back })
  return { t, id, front: taken.front!, back: taken.back! }
}

test("a photo's kept as big as the server takes one", () => expect(TAKEN_MAX_SIDE).toBe(MAX_TAKEN_SIDE))

describe("a piece that's to be enhanced", () => {
  test("goes to Google at once, as it was taken, with no browser needed", async () => {
    const { t, id, front } = await added()
    await t.mutation(api.enhancements.ask, { device: A, id, sides: ["front"] })
    expect(await jobs(t)).toMatchObject([{ step: "making", photoUrl: null, shape: null }])
    await make(t)
    expect(await jobs(t)).toMatchObject([{ step: "made", photoUrl: expect.any(String), shape: null }])
    expect(sent).toHaveLength(1)
    expect(sent[0].image).toBe(Buffer.from(png(9, 8)).toString("base64"))
    expect(sent[0].text).toContain("a photo someone took at home")
    // It's still there after, for the next time.
    expect(await files(t)).toContain(front)
  })

  test("with its cut-out done first, has that till the enhanced one's there", async () => {
    const { t, id, front } = await added()
    await t.mutation(api.enhancements.ask, { device: A, id, sides: ["front"] })
    expect(await waiting(t)).toMatchObject([{ item: id, side: "front", photo: front, photoUrl: expect.any(String), bare: true, described: false, since: expect.any(Number) }])
    const plain = await cutOut(t, id, "front", front)
    expect(plain.on).toBe(true)
    expect(await item(t, id)).toMatchObject({ frontImageId: plain.photo, frontTakenImageId: front })
    expect((await item(t, id)).uncut).toBeUndefined()
    expect(await waiting(t)).toEqual([])
    await make(t)
    const enhanced = await finish(t)
    expect(await item(t, id)).toMatchObject({ frontImageId: enhanced, frontEnhancedImageId: enhanced, frontOriginalImageId: plain.photo, frontTakenImageId: front })
    expect(await files(t)).toEqual([front, plain.photo, enhanced].sort())
  })

  test("with the enhanced one there first, shows that, and the cut-out's what it switches back to", async () => {
    const { t, id, front } = await added()
    await t.mutation(api.enhancements.ask, { device: A, id, sides: ["front"] })
    await make(t)
    const enhanced = await finish(t)
    expect(await item(t, id)).toMatchObject({ frontImageId: enhanced, frontEnhancedImageId: enhanced })
    expect((await item(t, id)).frontOriginalImageId).toBeUndefined()
    // Still waiting, though there's something to show.
    expect(await waiting(t)).toMatchObject([{ side: "front", bare: false }])
    const plain = await cutOut(t, id, "front", front)
    expect(await item(t, id)).toMatchObject({ frontImageId: enhanced, frontOriginalImageId: plain.photo })
    await t.mutation(api.items.showPhotoVersion, { device: A, id, side: "front", version: "ORIGINAL" })
    expect(await item(t, id)).toMatchObject({ frontImageId: plain.photo, frontEnhancedImageId: enhanced })
    expect(await files(t)).toEqual([front, plain.photo, enhanced].sort())
  })

  test("switched off before either's there, shows the cut-out, and keeps the enhanced one by", async () => {
    const { t, id, front } = await added()
    await t.mutation(api.enhancements.ask, { device: A, id, sides: ["front"] })
    await t.mutation(api.items.showPhotoVersion, { device: A, id, side: "front", version: "ORIGINAL" })
    await make(t)
    const enhanced = await finish(t)
    expect((await item(t, id)).frontImageId).toBeUndefined()
    const plain = await cutOut(t, id, "front", front)
    expect(await item(t, id)).toMatchObject({ frontImageId: plain.photo, frontOriginalImageId: plain.photo, frontEnhancedImageId: enhanced })
  })

  test("done again, or later, starts from the photo as it was taken", async () => {
    const { t, id, front } = await added()
    const plain = await cutOut(t, id, "front", front)
    for (const time of [1, 2]) {
      await t.mutation(api.enhancements.ask, { device: A, id, sides: ["front"] })
      await make(t)
      const enhanced = await finish(t)
      expect(await item(t, id)).toMatchObject({ frontImageId: enhanced, frontOriginalImageId: plain.photo })
      expect(sent).toHaveLength(time)
      expect(await files(t)).toEqual([front, plain.photo, enhanced].sort())
    }
    expect(new Set(sent.map(({ image }) => image)).size).toBe(1)
  })

  test("both sides, one after the other, without the second being taken for another browser's", async () => {
    const { t, id, front, back } = await added(["front", "back"])
    expect((await waiting(t)).map(({ side }) => side)).toEqual(["front", "back"])
    const [{ since }] = await waiting(t)
    vi.setSystemTime(NOW + 5000)
    const mine = await t.mutation(api.cutOuts.claim, { device: A, id, since })
    expect(mine).toBeGreaterThan(since)
    await cutOut(t, id, "front", front)
    expect(await waiting(t)).toMatchObject([{ side: "back", since: mine }])
    await cutOut(t, id, "back", back)
    expect(await waiting(t)).toEqual([])
  })
})

describe("whoever cuts it out", () => {
  test("only one browser gets it", async () => {
    const { t, id } = await added()
    const [{ since }] = await waiting(t)
    vi.setSystemTime(NOW + 200_000)
    expect(await t.mutation(api.cutOuts.claim, { device: A, id, since })).toBeGreaterThanOrEqual(NOW + 200_000)
    expect(await t.mutation(api.cutOuts.claim, { device: A, id, since })).toBeNull()
  })

  test("only the closet it's in, and one done late or twice is thrown away", async () => {
    const { t, id, front } = await added()
    expect(await waiting(t, V)).toEqual([])
    const [{ since }] = await waiting(t)
    expect(await t.mutation(api.cutOuts.claim, { device: V, id, since })).toBeNull()
    expect((await cutOut(t, id, "front", front, V)).on).toBe(false)
    const plain = await cutOut(t, id, "front", front)
    expect((await cutOut(t, id, "front", front)).on).toBe(false)
    expect((await item(t, id)).frontImageId).toBe(plain.photo)
    expect(await files(t)).toEqual([front, plain.photo].sort())
  })

  test("and not with a file that isn't its own", async () => {
    const { t, id, front } = await added()
    const other = await store(t)
    await t.mutation(api.items.createItem, { device: V, ...shirt, frontImageId: other })
    await expect(t.mutation(api.cutOuts.done, { device: A, id, side: "front", of: front, photo: other })).rejects.toThrow(NOT_YOUR_UPLOAD)
  })
})

describe("a new photo, or none", () => {
  const kind = { category: shirt.category, subcategory: shirt.subcategory }

  test("one in its place takes every version of the old one, and is cut out in turn", async () => {
    const { t, id, front } = await added()
    await cutOut(t, id, "front", front)
    const next = await store(t)
    await t.mutation(api.items.updateItem, { device: A, id, ...kind, frontTakenImageId: next })
    expect((await item(t, id)).frontImageId).toBeUndefined()
    expect(await files(t)).toEqual([next])
    expect(await waiting(t)).toMatchObject([{ photo: next, bare: true }])
    // The old one's cut-out, if it was still being made, goes nowhere.
    expect((await cutOut(t, id, "front", front)).on).toBe(false)
    const plain = await cutOut(t, id, "front", next)
    expect(await item(t, id)).toMatchObject({ frontImageId: plain.photo, frontTakenImageId: next })
  })

  test("with its cut-out, isn't waiting; and from an older page, without the one as taken, neither", async () => {
    const { t, id } = await added()
    const [cut, taken] = [await store(t), await store(t)]
    await t.mutation(api.items.updateItem, { device: A, id, ...kind, frontImageId: cut, frontTakenImageId: taken })
    expect(await waiting(t)).toEqual([])
    expect(await item(t, id)).toMatchObject({ frontImageId: cut, frontTakenImageId: taken })
    const old = await store(t)
    await t.mutation(api.items.updateItem, { device: A, id, ...kind, frontImageId: old })
    expect((await item(t, id)).frontTakenImageId).toBeUndefined()
    expect(await files(t)).toEqual([old])
  })

  test("the rest of a piece changed leaves it all as it was", async () => {
    const { t, id, front } = await added()
    const before = await waiting(t)
    vi.setSystemTime(NOW + 9000)
    await t.mutation(api.items.updateItem, { device: A, id, ...kind, name: "Cream tee" })
    expect(await waiting(t)).toEqual(before)
    await cutOut(t, id, "front", front)
    const after = await item(t, id)
    await t.mutation(api.items.updateItem, { device: A, id, ...kind, name: "White tee" })
    expect(await item(t, id)).toMatchObject({ frontImageId: after.frontImageId, frontTakenImageId: front })
  })

  test("deleted, it isn't waited for, and it goes for good with the piece", async () => {
    const { t, id, front } = await added()
    await cutOut(t, id, "front", front)
    await t.mutation(api.items.deleteItem, { device: A, id })
    expect(await waiting(t)).toEqual([])
    vi.setSystemTime(NOW + 31 * 24 * 60 * 60 * 1000)
    await t.mutation(internal.deleted.sweep, {})
    expect(await files(t)).toEqual([])
  })
})

describe("the photo as it was taken", () => {
  test("is in nothing that's shared or in the demo", async () => {
    const { t, id, front } = await added()
    await cutOut(t, id, "front", front)
    const token = await t.mutation(api.pieceShare.sharePiece, { device: A, id, token: "s".repeat(20), showPrice: false })
    const url = await t.run((ctx) => ctx.storage.getUrl(front))
    const shared = JSON.stringify(await t.query(api.pieceShare.sharedPiece, { token }))
    expect(shared).toContain("White tee")
    for (const secret of [front, url!, "Taken"]) expect(shared).not.toContain(secret)
    await t.mutation(internal.sample.publish, { code: formatRecoveryCode(A) })
    await t.mutation(api.sample.loadSample, { device: V })
    const demo = await t.query(api.items.getAllItems, { device: V })
    expect(demo).toHaveLength(1)
    expect(demo[0].frontImageId).toBeDefined()
    for (const secret of [front, url!, "Taken"]) expect(JSON.stringify(demo)).not.toContain(secret)
    expect(await t.run((ctx) => ctx.db.query("sampleFiles").collect())).not.toContainEqual(expect.objectContaining({ file: front }))
  })
})
