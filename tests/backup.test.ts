// Backup and restore against convex-test: the real schema, the real Convex
// functions, an in-memory database and file storage. The browser half
// (app/backup.ts, app/zip.ts) runs for real too, with Convex calls wired to
// the test deployment instead of the network.
import { convexTest } from "convex-test"
import { describe, expect, test } from "vitest"
import schema from "../convex/schema"
import { api, internal } from "../convex/_generated/api"
import type { Id } from "../convex/_generated/dataModel"
import {
  BackupError,
  createBackup,
  describeCounts,
  openBackup,
  restoreBackup,
  type RestoreTarget,
} from "../app/backup"
import { makeZip, readZip } from "../app/zip"

const modules = import.meta.glob("../convex/**/*.*s")
// This test's browser key (convex/device.ts).
const DEVICE = "D".repeat(25)
type T = ReturnType<typeof convexTest>

function photo(seed: number, size = 3000, type = "image/png") {
  const bytes = new Uint8Array(size)
  for (let i = 0; i < size; i++) bytes[i] = (i * 31 + seed * 97 + (i >> 7)) & 0xff
  return new Blob([bytes], { type })
}

async function seed(t: T) {
  return await t.run(async (ctx) => {
    const now = 1_790_000_000_000
    const store = (n: number, type?: string) => ctx.storage.store(photo(n, 2000 + n * 37, type))
    const shirtFront = await store(1)
    const shirtOriginal = await store(2)
    const shirtBack = await store(3)
    const shirtTaken = await store(9, "image/jpeg")
    const pantsFront = await store(4, "image/jpeg")
    const scentFront = await store(5)
    const chartImage = await store(6, "image/jpeg")
    const goneChartImage = await store(7)
    const orphan = await store(8)

    const shirt = await ctx.db.insert("items", { owner: DEVICE,
      category: "SHIRTS", subcategory: "T-SHIRTS", code: "SH-01", name: "Navy tee",
      frontImageId: shirtFront, frontEnhancedImageId: shirtFront, frontOriginalImageId: shirtOriginal, frontTakenImageId: shirtTaken,
      backImageId: shirtBack,
      colors: [{ hex: "#1f2a44", name: "Navy" }], primaryColor: { hex: "#1f2a44", name: "Navy" },
      complementaryColors: [{ hex: "#f5f5dc", name: "Beige", tier: "EXCELLENT" }],
      favorite: true, timesWorn: 3, analyzedAt: now, createdAt: now,
    })
    const pants = await ctx.db.insert("items", { owner: DEVICE,
      category: "PANTS", subcategory: "LONG PANTS", code: "PA-01", frontImageId: pantsFront,
      material: "Denim", createdAt: now + 1,
    })
    const shoes = await ctx.db.insert("items", { owner: DEVICE,
      category: "SHOES", subcategory: "SNEAKERS", code: "SO-01", needsFlip: true, brand: "Nike", createdAt: now + 2,
    })
    const scent = await ctx.db.insert("items", { owner: DEVICE,
      category: "ACCESSORIES", subcategory: "FRAGRANCES", code: "AC-01", frontImageId: scentFront,
      fragranceNotes: { top: ["bergamot"], middle: ["iris"], base: ["oakmoss"] },
      whenToApply: { timeOfDay: ["Evening"], season: ["Fall"], temperature: [], setting: [], outfit: ["Dark / Edgy"] },
      longevity: "8-10 HOURS", projection: "MEDIUM", createdAt: now + 3,
    })
    // A piece deleted after outfits were built with it: the outfits keep
    // pointing at it, as they do in the app today.
    const gone = await ctx.db.insert("items", { owner: DEVICE, category: "OUTERWEAR", code: "OU-01", createdAt: now + 4 })
    await ctx.db.delete("items", gone)

    const hoodie = await ctx.db.insert("items", { owner: DEVICE, category: "OUTERWEAR", subcategory: "HOODIES", code: "OU-02", createdAt: now + 4 })

    const friday = await ctx.db.insert("outfits", { owner: DEVICE,
      shirtId: shirt, pantsId: pants, shoesId: shoes, hoodieId: hoodie, jacketId: gone, accessoryIds: [scent, gone],
      name: "Friday", rating: 8.5,
      ratingBreakdown: { silhouette: 8, color: 9, proportion: 8, cohesion: 9, footwearAccessories: 8 },
      strengths: ["Colour"], createdAt: now + 5,
    })
    const plain = await ctx.db.insert("outfits", { owner: DEVICE, shirtId: shirt, accessoryIds: [], createdAt: now + 6 })
    // A collection of your own, pointing at both outfits.
    await ctx.db.insert("collections", { owner: DEVICE, name: "Weekend", outfitIds: [plain, friday], createdAt: now + 9 })
    await ctx.db.insert("bodyProfile", { owner: DEVICE, heightCm: 180, weightKg: 72.57, sex: "MALE", units: "IMPERIAL", updatedAt: now })
    await ctx.db.insert("sizeCharts", { owner: DEVICE,
      garmentType: "HOODIE", brand: "Acme", imageId: chartImage, chartUnit: "IN", measurementBasis: "BODY",
      sizes: [{ label: "M", measurements: [{ name: "chest", value: 101.6, printedAs: "Chest", printedValue: 40 }] }],
      saved: true, createdAt: now + 7,
    })
    // A chart whose image has gone from storage. It can't come back without
    // one (imageId is required), so a restore leaves it out.
    await ctx.db.insert("sizeCharts", { owner: DEVICE, garmentType: "PANTS", imageId: goneChartImage, createdAt: now + 8 })
    await ctx.storage.delete(goneChartImage)
    return { shirt, orphan }
  })
}

