// @vitest-environment node
// Photos enhanced step by step (convex/enhancements.ts): that one always gets
// there, whichever browser's open, that it's put on the right photo or none,
// and that nothing's left behind.
import { convexTest } from "convex-test"
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import schema from "../convex/schema"
import { api } from "../convex/_generated/api"
import type { Id } from "../convex/_generated/dataModel"
import { AI_DAILY, ENHANCED_ENOUGH } from "../convex/aiBudget"
import { CLAIM_MS } from "../convex/enhancements"
import { encodePng } from "../convex/lookImages"
import { yesToAi } from "./yesToAi"

const modules = import.meta.glob("../convex/**/*.*s")
type T = ReturnType<typeof convexTest>
const [A, V] = ["A".repeat(25), "V".repeat(25)]
const NOW = Date.parse("2026-12-10T12:00:00Z")

const png = () => encodePng({ width: 8, height: 8, data: new Uint8Array(192).fill(200) })
const picture = { inlineData: { mimeType: "image/png", data: Buffer.from(png()).toString("base64") } }
const ok = () => new Response(JSON.stringify({ candidates: [{ content: { parts: [picture] }, finishReason: "STOP" }] }))
let asked = 0
function google(...replies: (() => Response)[]) {
  asked = 0
  process.env.GEMINI_API_KEY = "key"
  vi.stubGlobal("fetch", async () => (replies[asked++] ?? replies.at(-1) ?? ok)())
}

beforeEach(() => {
  vi.useFakeTimers({ now: NOW })
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  delete process.env.GEMINI_API_KEY
})

const store = (t: T, type = "image/png") => t.run((ctx) => ctx.storage.store(new Blob([new Uint8Array(png())], { type })))
const files = (t: T) => t.run(async (ctx) => (await ctx.db.system.query("_storage").collect()).map((file) => file._id as string).sort())
const jobs = (t: T, device = A) => t.query(api.enhancements.mine, { device })
const item = (t: T, id: Id<"items">) => t.run(async (ctx) => (await ctx.db.get("items", id))!)
const ask = (t: T, id: Id<"items">, sides: ("front" | "back")[] = ["front"], device = A) => t.mutation(api.enhancements.ask, { device, id, sides })

async function closet(owner = A) {
  const t = convexTest(schema, modules)
  await yesToAi(t)
  const front = await store(t)
  const back = await store(t)
  const id = await t.run(async (ctx) => {
    for (const file of [front, back]) await ctx.db.insert("fileOwners", { file, owner })
    return await ctx.db.insert("items", { owner, category: "ACCESSORIES", subcategory: "BELTS", code: "AC-01", createdAt: 1, frontImageId: front, backImageId: back })
  })
  return { t, id, front, back }
}

/** What a browser does with one that's been asked for. */
async function send(t: T, device = A) {
  const job = (await jobs(t, device)).find((one) => one.step === "asked")!
  const input = await store(t, "image/jpeg")
  return await t.mutation(api.enhancements.send, { device, job: job._id, input, backdrop: "WHITE", shape: { coverage: 0.4, aspect: 2 } })
}
/** Google's part, and nothing after: a week isn't up. */
const make = async (t: T, ms = 1000) => {
  vi.advanceTimersByTime(ms)
  await t.finishInProgressScheduledFunctions()
}

