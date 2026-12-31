// @vitest-environment node
// Whose each stored photo is (convex/files.ts): nobody can put a photo that
// isn't their own new upload on something of theirs, so nobody can delete,
// show or keep someone else's by its id. And what's typed is kept to a
// length (convex/clip.ts).
import { convexTest } from "convex-test"
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import schema from "../convex/schema"
import { api } from "../convex/_generated/api"
import type { Id } from "../convex/_generated/dataModel"
import { LARGEST_UPLOAD, NOT_YOUR_UPLOAD, UPLOAD_FRESH_MS } from "../convex/files"
import { LONGEST } from "../convex/clip"

const modules = import.meta.glob("../convex/**/*.*s")
type T = ReturnType<typeof convexTest>

const VICTIM = "A".repeat(25)
const THIEF = "B".repeat(25)

const store = (t: T, type = "image/png", bytes = 100) =>
  t.run((ctx) => ctx.storage.store(new Blob([new Uint8Array(bytes)], type ? { type } : undefined)))
const exists = (t: T, id: Id<"_storage">) => t.run(async (ctx) => (await ctx.db.system.get("_storage", id)) !== null)
const claims = (t: T) => t.run(async (ctx) => (await ctx.db.query("fileOwners").collect()).map(({ file, owner }) => ({ file, owner })))

const shirt = { category: "SHIRTS", code: "SH-01" }

beforeEach(() => {
  vi.useFakeTimers({ now: Date.parse("2026-12-28T12:00:00Z") })
})
afterEach(() => {
  vi.useRealTimers()
})

