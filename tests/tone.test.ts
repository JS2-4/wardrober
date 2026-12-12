// @vitest-environment node
// The closet's COLOR sort by photo (lightness in convex/lookImages.ts,
// convex/tone.ts, measureTones in convex/items.ts): how light a piece's own
// pixels read, measured once per tile photo. The sort itself is checked in
// the browser.
import { readFileSync } from "node:fs"
import { convexTest } from "convex-test"
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import schema from "../convex/schema"
import { api } from "../convex/_generated/api"
import { lightness } from "../convex/lookImages"

const modules = import.meta.glob("../convex/**/*.*s")
const A = "A".repeat(25)

// A 4x4 picture: one colour, with `clear` pixels see-through.
function picture(rgb: [number, number, number], clear = 0) {
  const data = new Uint8Array(4 * 4 * 4)
  for (let i = 0; i < 16; i++) data.set([...rgb, i < clear ? 0 : 255], i * 4)
  return { width: 4, height: 4, data }
}

describe("how light a piece reads", () => {
  test("white is 100, black 0, mid grey about half, as the eye sees it", () => {
    expect(lightness(picture([255, 255, 255]))).toBe(100)
    expect(lightness(picture([0, 0, 0]))).toBe(0)
    expect(lightness(picture([119, 119, 119]))).toBeCloseTo(50, 0)
    // Navy reads darker than a mid grey, though its blue channel is high.
    expect(lightness(picture([31, 42, 68]))!).toBeLessThan(20)
  })

  test("only the piece counts, not the see-through background around it", () => {
    expect(lightness(picture([0, 0, 0], 12))).toBe(0)
    expect(lightness(picture([0, 0, 0], 16))).toBeNull()
  })
})

describe("measuring the closet's photos", () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  const store = (t: ReturnType<typeof convexTest>, name: string) =>
    t.run((ctx) => ctx.storage.store(new Blob([readFileSync(`tests/fixtures/${name}`)], { type: "image/png" })))

  test("each tile photo is measured once, and again when the tile shows another", async () => {
    const t = convexTest(schema, modules)
    const tee = await store(t, "tee.png")
    const hat = await store(t, "hat.png")
    const id = await t.run((ctx) =>
      ctx.db.insert("items", { owner: A, category: "SHIRTS", code: "SH-01", frontImageId: tee, backImageId: hat, createdAt: 1 })
    )
    const noPhoto = await t.run((ctx) => ctx.db.insert("items", { owner: A, category: "PANTS", code: "PT-01", createdAt: 2 }))

    expect(await t.mutation(api.items.measureTones, { device: A })).toBe(1)
    await t.finishAllScheduledFunctions(vi.runAllTimers)
    const measured = await t.run((ctx) => ctx.db.get(id))
    expect(measured?.toneOf).toBe(tee)
    expect(measured?.tone).toBeGreaterThan(0)
    expect(measured?.tone).toBeLessThan(40) // a dark tee
    expect((await t.run((ctx) => ctx.db.get(noPhoto)))?.tone).toBeUndefined()

    // Nothing new to measure, until the back goes first.
    expect(await t.mutation(api.items.measureTones, { device: A })).toBe(0)
    await t.run((ctx) => ctx.db.patch(id, { backFirst: true }))
    expect(await t.mutation(api.items.measureTones, { device: A })).toBe(1)
    await t.finishAllScheduledFunctions(vi.runAllTimers)
    expect((await t.run((ctx) => ctx.db.get(id)))?.toneOf).toBe(hat)
    // Only this device's pieces.
    expect(await t.mutation(api.items.measureTones, { device: "B".repeat(25) })).toBe(0)
  })

  test("a photo that isn't a PNG is marked measured, without a tone", async () => {
    const t = convexTest(schema, modules)
    const jpeg = await t.run((ctx) => ctx.storage.store(new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0, 1, 2])], { type: "image/jpeg" })))
    const id = await t.run((ctx) => ctx.db.insert("items", { owner: A, category: "SHIRTS", code: "SH-01", frontImageId: jpeg, createdAt: 1 }))
    await t.mutation(api.items.measureTones, { device: A })
    await t.finishAllScheduledFunctions(vi.runAllTimers)
    const item = await t.run((ctx) => ctx.db.get(id))
    expect(item?.toneOf).toBe(jpeg)
    expect(item?.tone).toBeUndefined()
    expect(await t.mutation(api.items.measureTones, { device: A })).toBe(0)
  })
})
