// Separate closets per device (convex/device.ts), AI on for every device and
// the closet from before (convex/ai.ts), and what each device can keep,
// against the real schema and functions.
import { convexTest } from "convex-test"
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import schema from "../convex/schema"
import { api, internal } from "../convex/_generated/api"
import type { Id } from "../convex/_generated/dataModel"
import { createBackup, openBackup, restoreBackup } from "../app/backup"
import { yesToAi } from "./yesToAi"

const modules = import.meta.glob("../convex/**/*.*s")
type T = ReturnType<typeof convexTest>

// Two browsers' keys, plus a third that has never been used.
const A = "A".repeat(25)
const B = "B".repeat(25)
const C = "C".repeat(25)

const photo = (n: number) => new Blob([new Uint8Array(2000).fill(n)], { type: "image/png" })
const store = (t: T, n: number) => t.run((ctx) => ctx.storage.store(photo(n)))

async function closetFor(t: T, device: string) {
  const front = await store(t, 1)
  const shirt = await t.mutation(api.items.createItem, { device, category: "SHIRTS", code: "SH-01", frontImageId: front })
  const pants = await t.mutation(api.items.createItem, { device, category: "PANTS", code: "PA-01" })
  const shoes = await t.mutation(api.items.createItem, { device, category: "SHOES", code: "SO-01" })
  const outfit = await t.mutation(api.outfits.createOutfit, { device, shirtId: shirt, pantsId: pants, shoesId: shoes, accessoryIds: [] })
  await t.mutation(api.sizing.saveBodyProfile, { device, heightCm: 180 })
  const chartImage = await store(t, 2)
  const chart = await t.mutation(api.sizing.createChart, { device, garmentType: "HOODIE", imageId: chartImage })
  return { shirt, pants, shoes, outfit, chart, front, chartImage }
}

const fileExists = (t: T, id: Id<"_storage">) => t.run(async (ctx) => (await ctx.db.system.get("_storage", id)) !== null)

// Saving an outfit starts its rating and its picture (convex/outfits.ts).
// Fake timers keep them waiting until a test runs them.
beforeEach(() => {
  vi.useFakeTimers()
})
afterEach(() => {
  vi.useRealTimers()
})


describe("each device has its own closet", () => {
  test("one device can't see or change another's", async () => {
    const t = await yesToAi(convexTest(schema, modules))
    const a = await closetFor(t, A)

    // B sees an empty closet...
    expect(await t.query(api.items.getAllItems, { device: B })).toEqual([])
    expect(await t.query(api.outfits.getAllOutfits, { device: B })).toEqual([])
    expect(await t.query(api.sizing.listCharts, { device: B })).toEqual([])
    expect(await t.query(api.sizing.getBodyProfile, { device: B })).toBeNull()
    // ...can't open A's things by id...
    expect(await t.query(api.items.getItem, { device: B, id: a.shirt })).toBeNull()
    expect(await t.query(api.outfits.getOutfit, { device: B, id: a.outfit })).toBeNull()
    // ...and can't change or delete them.
    await t.mutation(api.items.toggleFavorite, { device: B, id: a.shirt })
    await t.mutation(api.items.updateItem, { device: B, id: a.shirt, category: "HATS", name: "taken" })
    await t.mutation(api.items.showPhotoVersion, { device: B, id: a.shirt, side: "front", version: "ORIGINAL" })
    await t.mutation(api.items.setEnhancedPhoto, { device: B, id: a.shirt, side: "front", enhancedImageId: a.chartImage })
    await t.mutation(api.items.deleteItem, { device: B, id: a.shirt })
    await t.mutation(api.outfits.deleteOutfit, { device: B, id: a.outfit })
    await t.mutation(api.sizing.updateChart, { device: B, id: a.chart, label: "taken" })
    await t.mutation(api.sizing.saveChart, { device: B, id: a.chart })
    await t.mutation(api.sizing.deleteChart, { device: B, id: a.chart })
    await expect(
      t.mutation(api.outfits.createOutfit, { device: B, shirtId: a.shirt, pantsId: a.pants, shoesId: a.shoes, accessoryIds: [] })
    ).rejects.toThrow("isn't in this closet")
    // B's own profile doesn't touch A's.
    await t.mutation(api.sizing.saveBodyProfile, { device: B, heightCm: 150 })

    const shirt = await t.query(api.items.getItem, { device: A, id: a.shirt })
    expect(shirt).toMatchObject({ category: "SHIRTS", code: "SH-01" })
    expect(shirt?.name).toBeUndefined()
    expect(shirt?.favorite).toBeUndefined()
    expect(shirt?.frontImageUrl).toBeTruthy()
    expect(await t.query(api.outfits.getOutfit, { device: A, id: a.outfit })).not.toBeNull()
    const charts = await t.query(api.sizing.listCharts, { device: A })
    expect(charts).toHaveLength(1)
    expect(charts[0].label).toBeUndefined()
    expect(charts[0].saved).toBeUndefined()
    expect((await t.query(api.sizing.getBodyProfile, { device: A }))?.heightCm).toBe(180)
    expect((await t.query(api.sizing.getBodyProfile, { device: B }))?.heightCm).toBe(150)
    expect(await fileExists(t, a.front)).toBe(true)
    expect(await fileExists(t, a.chartImage)).toBe(true)
  })

  test("an outfit never shows a piece from another closet", async () => {
    const t = await yesToAi(convexTest(schema, modules))
    const a = await closetFor(t, A)
    // An outfit of B's pointing at A's piece can't be made through the API,
    // so plant one directly, as if made some other way.
    const planted = await t.run((ctx) =>
      ctx.db.insert("outfits", { owner: B, shirtId: a.shirt, accessoryIds: [a.pants], createdAt: 1 })
    )
    const outfit = await t.query(api.outfits.getOutfit, { device: B, id: planted })
    expect(outfit?.pieces).toEqual([])
    const [listed] = await t.query(api.outfits.getAllOutfits, { device: B })
    expect(listed.shirtImageUrl).toBeNull()
    expect(listed.accessoryImageUrls).toEqual([])
  })

  test("calls without a proper key are turned away", async () => {
    const t = await yesToAi(convexTest(schema, modules))
    for (const device of ["", "short", "a".repeat(25), "I".repeat(25), "A".repeat(26)]) {
      await expect(t.query(api.items.getAllItems, { device })).rejects.toThrow("key isn't valid")
    }
    await expect(t.mutation(api.items.generateUploadUrl, { device: "nope" })).rejects.toThrow("key isn't valid")
  })
})