describe("one photo", () => {
  test("is asked for, sent, made and put on, with the plain one kept and nothing left over", async () => {
    google()
    const { t, id, front, back } = await closet()
    await ask(t, id)
    expect(await jobs(t)).toMatchObject([{ item: id, side: "front", step: "asked", category: "ACCESSORIES", subcategory: "BELTS", photoUrl: expect.any(String), error: null }])
    // Nothing's changed on the piece till it's there.
    expect(await item(t, id)).toMatchObject({ frontImageId: front })
    expect(await send(t)).toBe(true)
    expect(await jobs(t)).toMatchObject([{ step: "making", photoUrl: null }])
    await make(t)
    const [job] = await jobs(t)
    expect(job).toMatchObject({ step: "made", photoUrl: expect.any(String), shape: { coverage: 0.4, aspect: 2 } })
    const photo = await store(t)
    expect(await t.mutation(api.enhancements.finish, { device: A, job: job._id, photo })).toBe(true)
    expect(await item(t, id)).toMatchObject({ frontImageId: photo, frontOriginalImageId: front, frontEnhancedImageId: photo, backImageId: back })
    expect(await jobs(t)).toEqual([])
    expect(await files(t)).toEqual([front, back, photo].sort())
    expect(await t.query(api.items.getItem, { device: A, id })).toMatchObject({ frontPhotoVersion: "ENHANCED", backPhotoVersion: null, frontEnhancedImageUrl: expect.any(String) })
  })

  test("again, starts from the plain one, and the last go's is only let go of once there's another", async () => {
    google()
    const { t, id, front, back } = await closet()
    const go = async () => {
      await ask(t, id)
      const asking = (await jobs(t))[0].photoUrl
      await send(t)
      await make(t)
      const photo = await store(t)
      await t.mutation(api.enhancements.finish, { device: A, job: (await jobs(t))[0]._id, photo })
      return { photo, asking }
    }
    const first = await go()
    const second = await go()
    expect(second.asking).toBe(first.asking)
    expect(await item(t, id)).toMatchObject({ frontImageId: second.photo, frontOriginalImageId: front })
    expect(await files(t)).toEqual([front, back, second.photo].sort())
  })

  test("switched off while it's made, it's finished and kept, but not shown", async () => {
    google()
    const { t, id, front } = await closet()
    await ask(t, id)
    await send(t)
    await t.mutation(api.items.showPhotoVersion, { device: A, id, side: "front", version: "ORIGINAL" })
    expect(await jobs(t)).toMatchObject([{ step: "making", aside: true }])
    await make(t)
    const photo = await store(t)
    await t.mutation(api.enhancements.finish, { device: A, job: (await jobs(t))[0]._id, photo })
    expect(await item(t, id)).toMatchObject({ frontImageId: front, frontEnhancedImageId: photo })
    await t.mutation(api.items.showPhotoVersion, { device: A, id, side: "front", version: "ENHANCED" })
    expect(await item(t, id)).toMatchObject({ frontImageId: photo })
  })

  test("a new photo in its place, or the piece deleted, and what's made of the old one goes nowhere", async () => {
    google()
    const { t, id, back } = await closet()
    await ask(t, id, ["front", "back"])
    await send(t)
    await send(t)
    await make(t)
    await make(t)
    const made = await jobs(t)
    expect(made.map((job) => job.step)).toEqual(["made", "made"])
    const next = await store(t)
    await t.mutation(api.items.updateItem, { device: A, id, category: "ACCESSORIES", subcategory: "BELTS", frontImageId: next })
    expect((await jobs(t)).map((job) => job.side)).toEqual(["back"])
    const late = await store(t)
    expect(await t.mutation(api.enhancements.finish, { device: A, job: made[0]._id, photo: late })).toBe(false)
    expect((await item(t, id)).frontImageId).toBe(next)
    await t.mutation(api.items.deleteItem, { device: A, id })
    expect(await t.run((ctx) => ctx.db.query("enhancements").collect())).toEqual([])
    expect(await files(t)).toEqual([next, back].sort())
  })
})

describe("whoever does it", () => {
  test("one browser at a time, and another once it's gone quiet", async () => {
    const { t, id } = await closet()
    await ask(t, id)
    const { _id: job } = (await jobs(t))[0]
    const claim = (by: string) => t.mutation(api.enhancements.claim, { device: A, job, by })
    expect(await claim("phone")).toBe(true)
    expect(await claim("laptop")).toBe(false)
    expect(await claim("phone")).toBe(true)
    vi.setSystemTime(NOW + CLAIM_MS + 1)
    expect(await claim("laptop")).toBe(true)
    expect(await claim("phone")).toBe(false)
  })

  test("only the closet it's in", async () => {
    google()
    const { t, id } = await closet()
    await expect(ask(t, id, ["front"], V)).rejects.toThrow("isn't here")
    await ask(t, id)
    expect(await jobs(t, V)).toEqual([])
    const { _id: job } = (await jobs(t))[0]
    expect(await t.mutation(api.enhancements.claim, { device: V, job, by: "x" })).toBe(false)
    expect(await t.mutation(api.enhancements.send, { device: V, job, input: await store(t), backdrop: "WHITE", shape: { coverage: 1, aspect: 1 } })).toBe(false)
    await t.mutation(api.enhancements.giveUp, { device: V, job, why: "x" })
    expect((await jobs(t))[0].step).toBe("asked")
    await send(t)
    await make(t)
    expect(await t.mutation(api.enhancements.finish, { device: V, job, photo: await store(t) })).toBe(false)
    expect((await jobs(t))[0].step).toBe("made")
  })
})