async function sha(blob: Blob) {
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", await blob.arrayBuffer()))
  return Array.from(digest, (b) => b.toString(16).padStart(2, "0")).join("").slice(0, 16)
}

/**
 * The whole closet with every id replaced by what it stands for: a photo by
 * its contents (and type), a piece by its code. Two closets that read the
 * same here are the same closet.
 */
async function snapshot(t: T) {
  return await t.run(async (ctx) => {
    const fileOf = async (id: Id<"_storage"> | undefined) => {
      if (!id) return undefined
      const blob = await ctx.storage.get(id)
      const meta = await ctx.db.system.get("_storage", id)
      return blob && meta ? `${await sha(blob)}:${meta.contentType ?? "?"}:${meta.size}` : "GONE"
    }
    const strip = <D extends Record<string, unknown>>(doc: D) => {
      const { _id, _creationTime, ...rest } = doc
      void _id
      void _creationTime
      return rest
    }
    const items = await ctx.db.query("items").collect()
    const code = new Map<string, string>(items.map((i) => [i._id, i.code]))
    const pieceOf = (id: string | undefined) => (id === undefined ? undefined : (code.get(id) ?? "DANGLING"))
    return {
      items: await Promise.all(
        items.map(async (i) => ({
          ...strip(i),
          frontImageId: await fileOf(i.frontImageId),
          backImageId: await fileOf(i.backImageId),
          frontOriginalImageId: await fileOf(i.frontOriginalImageId),
          frontEnhancedImageId: await fileOf(i.frontEnhancedImageId),
          backOriginalImageId: await fileOf(i.backOriginalImageId),
          backEnhancedImageId: await fileOf(i.backEnhancedImageId),
          frontTakenImageId: await fileOf(i.frontTakenImageId),
          shownIsEnhanced: i.frontImageId !== undefined && i.frontImageId === i.frontEnhancedImageId,
        }))
      ),
      outfits: (await ctx.db.query("outfits").collect()).map((o) => ({
        ...strip(o),
        shirtId: pieceOf(o.shirtId), pantsId: pieceOf(o.pantsId), shoesId: pieceOf(o.shoesId),
        hoodieId: pieceOf(o.hoodieId), jacketId: pieceOf(o.jacketId), accessoryIds: o.accessoryIds.map(pieceOf),
      })),
      collections: await Promise.all(
        (await ctx.db.query("collections").collect()).map(async (c) => ({
          ...strip(c),
          outfitIds: await Promise.all(c.outfitIds.map(async (id: Id<"outfits">) => {
            const outfit = await ctx.db.get(id)
            return outfit ? (outfit.name ?? `made ${outfit.createdAt}`) : "DANGLING"
          })),
        }))
      ),
      bodyProfile: (await ctx.db.query("bodyProfile").collect()).map(strip),
      sizeCharts: await Promise.all(
        (await ctx.db.query("sizeCharts").collect()).map(async (c) => ({ ...strip(c), imageId: await fileOf(c.imageId) }))
      ),
      files: (await ctx.db.system.query("_storage").collect()).length,
    }
  })
}