describe("AI is on for every device", () => {
  test("any device goes straight to the work, with nothing to unlock", async () => {
    const t = await yesToAi(convexTest(schema, modules))
    const b = await closetFor(t, B)
    // What older copies of the site still ask: always yes now.
    expect(await t.query(api.ai.aiStatus, { device: B })).toEqual({ unlocked: true, configured: true })

    // What stops each one in a test is the missing API key, not a passcode.
    await expect(t.action(api.analyze.analyzeItem, { device: B, id: b.shirt })).rejects.toThrow("ANTHROPIC_API_KEY is not set")
    // An outfit's rating runs on its own, and says on the outfit what stopped it.
    await t.mutation(api.outfits.requestAnalysis, { device: B, id: b.outfit })
    const errors = vi.spyOn(console, "error").mockImplementation(() => {})
    await t.finishAllScheduledFunctions(vi.runAllTimers)
    errors.mockRestore()
    expect((await t.query(api.outfits.getOutfit, { device: B, id: b.outfit }))?.analysisError).toContain("ANTHROPIC_API_KEY is not set")
    expect(await t.action(api.sizingRead.readChart, { device: B, id: b.chart })).toMatchObject({
      ok: false,
      error: expect.stringContaining("ANTHROPIC_API_KEY"),
    })
    await expect(
      t.action(api.enhance.enhancePhoto, { device: B, image: new ArrayBuffer(8), width: 100, height: 100, backdrop: "WHITE", category: "SHIRTS" })
    ).rejects.toThrow("Photo clean-up isn't set up yet")
  })

  test("someone else's chart or piece still can't be read", async () => {
    const t = await yesToAi(convexTest(schema, modules))
    const a = await closetFor(t, A)
    await expect(t.action(api.sizingRead.readChart, { device: B, id: a.chart })).rejects.toThrow("Chart not found")
    await expect(t.action(api.analyze.analyzeItem, { device: B, id: a.shirt })).rejects.toThrow("no front photo")
    // A refused read isn't written onto the chart as an error.
    expect((await t.query(api.sizing.listCharts, { device: A }))[0].readError).toBeUndefined()
  })

  test("calls without a proper key are still turned away", async () => {
    const t = await yesToAi(convexTest(schema, modules))
    await expect(t.query(api.ai.aiStatus, { device: "nope" })).rejects.toThrow("key isn't valid")
    await expect(
      t.action(api.enhance.enhancePhoto, { device: "nope", image: new ArrayBuffer(8), width: 100, height: 100, backdrop: "WHITE", category: "SHIRTS" })
    ).rejects.toThrow("key isn't valid")
  })
})