describe("someone else's photo", () => {
  async function victim(t: T) {
    const photo = await store(t)
    const id = await t.mutation(api.items.createItem, { device: VICTIM, ...shirt, frontImageId: photo })
    return { photo, id }
  }

  test("can't go on a new piece, in any of its places", async () => {
    const t = convexTest(schema, modules)
    const { photo } = await victim(t)
    for (const place of [
      "frontImageId",
      "backImageId",
      "frontOriginalImageId",
      "frontEnhancedImageId",
      "backOriginalImageId",
      "backEnhancedImageId",
      "frontTakenImageId",
      "backTakenImageId",
    ]) {
      await expect(t.mutation(api.items.createItem, { device: THIEF, ...shirt, [place]: photo })).rejects.toThrow(NOT_YOUR_UPLOAD)
    }
    expect(await t.query(api.items.getAllItems, { device: THIEF })).toEqual([])
    expect(await exists(t, photo)).toBe(true)
  })

  test("can't replace a photo, be a clean-up, a size chart, a selfie or part of a restore", async () => {
    const t = convexTest(schema, modules)
    const { photo } = await victim(t)
    const own = await store(t)
    const id = await t.mutation(api.items.createItem, { device: THIEF, ...shirt, frontImageId: own })
    await expect(t.mutation(api.items.updateItem, { device: THIEF, id, category: "SHIRTS", frontImageId: photo })).rejects.toThrow(NOT_YOUR_UPLOAD)
    await expect(
      t.mutation(api.items.updateItem, { device: THIEF, id, category: "SHIRTS", frontImageId: await store(t), frontOriginalImageId: photo })
    ).rejects.toThrow(NOT_YOUR_UPLOAD)
    await expect(t.mutation(api.items.setEnhancedPhoto, { device: THIEF, id, side: "front", enhancedImageId: photo })).rejects.toThrow(NOT_YOUR_UPLOAD)
    await expect(t.mutation(api.sizing.createChart, { device: THIEF, garmentType: "HOODIE", imageId: photo })).rejects.toThrow(NOT_YOUR_UPLOAD)
    const outfit = await t.run((ctx) =>
      ctx.db.insert("outfits", { owner: THIEF, shirtId: id, accessoryIds: [], createdAt: 1 } as never)
    )
    await t.run((ctx) => ctx.db.insert("wears", { owner: THIEF, outfitId: outfit as Id<"outfits">, day: "2026-12-28", at: 1 }))
    expect(
      await t.mutation(api.wears.setWearSelfie, { device: THIEF, id: outfit as Id<"outfits">, day: "2026-12-28", selfie: photo })
    ).toMatch(/can't be used/)
    await expect(
      t.mutation(api.backup.restoreBackup, {
        device: THIEF,
        tables: [{ table: "items", docs: [{ _id: "x", _creationTime: 1, ...shirt, createdAt: 1, frontImageId: "old" }] }],
        files: [{ from: "old", to: photo }],
      })
    ).rejects.toThrow(/gone missing/)
    expect(await t.mutation(api.backup.discardUploads, { device: THIEF, storageIds: [photo] })).toBe(0)
    // The thief's own piece is as it was, and the photo's still there.
    expect(await t.run(async (ctx) => (await ctx.db.get(id))!.frontImageId)).toBe(own)
    await t.mutation(api.items.deleteItem, { device: THIEF, id })
    expect(await exists(t, photo)).toBe(true)
  })

  test("nor one from before photos had owners, claimed or not", async () => {
    const t = convexTest(schema, modules)
    const photo = await store(t)
    await t.run((ctx) => ctx.db.insert("items", { owner: VICTIM, ...shirt, frontImageId: photo, createdAt: 1 } as never))
    vi.advanceTimersByTime(UPLOAD_FRESH_MS + 1)
    await expect(t.mutation(api.items.createItem, { device: THIEF, ...shirt, frontImageId: photo })).rejects.toThrow(NOT_YOUR_UPLOAD)
    expect(await t.mutation(api.backup.discardUploads, { device: THIEF, storageIds: [photo] })).toBe(0)
    expect(await exists(t, photo)).toBe(true)
  })
})

describe("a closet's own photos", () => {
  test("are claimed as they're used, and let go with the piece", async () => {
    const t = convexTest(schema, modules)
    const [shown, original] = [await store(t), await store(t)]
    const id = await t.mutation(api.items.createItem, {
      device: VICTIM,
      ...shirt,
      frontImageId: shown,
      frontEnhancedImageId: shown,
      frontOriginalImageId: original,
    })
    expect(await claims(t)).toEqual([
      { file: shown, owner: VICTIM },
      { file: original, owner: VICTIM },
    ])
    await t.mutation(api.items.deleteItem, { device: VICTIM, id })
    // Once it's gone from RECENTLY DELETED (tests/deleted.test.ts).
    expect((await claims(t)).length).toBe(2)
    await t.mutation(api.deleted.empty, { device: VICTIM })
    expect(await claims(t)).toEqual([])
    expect([await exists(t, shown), await exists(t, original)]).toEqual([false, false])
  })

  test("a piece from before photos had owners can still be edited, cleaned up and deleted", async () => {
    const t = convexTest(schema, modules)
    const old = await store(t)
    const id = await t.run((ctx) => ctx.db.insert("items", { owner: VICTIM, ...shirt, frontImageId: old, createdAt: 1 } as never)) as Id<"items">
    vi.advanceTimersByTime(30 * 24 * 60 * 60 * 1000)
    // Saved without a new photo, however the page says so.
    await t.mutation(api.items.updateItem, { device: VICTIM, id, category: "SHIRTS", name: "Tee" })
    await t.mutation(api.items.updateItem, { device: VICTIM, id, category: "SHIRTS", name: "Tee", frontImageId: old })
    expect(await exists(t, old)).toBe(true)
    // Cleaned up: a new upload, with the old one its original.
    const enhanced = await store(t)
    await t.mutation(api.items.setEnhancedPhoto, { device: VICTIM, id, side: "front", enhancedImageId: enhanced })
    await t.mutation(api.items.showPhotoVersion, { device: VICTIM, id, side: "front", version: "ORIGINAL" })
    expect(await t.run(async (ctx) => (await ctx.db.get(id))!.frontImageId)).toBe(old)
    // A new photo takes both away.
    const fresh = await store(t)
    await t.mutation(api.items.updateItem, { device: VICTIM, id, category: "SHIRTS", frontImageId: fresh })
    expect([await exists(t, old), await exists(t, enhanced), await exists(t, fresh)]).toEqual([false, false, true])
    expect(await claims(t)).toEqual([{ file: fresh, owner: VICTIM }])
    await t.mutation(api.items.deleteItem, { device: VICTIM, id })
    await t.mutation(api.deleted.empty, { device: VICTIM })
    expect(await claims(t)).toEqual([])
  })

  test("the same clean-up said twice changes nothing", async () => {
    const t = convexTest(schema, modules)
    const id = await t.mutation(api.items.createItem, { device: VICTIM, ...shirt, frontImageId: await store(t) })
    const enhanced = await store(t)
    await t.mutation(api.items.setEnhancedPhoto, { device: VICTIM, id, side: "front", enhancedImageId: enhanced })
    await t.mutation(api.items.setEnhancedPhoto, { device: VICTIM, id, side: "front", enhancedImageId: enhanced })
    expect(await exists(t, enhanced)).toBe(true)
  })

  test("only pictures, and not enormous ones", async () => {
    const t = convexTest(schema, modules)
    for (const file of [await store(t, "text/html"), await store(t, ""), await store(t, "image/png", LARGEST_UPLOAD + 1)]) {
      await expect(t.mutation(api.items.createItem, { device: VICTIM, ...shirt, frontImageId: file })).rejects.toThrow(NOT_YOUR_UPLOAD)
    }
  })

  test("a restore's photos can be of no particular type, but not a web page", async () => {
    const t = convexTest(schema, modules)
    const restore = (to: Id<"_storage">) =>
      t.mutation(api.backup.restoreBackup, {
        device: VICTIM,
        tables: [{ table: "items", docs: [{ _id: "x", _creationTime: 1, ...shirt, createdAt: 1, frontImageId: "old" }] }],
        files: [{ from: "old", to }],
      })
    const file = await store(t, "application/octet-stream")
    await restore(file)
    expect(await claims(t)).toEqual([{ file, owner: VICTIM }])
    await expect(restore(await store(t, "text/html"))).rejects.toThrow()
    // Restored over, the first one's photo and claim go.
    const next = await store(t)
    await restore(next)
    expect(await claims(t)).toEqual([{ file: next, owner: VICTIM }])
    expect(await exists(t, file)).toBe(false)
  })
})

describe("what's typed", () => {
  const long = "x".repeat(100_000)

  test("is kept to a length on a piece, new or edited", async () => {
    const t = convexTest(schema, modules)
    const id = await t.mutation(api.items.createItem, { device: VICTIM, category: long, code: long, name: long, materialHint: long, itemValue: long })
    const made = (await t.run((ctx) => ctx.db.get(id)))!
    expect([made.category.length, made.code.length, made.name!.length, made.materialHint!.length, made.itemValue!.length]).toEqual([
      LONGEST.kind,
      LONGEST.kind,
      LONGEST.name,
      LONGEST.hint,
      LONGEST.price,
    ])
    await t.mutation(api.items.updateItem, {
      device: VICTIM,
      id,
      category: "SHIRTS",
      name: "Box tee",
      brand: long,
      size: long,
      colors: Array.from({ length: 500 }, () => ({ hex: "#000000", name: long })),
      fragranceNotes: { top: Array.from({ length: 500 }, () => long), middle: [], base: ["Cedar"] },
    })
    const edited = (await t.run((ctx) => ctx.db.get(id)))!
    expect(edited).toMatchObject({ name: "Box tee", fragranceNotes: { base: ["Cedar"] } })
    expect(JSON.stringify(edited).length).toBeLessThan(5000)
  })

  test("and in a restored backup", async () => {
    const t = convexTest(schema, modules)
    await t.mutation(api.backup.restoreBackup, {
      device: VICTIM,
      tables: [{ table: "items", docs: [{ _id: "x", _creationTime: 1, ...shirt, createdAt: 1, name: "Tee", materialHint: long }] }],
      files: [],
    })
    const [piece] = await t.query(api.items.getAllItems, { device: VICTIM })
    expect(piece.name).toBe("Tee")
    expect(piece.materialHint!.length).toBe(4000)
  })
})