// Convex calls wired to the test deployment, as SETTINGS wires them to the real one.
function sourceFor(t: T, pageSize = 2) {
  return {
    tables: async () => (await t.query(api.backup.backupInfo, { device: DEVICE })).tables,
    page: (table: string, cursor: string | null) =>
      t.query(api.backup.exportPage, { device: DEVICE, table, paginationOpts: { numItems: pageSize, cursor } }),
    download: async (url: string) => {
      // t.run can only hand back Convex values, so the file comes out as bytes.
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

function targetFor(t: T, overrides: Partial<RestoreTarget> = {}): RestoreTarget & { uploaded: string[] } {
  const uploaded: string[] = []
  return {
    uploaded,
    upload: async (blob) => {
      const id = await t.run((ctx) => ctx.storage.store(blob))
      uploaded.push(id)
      return id
    },
    restore: (args) =>
      t.mutation(api.backup.restoreBackup, { device: DEVICE,
        tables: args.tables,
        files: args.files.map((f) => ({ from: f.from, to: f.to as Id<"_storage"> })),
      }),
    discard: (ids) => t.mutation(api.backup.discardUploads, { device: DEVICE, storageIds: ids as Id<"_storage">[] }),
    ...overrides,
  }
}

const asFile = (blob: Blob, name = "backup.zip") => new File([blob], name, { type: blob.type })

describe("backup and restore", () => {
  test("a backup restores the closet exactly, over a closet that has since changed", async () => {
    const t = convexTest(schema, modules)
    const { shirt, orphan } = await seed(t)
    const before = await snapshot(t)

    const steps: string[] = []
    const { file, counts } = await createBackup(sourceFor(t), (p) => steps.push(p.step))
    expect(file.name).toMatch(/^wardrober-backup-\d{4}-\d{2}-\d{2}\.zip$/)
    expect(counts).toEqual({ pieces: 5, outfits: 2, sizeCharts: 2, measurements: true, photos: 7 })
    expect(describeCounts(counts)).toBe("5 PIECES · 2 OUTFITS · 2 SIZE CHARTS · MEASUREMENTS · 7 PHOTOS")
    expect(steps[0]).toBe("reading")
    expect(steps.at(-1)).toBe("packing")

    // The file itself: one backup.json and one entry per photo, each listed.
    const entries = await readZip(file)
    expect([...entries.keys()].filter((n) => n.startsWith("photos/")).length).toBe(7)
    const manifest = JSON.parse(await (await entries.get("backup.json")!.read()).text())
    expect(manifest.app).toBe("wardrober")
    expect(manifest.missingPhotos).toHaveLength(1)
    expect(Object.keys(manifest.tables)).toEqual(["items", "outfits", "wears", "collections", "bodyProfile", "sizeCharts", "posts"])
    for (const p of Object.values(manifest.photos) as { path: string }[]) expect(entries.has(p.path)).toBe(true)

    // Change everything after the backup: delete a piece, add one, edit the
    // profile, delete the chart, add an outfit.
    // Deletions go through the app's own mutations, which take the photos
    // with them, as they would in use.
    await t.mutation(api.items.deleteItem, { device: DEVICE, id: shirt })
    await t.mutation(api.deleted.empty, { device: DEVICE })
    const charts = await t.run(async (ctx) => (await ctx.db.query("sizeCharts").collect()).map((c) => c._id))
    await t.mutation(api.sizing.deleteChart, { device: DEVICE, id: charts[0] })
    await t.run(async (ctx) => {
      await ctx.db.delete("sizeCharts", charts[1]) // its image was already gone
      await ctx.db.insert("items", { owner: DEVICE, category: "HATS", code: "HA-01", createdAt: 1, frontImageId: await ctx.storage.store(photo(99)) })
      const profile = (await ctx.db.query("bodyProfile").first())!
      await ctx.db.patch("bodyProfile", profile._id, { heightCm: 150 })
      await ctx.db.insert("outfits", { owner: DEVICE, accessoryIds: [], createdAt: 2, name: "new" })
    })
    expect(await snapshot(t)).not.toEqual(before)

    const opened = await openBackup(asFile(file))
    const target = targetFor(t)
    const result = await restoreBackup(opened, target)
    expect(result.restored).toEqual([
      { table: "items", count: 5 },
      { table: "outfits", count: 2 },
      { table: "wears", count: 0 },
      { table: "collections", count: 1 },
      { table: "bodyProfile", count: 1 },
      { table: "sizeCharts", count: 1 },
      { table: "posts", count: 0 },
    ])
    expect(result.skipped).toBe(1) // the chart whose image was already gone
    expect(result.droppedLinks).toBe(2) // the deleted piece, as jacket and as accessory

    const after = await snapshot(t)
    const expected = structuredClone(before)
    expected.outfits[0].jacketId = undefined
    expected.outfits[0].accessoryIds = ["AC-01"]
    expected.sizeCharts = expected.sizeCharts.filter((c) => c.imageId !== "GONE")
    expect({ ...after, files: 0 }).toEqual({ ...expected, files: 0 })

    // Storage holds the restored photos, the unrelated file, and nothing else:
    // the old photos and the hat added after the backup are gone.
    const stored = await t.run(async (ctx) => (await ctx.db.system.query("_storage").collect()).map((f) => f._id))
    expect(stored).toContain(orphan)
    expect(stored.length).toBe(7 + 1)
    expect(target.uploaded.every((id) => stored.includes(id as Id<"_storage">))).toBe(true)

    // The shown photo still is the cleaned-up one, sharing its file, as before.
    expect(after.items[0].shownIsEnhanced).toBe(true)
  })

  test("restoring keeps lists in their original order and the last-backed-up date", async () => {
    const t = convexTest(schema, modules)
    await seed(t)
    await t.mutation(api.backup.recordExport, { device: DEVICE })
    const { lastExportedAt } = await t.query(api.backup.backupInfo, { device: DEVICE })
    expect(typeof lastExportedAt).toBe("number")
    const { file } = await createBackup(sourceFor(t, 1))
    await restoreBackup(await openBackup(asFile(file)), targetFor(t))
    const codes = await t.run(async (ctx) => (await ctx.db.query("items").collect()).map((i) => i.code))
    expect(codes).toEqual(["SH-01", "PA-01", "SO-01", "AC-01", "OU-02"])
    expect((await t.query(api.backup.backupInfo, { device: DEVICE })).lastExportedAt).toBe(lastExportedAt)
  })

  test("a restore that fails part-way changes nothing and removes its uploads", async () => {
    const t = convexTest(schema, modules)
    await seed(t)
    const { file } = await createBackup(sourceFor(t))
    const opened = await openBackup(asFile(file))
    // A document that doesn't fit the schema, deep in the list.
    opened.manifest.tables.outfits[1].rating = "ten out of ten"
    await t.run(async (ctx) => {
      await ctx.db.insert("items", { owner: DEVICE, category: "HATS", code: "HA-01", createdAt: 1 })
    })
    const before = await snapshot(t)
    const target = targetFor(t)
    await expect(restoreBackup(opened, target)).rejects.toThrow()
    expect(target.uploaded.length).toBe(7)
    // Everything as it was, and the uploads gone again.
    expect(await snapshot(t)).toEqual(before)
  })

  test("an upload that fails part-way leaves nothing behind", async () => {
    const t = convexTest(schema, modules)
    await seed(t)
    const { file } = await createBackup(sourceFor(t))
    const before = await snapshot(t)
    let calls = 0
    const base = targetFor(t)
    const target = targetFor(t, {
      upload: async (blob) => {
        if (++calls === 4) throw new Error("network down")
        return await base.upload(blob)
      },
    })
    await expect(restoreBackup(await openBackup(asFile(file)), target)).rejects.toThrow("network down")
    expect(await snapshot(t)).toEqual(before)
  })

  test("an outfit's picture comes back with it; the work it was waiting on doesn't", async () => {
    const t = convexTest(schema, modules)
    await seed(t)
    // An outfit with its picture, and with a rating and a new picture both
    // still to come, as just after saving it.
    const picture = await t.run(async (ctx) => {
      const lookImageId = await ctx.storage.store(photo(42))
      const outfit = (await ctx.db.query("outfits").first())!
      const job = await ctx.scheduler.runAfter(60_000, internal.look.makeLook, { id: outfit._id })
      await ctx.db.patch("outfits", outfit._id, { lookImageId, lookJob: job, analysisJob: job, lookError: "Old news." })
      return await sha(await ctx.storage.get(lookImageId) as Blob)
    })
    const { file } = await createBackup(sourceFor(t))
    const manifest = JSON.parse(await (await (await readZip(file)).get("backup.json")!.read()).text())
    const backedUp = manifest.tables.outfits.find((o: { lookImageId?: string }) => o.lookImageId)
    expect(backedUp.lookJob).toBeUndefined()
    expect(backedUp.analysisJob).toBeUndefined()

    const result = await restoreBackup(await openBackup(asFile(file)), targetFor(t))
    expect(result.droppedLinks).toBe(2) // the deleted piece, as before; nothing for the jobs
    const restored = await t.run(async (ctx) => {
      const outfit = (await ctx.db.query("outfits").collect()).find((o) => o.lookImageId)!
      return {
        picture: await sha((await ctx.storage.get(outfit.lookImageId!))!),
        lookJob: outfit.lookJob ?? null,
        analysisJob: outfit.analysisJob ?? null,
        lookError: outfit.lookError ?? null,
      }
    })
    expect(restored).toEqual({ picture, lookJob: null, analysisJob: null, lookError: "Old news." })
  })

  test("discarding uploads never deletes a photo that's in use", async () => {
    const t = convexTest(schema, modules)
    await seed(t)
    const inUse = await t.run(async (ctx) => (await ctx.db.query("items").first())!.frontImageId!)
    const spare = await t.run((ctx) => ctx.storage.store(photo(42)))
    expect(await t.mutation(api.backup.discardUploads, { device: DEVICE, storageIds: [inUse, spare, spare] })).toBe(1)
    const left = await t.run(async (ctx) => [await ctx.db.system.get("_storage", inUse), await ctx.db.system.get("_storage", spare)])
    expect(left[0]).not.toBeNull()
    expect(left[1]).toBeNull()
  })

  test("the server turns away tables it doesn't know, and leaves out unknown fields", async () => {
    const t = convexTest(schema, modules)
    await expect(
      t.mutation(api.backup.restoreBackup, { device: DEVICE, tables: [{ table: "users", docs: [] }], files: [] })
    ).rejects.toThrow(/"users" table/)
    await expect(
      t.mutation(api.backup.restoreBackup, { device: DEVICE, tables: [{ table: "backupStatus", docs: [] }], files: [] })
    ).rejects.toThrow(/"backupStatus" table/)
    const result = await t.mutation(api.backup.restoreBackup, { device: DEVICE,
      tables: [{ table: "items", docs: [{ _id: "old", _creationTime: 1, category: "HATS", code: "HA-09", createdAt: 1, retiredField: "x" }] }],
      files: [],
    })
    expect(result.restored[0]).toEqual({ table: "items", count: 1 })
    const item = await t.run(async (ctx) => await ctx.db.query("items").first())
    expect(item).toMatchObject({ code: "HA-09" })
    expect(item).not.toHaveProperty("retiredField")
    await expect(t.query(api.backup.exportPage, { device: DEVICE, table: "backupStatus", paginationOpts: { numItems: 5, cursor: null } })).rejects.toThrow()
  })

  test("current counts for the restore summary", async () => {
    const t = convexTest(schema, modules)
    await seed(t)
    const counts = await t.query(api.backup.currentCounts, { device: DEVICE })
    expect(counts).toEqual([
      { table: "items", count: 5, more: false, photos: 6 },
      { table: "outfits", count: 2, more: false, photos: 0 },
      { table: "wears", count: 0, more: false, photos: 0 },
      { table: "collections", count: 1, more: false, photos: 0 },
      { table: "bodyProfile", count: 1, more: false, photos: 0 },
      { table: "sizeCharts", count: 2, more: false, photos: 2 },
      { table: "posts", count: 0, more: false, photos: 0 },
    ])
  })
})

describe("files that aren't good backups", () => {
  test("are turned away with a reason, before anything changes", async () => {
    const t = convexTest(schema, modules)
    await seed(t)
    const { file } = await createBackup(sourceFor(t))
    const bytes = new Uint8Array(await file.arrayBuffer())
    const reason = async (blob: Blob) => {
      try {
        await openBackup(asFile(blob))
        return "OPENED"
      } catch (error) {
        return error instanceof BackupError ? error.message : `OTHER: ${error}`
      }
    }
    // Not a zip at all.
    expect(await reason(new Blob(["hello"]))).toBe("That file isn't a Wardrober backup.")
    // Cut short in transit.
    expect(await reason(new Blob([bytes.slice(0, bytes.length - 5000)]))).toMatch(/Wardrober backup|damaged/)
    // One byte of one photo changed.
    const flipped = bytes.slice()
    flipped[2000] ^= 0xff
    expect(await reason(new Blob([flipped]))).toBe("This backup looks damaged.")
    // Some other app's zip, and a zip from a future version of this one.
    const zipOf = (json: unknown) => makeZip([{ name: "backup.json", data: new Blob([JSON.stringify(json)]) }])
    expect(await reason(await zipOf({ app: "finance-app", version: 1 }))).toBe("That file isn't a Wardrober backup.")
    expect(await reason(await zipOf({ app: "wardrober", version: 2 }))).toBe("This backup is from a newer version of the app.")
    expect(await reason(await zipOf({ app: "wardrober", version: 1, exportedAt: "2026-01-01T00:00:00Z", tables: { items: [{ code: "x" }] }, photos: {} }))).toBe("This backup looks damaged.")
    // A photo path trying to point outside the backup.
    expect(
      await reason(await zipOf({ app: "wardrober", version: 1, exportedAt: "2026-01-01T00:00:00Z", tables: {}, photos: { a: { path: "../evil.png", size: 1, sha256: "x" } } }))
    ).toBe("This backup looks damaged.")
  })

  test("a backup unzipped and zipped up again still opens", async () => {
    const t = convexTest(schema, modules)
    await seed(t)
    const { file } = await createBackup(sourceFor(t))
    const entries = await readZip(file)
    const rezipped = await makeZip(
      await Promise.all(
        [...entries.values()].map(async (e) => ({ name: `wardrober-backup/${e.name}`, data: await e.read() }))
      )
    )
    const opened = await openBackup(asFile(rezipped))
    expect(opened.photos.size).toBe(7)
  })
})