describe("the closet from before each device had its own", () => {
  async function legacyCloset(t: T) {
    return await t.run(async (ctx) => {
      const front = await ctx.storage.store(photo(7))
      const shirt = await ctx.db.insert("items", { category: "SHIRTS", code: "SH-01", frontImageId: front, createdAt: 1 })
      await ctx.db.insert("outfits", { shirtId: shirt, accessoryIds: [], createdAt: 2 })
      await ctx.db.insert("bodyProfile", { heightCm: 175, updatedAt: 1000 })
      await ctx.db.insert("backupStatus", { lastExportedAt: 5000 })
      return { shirt }
    })
  }

  test("is invisible to everyone until it's claimed, then belongs to the device whose code was given", async () => {
    const t = await yesToAi(convexTest(schema, modules))
    const { shirt } = await legacyCloset(t)
    expect(await t.query(api.items.getAllItems, { device: A })).toEqual([])
    expect(await t.query(api.items.getItem, { device: A, id: shirt })).toBeNull()

    // Typed the way SETTINGS shows it, in any case.
    const { moved } = await t.mutation(internal.ai.claimOldCloset, { code: "aaaaa-aaaaa-aaaaa-aaaaa-aaaaa" })
    expect(moved).toBe(3) // piece, outfit, profile
    expect((await t.query(api.items.getAllItems, { device: A })).map((i) => i.code)).toEqual(["SH-01"])
    expect(await t.query(api.outfits.getAllOutfits, { device: A })).toHaveLength(1)
    expect((await t.query(api.sizing.getBodyProfile, { device: A }))?.heightCm).toBe(175)
    expect((await t.query(api.backup.backupInfo, { device: A })).lastExportedAt).toBe(5000)

    // Nobody else gets it, including when it's claimed again for another.
    expect((await t.mutation(internal.ai.claimOldCloset, { code: B })).moved).toBe(0)
    expect(await t.query(api.items.getAllItems, { device: B })).toEqual([])
  })

  test("a code that isn't one moves nothing", async () => {
    const t = await yesToAi(convexTest(schema, modules))
    await legacyCloset(t)
    for (const code of ["", "nope", "A".repeat(24), "U".repeat(25)]) {
      await expect(t.mutation(internal.ai.claimOldCloset, { code })).rejects.toThrow("isn't a recovery code")
    }
    const owners = await t.run(async (ctx) => (await ctx.db.query("items").collect()).map((i) => i.owner ?? null))
    expect(owners).toEqual([null])
  })

  test("a device's own newer measurements win over the old ones", async () => {
    const t = await yesToAi(convexTest(schema, modules))
    await legacyCloset(t)
    await t.mutation(api.sizing.saveBodyProfile, { device: A, heightCm: 190 }) // updatedAt is now, so newer
    await t.mutation(internal.ai.claimOldCloset, { code: A })
    expect((await t.query(api.sizing.getBodyProfile, { device: A }))?.heightCm).toBe(190)
    const profiles = await t.run(async (ctx) => await ctx.db.query("bodyProfile").collect())
    expect(profiles).toHaveLength(1)
  })
})

describe("what a device can keep", () => {
  test("every device keeps up to 30 size charts", async () => {
    const t = await yesToAi(convexTest(schema, modules))
    for (let i = 0; i < 30; i++) {
      await t.mutation(api.sizing.createChart, { device: B, garmentType: "HOODIE", imageId: await store(t, 3) })
    }
    const image = await store(t, 3)
    await expect(
      t.mutation(api.sizing.createChart, { device: B, garmentType: "HOODIE", imageId: image })
    ).rejects.toThrow("up to 30 size charts")
    // Another device's count is its own.
    await t.mutation(api.sizing.createChart, { device: C, garmentType: "HOODIE", imageId: image })
  })
})