describe("when it doesn't work", () => {
  test("Google too busy is waited out, and counts once", async () => {
    const busy = () => new Response(JSON.stringify({ error: { message: "The model is overloaded" } }), { status: 503 })
    google(busy, busy, ok)
    const { t, id } = await closet(V)
    await ask(t, id, ["front"], V)
    await send(t, V)
    await make(t)
    expect((await jobs(t, V))[0].step).toBe("making")
    await make(t, 6_000)
    expect((await jobs(t, V))[0].step).toBe("making")
    await make(t, 21_000)
    expect((await jobs(t, V))[0].step).toBe("made")
    expect(asked).toBe(3)
    expect(await t.query(api.aiBudget.enhancesLeft, { device: V })).toBe(AI_DAILY.enhance.device - 1)
  })

  test("anything else is why, said till it's seen, with the photo as it was", async () => {
    google(() => new Response(JSON.stringify({ error: { message: "Your prepayment credits are depleted" } }), { status: 402 }))
    const { t, id, front, back } = await closet()
    await ask(t, id)
    await send(t)
    await make(t)
    expect(await jobs(t)).toMatchObject([{ step: "failed", error: expect.stringContaining("credit has run out") }])
    expect(await item(t, id)).toMatchObject({ frontImageId: front })
    expect(await files(t)).toEqual([front, back].sort())
    await t.mutation(api.enhancements.dismiss, { device: V, id })
    expect(await jobs(t)).toHaveLength(1)
    await t.mutation(api.enhancements.dismiss, { device: A, id })
    expect(await jobs(t)).toEqual([])
  })

  test("the day's used up, or AI's off", async () => {
    google()
    const { t, id } = await closet(V)
    await t.run(async (ctx) => void (await ctx.db.insert("aiUse", { day: "2026-12-10", owner: V, kind: "enhance", count: AI_DAILY.enhance.device })))
    await ask(t, id, ["front"], V)
    await send(t, V)
    await make(t)
    expect(await jobs(t, V)).toMatchObject([{ step: "failed", error: ENHANCED_ENOUGH }])
    expect(asked).toBe(0)
    await t.mutation(api.aiChoice.choose, { device: V, on: false })
    await expect(ask(t, id, ["front"], V)).rejects.toThrow()
  })

  test("never heard of again, it's said; never picked up, it's gone in a week, and its files", async () => {
    google()
    const { t, id, front, back } = await closet()
    await ask(t, id, ["front", "back"])
    await send(t)
    // As if Google's part had been cut off.
    const { _id: job } = (await jobs(t)).find((one) => one.step === "making")!
    await t.mutation((await import("../convex/_generated/api")).internal.enhancements.lost, { job })
    expect((await jobs(t)).map((one) => one.step).sort()).toEqual(["asked", "failed"])
    await send(t)
    await make(t)
    expect((await jobs(t)).map((one) => one.step).sort()).toEqual(["failed", "made"])
    await t.finishAllScheduledFunctions(vi.runAllTimers)
    expect(await t.run((ctx) => ctx.db.query("enhancements").collect())).toEqual([])
    expect(await files(t)).toEqual([front, back].sort())
  })
})

describe("a back and its front", () => {
  // What Google's sent for each, and a different picture back every time.
  let sent: { text: string; images: string[] }[] = []
  const shade = (n: number) => encodePng({ width: 8, height: 8, data: new Uint8Array(192).fill(n) })
  const base64 = (bytes: Uint8Array) => Buffer.from(bytes).toString("base64")
  function pictures(status: (n: number) => number = () => 200) {
    sent = []
    process.env.GEMINI_API_KEY = "key"
    vi.stubGlobal("fetch", async (_: unknown, init: { body: string }) => {
      const [text, ...images] = JSON.parse(init.body).contents[0].parts
      sent.push({ text: text.text, images: images.map((image: { inline_data: { data: string } }) => image.inline_data.data) })
      const code = status(sent.length)
      if (code !== 200) return new Response(JSON.stringify({ error: { message: "no" } }), { status: code })
      return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ inlineData: { mimeType: "image/png", data: base64(shade(sent.length * 10)) } }] } }] }))
    })
  }
  const keep = (t: T, bytes: Uint8Array) => t.run((ctx) => ctx.storage.store(new Blob([new Uint8Array(bytes)], { type: "image/png" })))
  async function piece() {
    const t = convexTest(schema, modules)
    await yesToAi(t)
    const id = await t.mutation(api.items.createItem, { device: A, category: "OUTERWEAR", subcategory: "HOODIES", code: "HD-01", frontTakenImageId: await keep(t, shade(201)), backTakenImageId: await keep(t, shade(202)) })
    return { t, id }
  }
  const steps = async (t: T) => Object.fromEntries((await jobs(t)).map((job) => [job.side, job.step]))
  const finish = async (t: T, side: "front" | "back", photo: Id<"_storage">) => t.mutation(api.enhancements.finish, { device: A, job: (await jobs(t)).find((job) => job.side === side)!._id, photo })

  test("the back's made once the front has been, and shown it", async () => {
    pictures()
    const { t, id } = await piece()
    // Whichever way round they're asked for.
    await ask(t, id, ["back", "front"])
    expect(await steps(t)).toEqual({ front: "making", back: "making" })
    await make(t)
    expect(await steps(t)).toEqual({ front: "made", back: "making" })
    expect(sent).toHaveLength(1)
    expect(sent[0].images).toEqual([base64(shade(201))])
    await make(t)
    expect(await steps(t)).toEqual({ front: "made", back: "made" })
    // Its own photo first, then the front, just as Google made it.
    expect(sent[1].images).toEqual([base64(shade(202)), base64(shade(10))])
    expect(sent[1].text).toContain("The second is the finished product photo of the front")
    expect(sent[0].text).not.toContain("second")
  })

  test("asked for by itself later, it's shown the front the piece has, on a backdrop", async () => {
    pictures()
    const { t, id } = await piece()
    await ask(t, id, ["front"])
    await make(t)
    // As a browser leaves it: cut out.
    const rgba = Buffer.from(await (await import("node:fs/promises")).readFile("tests/fixtures/tee.png").catch(() => shade(90)))
    await finish(t, "front", await keep(t, new Uint8Array(rgba)))
    await ask(t, id, ["back"])
    await make(t)
    expect(sent[1].images).toHaveLength(2)
    const { decodePng } = await import("../convex/lookImages")
    const front = decodePng(new Uint8Array(Buffer.from(sent[1].images[1], "base64")))
    expect(front.data.filter((_, i) => i % 4 === 3).every((alpha) => alpha === 255)).toBe(true)
    // What that took isn't left lying about: two taken, the front, and Google's.
    expect(await files(t)).toHaveLength(4)
  })

  test("with no front that's enhanced, or one that didn't work, it's made without", async () => {
    pictures()
    const alone = await piece()
    await ask(alone.t, alone.id, ["back"])
    await make(alone.t)
    expect(sent.map(({ images }) => images.length)).toEqual([1])
    pictures((n) => (n === 1 ? 400 : 200))
    const { t, id } = await piece()
    await ask(t, id, ["front", "back"])
    await make(t)
    expect(await steps(t)).toEqual({ front: "failed", back: "making" })
    await make(t)
    expect(await steps(t)).toEqual({ front: "failed", back: "made" })
    expect(sent.map(({ images }) => images.length)).toEqual([1, 1])
  })

  test("done again together, the back waits for the new front rather than taking the last", async () => {
    pictures()
    const { t, id } = await piece()
    await ask(t, id, ["front", "back"])
    await ask(t, id, ["front"])
    expect(sent).toHaveLength(0)
    await make(t)
    expect(await steps(t)).toEqual({ front: "made", back: "making" })
    await make(t)
    expect(sent.at(-1)!.images[1]).toBe(base64(shade((sent.length - 1) * 10)))
    expect(await steps(t)).toEqual({ front: "made", back: "made" })
  })

  test("the front's photo changed while it's waiting, or the piece deleted, doesn't leave it waiting", async () => {
    pictures()
    const { t, id } = await piece()
    await ask(t, id, ["front", "back"])
    await t.mutation(api.items.updateItem, { device: A, id, category: "OUTERWEAR", subcategory: "HOODIES", frontTakenImageId: await keep(t, shade(203)) })
    await make(t)
    await make(t)
    expect(await steps(t)).toEqual({ back: "made" })
    await ask(t, id, ["front", "back"])
    await t.mutation(api.items.deleteItem, { device: A, id })
    await make(t)
    expect(await t.run((ctx) => ctx.db.query("enhancements").collect())).toEqual([])
  })
})