describe("backups move a closet between devices", () => {
  function sourceFor(t: T, device: string) {
    return {
      tables: async () => (await t.query(api.backup.backupInfo, { device })).tables,
      page: (table: string, cursor: string | null) =>
        t.query(api.backup.exportPage, { device, table, paginationOpts: { numItems: 50, cursor } }),
      download: async (url: string) => {
        const found = await t.run(async (ctx) => {
          for (const file of await ctx.db.system.query("_storage").collect()) {
            if (url.endsWith("/api/storage/" + file.sha256)) {
              const blob = await ctx.storage.get(file._id)
              return blob ? { bytes: await blob.arrayBuffer(), type: file.contentType ?? "" } : null
            }
          }
          return null
        })
        if (!found) throw new Error("404")
        return new Blob([found.bytes], { type: found.type })
      },
    }
  }
  function targetFor(t: T, device: string) {
    return {
      upload: (blob: Blob) => t.run((ctx) => ctx.storage.store(blob)),
      restore: (args: { tables: { table: string; docs: Record<string, unknown>[] }[]; files: { from: string; to: string }[] }) =>
        t.mutation(api.backup.restoreBackup, {
          device,
          tables: args.tables,
          files: args.files.map((f) => ({ from: f.from, to: f.to as Id<"_storage"> })),
        }),
      discard: (ids: string[]) => t.mutation(api.backup.discardUploads, { device, storageIds: ids as Id<"_storage">[] }),
    }
  }

  test("a backup holds one device's closet only, and restoring it elsewhere copies it", async () => {
    const t = await yesToAi(convexTest(schema, modules))
    const a = await closetFor(t, A)
    await closetFor(t, B)
    await t.mutation(api.items.createItem, { device: B, category: "HATS", code: "HA-01" })

    const { file, counts } = await createBackup(sourceFor(t, A))
    expect(counts).toMatchObject({ pieces: 3, outfits: 1, sizeCharts: 1, measurements: true, photos: 2 })
    const opened = await openBackup(new File([file], "a.zip"))
    for (const docs of Object.values(opened.manifest.tables)) {
      for (const doc of docs) expect(doc).not.toHaveProperty("owner")
    }

    // Restoring A's backup on C gives C its own copy; A and B are untouched.
    await restoreBackup(opened, targetFor(t, C))
    const codes = async (device: string) => (await t.query(api.items.getAllItems, { device })).map((i) => i.code).sort()
    expect(await codes(C)).toEqual(["PA-01", "SH-01", "SO-01"])
    expect(await codes(A)).toEqual(["PA-01", "SH-01", "SO-01"])
    expect(await codes(B)).toEqual(["HA-01", "PA-01", "SH-01", "SO-01"])
    expect(await t.query(api.items.getItem, { device: A, id: a.shirt })).not.toBeNull()
    expect(await fileExists(t, a.front)).toBe(true)
    // C's copy has photos of its own: deleting C's shirt leaves A's photo.
    const cShirt = (await t.query(api.items.getAllItems, { device: C })).find((i) => i.code === "SH-01")!
    await t.mutation(api.items.deleteItem, { device: C, id: cShirt._id })
    expect(await fileExists(t, a.front)).toBe(true)
    // The restored outfit points at C's own pieces.
    const [cOutfit] = await t.query(api.outfits.getAllOutfits, { device: C })
    // C's shirt was just deleted: the outfit shows an empty slot, as it does
    // for any deleted piece, and its pants are C's own.
    expect(cOutfit.shirtImageUrl).toBeNull()
    expect(cOutfit.pantsId).toBeDefined()
    expect(await t.query(api.items.getItem, { device: C, id: cOutfit.pantsId! })).not.toBeNull()

    // And restoring on A replaces A's closet only.
    await restoreBackup(await openBackup(new File([file], "a.zip")), targetFor(t, A))
    expect(await codes(B)).toEqual(["HA-01", "PA-01", "SH-01", "SO-01"])
  })

  test("a device can't restore more than it could keep", async () => {
    const t = await yesToAi(convexTest(schema, modules))
    const image = await store(t, 4)
    // More charts than a device can make, as an old closet might have.
    await t.run(async (ctx) => {
      for (let i = 0; i < 31; i++) {
        await ctx.db.insert("sizeCharts", { owner: A, garmentType: "HOODIE", imageId: image, createdAt: i })
      }
    })
    const { file } = await createBackup(sourceFor(t, A))
    await expect(restoreBackup(await openBackup(new File([file], "a.zip")), targetFor(t, B))).rejects.toThrow(
      "bigger than a device can keep"
    )
    expect(await t.query(api.sizing.listCharts, { device: B })).toEqual([])
  })

  test("discarding uploads never deletes a photo another device uses", async () => {
    const t = await yesToAi(convexTest(schema, modules))
    const a = await closetFor(t, A)
    expect(await t.mutation(api.backup.discardUploads, { device: B, storageIds: [a.front] })).toBe(0)
    expect(await fileExists(t, a.front)).toBe(true)
  })
})
