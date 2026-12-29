// The sample closet (convex/sample.ts): published from a closet by its
// recovery code, offered to an empty closet, loaded as a copy that shares
// the sample's files, and those files never deleted with anything.
import { convexTest } from "convex-test"
import { describe, expect, test } from "vitest"
import schema from "../convex/schema"
import { api, internal } from "../convex/_generated/api"
import type { Id } from "../convex/_generated/dataModel"

const modules = import.meta.glob("../convex/**/*.*s")
type T = ReturnType<typeof convexTest>

const A = "A".repeat(25)
const B = "B".repeat(25)
const C = "C".repeat(25)
const codeOf = (key: string) => key.toLowerCase().replace(/(.{5})(?=.)/g, "$1-")

const file = (t: T, n: number) => t.run((ctx) => ctx.storage.store(new Blob([new Uint8Array(64).fill(n)], { type: "image/png" })))
const exists = (t: T, id: Id<"_storage">) => t.run(async (ctx) => (await ctx.db.system.get("_storage", id)) !== null)

// A's closet: a shirt with a cleaned-up photo, pants, shoes, and an outfit
// of them with a picture, worn and with an old error.
async function closet(t: T, owner = A) {
  const front = await file(t, 1)
  const original = await file(t, 2)
  const back = await file(t, 3)
  const look = await file(t, 4)
  // 99 wears: more than any made-up count (0 to 24, convex/demoNumbers.ts),
  // so a copy can't keep the owner's by chance and still pass for made up.
  const insert = (fields: Record<string, unknown>) =>
    t.run((ctx) => ctx.db.insert("items", { owner, createdAt: 1, timesWorn: 99, ...fields } as never))
  const shirt = await insert({ category: "SHIRTS", subcategory: "T-SHIRTS", code: "SH-01", name: "White Tee", frontImageId: front, frontOriginalImageId: original, frontEnhancedImageId: front, backImageId: back, favorite: true, itemValue: "$437", size: "M", condition: "GOOD" })
  const pants = await insert({ category: "PANTS", subcategory: "LONG PANTS", code: "PT-01", frontImageId: await file(t, 5) })
  const shoes = await insert({ category: "SHOES", subcategory: "SNEAKERS", code: "SN-01", frontImageId: await file(t, 6) })
  const outfit = await t.run((ctx) =>
    ctx.db.insert("outfits", {
      owner,
      shirtId: shirt,
      pantsId: pants,
      shoesId: shoes,
      accessoryIds: [],
      createdAt: 2,
      name: "Easy Sunday",
      rating: 7.5,
      lookImageId: look,
      lookVersion: 12,
      timesWorn: 4,
      lastWornAt: 5,
      analysisError: "an old error",
    })
  )
  return { shirt, pants, shoes, outfit, files: { front, original, back, look } }
}

describe("the sample closet", () => {
  test("isn't there until it's published, and then is offered", async () => {
    const t = convexTest(schema, modules)
    expect(await t.query(api.sample.sampleInfo, { device: B })).toBeNull()
    await expect(t.mutation(api.sample.loadSample, { device: B })).rejects.toThrow("There's no sample closet to load yet")
    await closet(t)
    expect(await t.mutation(internal.sample.publish, { code: codeOf(A) })).toEqual({
      pieces: 3,
      outfits: 1,
      sinceLast: { added: ["White Tee", "PT-01", "SN-01"], removed: [], newPhotos: [] },
    })
    expect(await t.query(api.sample.sampleInfo, { device: B })).toEqual({ pieces: 3, outfits: 1 })
    // The sample is nobody's closet.
    expect(await t.query(api.items.getAllItems, { device: B })).toEqual([])
  })

  test("is published by a recovery code only", async () => {
    const t = convexTest(schema, modules)
    await expect(t.mutation(internal.sample.publish, { code: "not a code" })).rejects.toThrow("isn't a recovery code")
    await expect(t.mutation(internal.sample.publish, { code: codeOf(C) })).rejects.toThrow("no pieces to publish")
  })

  test("loads into an empty closet as a copy of its own: outfits made of its copies, sharing the files", async () => {
    const t = convexTest(schema, modules)
    const a = await closet(t)
    await t.mutation(internal.sample.publish, { code: codeOf(A) })
    expect(await t.mutation(api.sample.loadSample, { device: B })).toEqual({ pieces: 3, outfits: 1 })

    const pieces = await t.query(api.items.getAllItems, { device: B })
    expect(pieces.map((piece) => piece.code)).toEqual(["SH-01", "PT-01", "SN-01"])
    const shirt = pieces[0]
    expect(shirt).toMatchObject({ owner: B, name: "White Tee", favorite: true, frontImageId: a.files.front, backImageId: a.files.back })
    expect(shirt._id).not.toBe(a.shirt)
    // Never the owner's wears, price, size or condition: made-up wears and
    // prices instead (convex/demoNumbers.ts).
    expect(typeof shirt.timesWorn).toBe("number")
    expect(shirt.timesWorn).not.toBe(99)
    expect(shirt.itemValue === undefined || /^\$\d+$/.test(shirt.itemValue)).toBe(true)
    expect(shirt.itemValue).not.toBe("$437")
    expect(shirt.size).toBeUndefined()
    expect(shirt.condition).toBeUndefined()

    const [outfit] = await t.query(api.outfits.getAllOutfits, { device: B })
    expect(outfit).toMatchObject({ name: "Easy Sunday", rating: 7.5, lookImageId: a.files.look })
    expect(outfit.lastWornAt).toBeUndefined()
    expect(outfit.timesWorn).toBeUndefined()
    const full = await t.query(api.outfits.getOutfit, { device: B, id: outfit._id })
    expect(full?.pieces.map((piece) => piece._id)).toEqual(pieces.map((piece) => piece._id))
    expect(full?.analysisError).toBeUndefined()

    // A's closet is as it was.
    expect((await t.query(api.items.getAllItems, { device: A })).map((piece) => piece._id)).toEqual([a.shirt, a.pants, a.shoes])
  })

  test("is published without the owner's prices, sizes, conditions or wears", async () => {
    const t = convexTest(schema, modules)
    await closet(t)
    await t.mutation(internal.sample.publish, { code: codeOf(A) })
    const published = await t.run((ctx) => ctx.db.query("items").withIndex("by_owner", (q) => q.eq("owner", "sample")).collect())
    expect(published).toHaveLength(3)
    for (const piece of published) {
      expect(piece).not.toHaveProperty("itemValue")
      expect(piece).not.toHaveProperty("size")
      expect(piece).not.toHaveProperty("condition")
      expect(piece).not.toHaveProperty("timesWorn")
    }
  })

  test("only goes into an empty closet", async () => {
    const t = convexTest(schema, modules)
    await closet(t)
    await t.mutation(internal.sample.publish, { code: codeOf(A) })
    await t.mutation(api.items.createItem, { device: B, category: "HATS", code: "AC-01" })
    await expect(t.mutation(api.sample.loadSample, { device: B })).rejects.toThrow("only goes into an empty closet")
  })

  test("its files outlast anything a closet does to its copy, or the owner to the original", async () => {
    const t = convexTest(schema, modules)
    const a = await closet(t)
    await t.mutation(internal.sample.publish, { code: codeOf(A) })
    await t.mutation(api.sample.loadSample, { device: B })
    await t.mutation(api.sample.loadSample, { device: C })
    const [bShirt] = await t.query(api.items.getAllItems, { device: B })
    const [bOutfit] = await t.query(api.outfits.getAllOutfits, { device: B })

    // B deletes its copies.
    await t.mutation(api.items.deleteItem, { device: B, id: bShirt._id })
    await t.mutation(api.outfits.deleteOutfit, { device: B, id: bOutfit._id })
    // C's outfit gets a new picture, which replaces the shared one for C.
    const [cOutfit] = await t.query(api.outfits.getAllOutfits, { device: C })
    const fresh = await file(t, 9)
    await t.mutation(internal.outfits.saveLook, { id: cOutfit._id, storageId: fresh })
    // C restores a backup with nothing in it, over its copy.
    await t.mutation(api.backup.restoreBackup, { device: C, tables: [], files: [] })
    // A replaces the shirt's photo, then deletes the shirt and the outfit.
    await t.mutation(api.items.updateItem, { device: A, id: a.shirt, category: "SHIRTS", frontImageId: await file(t, 10) })
    await t.mutation(api.items.deleteItem, { device: A, id: a.shirt })
    await t.mutation(api.outfits.deleteOutfit, { device: A, id: a.outfit })

    for (const id of Object.values(a.files)) expect(await exists(t, id)).toBe(true)
    // What wasn't the sample's still goes as before: C's new picture, gone
    // with C's restore.
    expect(await exists(t, fresh)).toBe(false)
  })

  test("published again, replaces the last one, whose files stay for those who loaded it", async () => {
    const t = convexTest(schema, modules)
    const a = await closet(t)
    await t.mutation(internal.sample.publish, { code: codeOf(A) })
    await t.mutation(api.sample.loadSample, { device: B })
    await t.mutation(api.items.deleteItem, { device: A, id: a.pants })
    // The outfit loses its pants; the sample's copy of it does too.
    expect(await t.mutation(internal.sample.publish, { code: codeOf(A) })).toEqual({
      pieces: 2,
      outfits: 1,
      sinceLast: { added: [], removed: ["PT-01"], newPhotos: [] },
    })
    expect(await t.query(api.sample.sampleInfo, { device: C })).toEqual({ pieces: 2, outfits: 1 })
    await t.mutation(api.sample.loadSample, { device: C })
    const [cOutfit] = await t.query(api.outfits.getAllOutfits, { device: C })
    expect(cOutfit.pantsId).toBeUndefined()
    // B's copy of the first still has every photo.
    for (const piece of await t.query(api.items.getAllItems, { device: B })) {
      expect(await exists(t, piece.frontImageId!)).toBe(true)
    }
  })
})

describe("publishing the sample again", () => {
  test("reaches a new visitor, and one who had it once they start over, and says what changed", async () => {
    const t = convexTest(schema, modules)
    const a = await closet(t)
    await t.mutation(internal.sample.publish, { code: codeOf(A) })
    await t.mutation(api.sample.loadSample, { device: B })
    const photo = await file(t, 20)
    await t.run((ctx) => ctx.db.patch("items", a.shirt as Id<"items">, { frontImageId: photo }))
    const { sinceLast } = await t.mutation(internal.sample.publish, { code: codeOf(A) })
    expect(sinceLast).toEqual({ added: [], removed: [], newPhotos: ["White Tee"] })
    const teePhoto = async (device: string) =>
      (await t.query(api.items.getAllItems, { device })).find((piece) => piece.name === "White Tee")?.frontImageId
    await t.mutation(api.sample.loadSample, { device: C })
    expect(await teePhoto(C)).toBe(photo)
    expect(await teePhoto(B)).toBe(a.files.front)
    await t.mutation(api.sample.restartDemo, { device: B })
    expect(await teePhoto(B)).toBe(photo)
    // Nothing's changed since.
    const again = await t.mutation(internal.sample.publish, { code: codeOf(A) })
    expect(again.sinceLast).toEqual({ added: [], removed: [], newPhotos: [] })
  })

  test("says what changed right with two pieces of the same code", async () => {
    const t = convexTest(schema, modules)
    const insert = async (name: string, photo: number) =>
      t.run(async (ctx) => ctx.db.insert("items", { owner: A, category: "OUTERWEAR", subcategory: "HOODIES", code: "HD-04", name, createdAt: 1, frontImageId: await ctx.storage.store(new Blob([new Uint8Array(64).fill(photo)])) } as never))
    const gray = await insert("Gray", 1)
    await insert("Blue", 2)
    await t.mutation(internal.sample.publish, { code: codeOf(A) })
    expect((await t.mutation(internal.sample.publish, { code: codeOf(A) })).sinceLast).toEqual({ added: [], removed: [], newPhotos: [] })
    await insert("Green", 3)
    expect((await t.mutation(internal.sample.publish, { code: codeOf(A), dryRun: true })).sinceLast).toEqual({ added: ["Green"], removed: [], newPhotos: [] })
    expect((await t.mutation(internal.sample.publish, { code: codeOf(A), leaveOut: ["blue", "green"], dryRun: true })).sinceLast).toEqual({ added: [], removed: ["Blue"], newPhotos: [] })
    const photo = await file(t, 4)
    await t.run((ctx) => ctx.db.patch("items", gray as Id<"items">, { frontImageId: photo }))
    expect((await t.mutation(internal.sample.publish, { code: codeOf(A), leaveOut: ["green"] })).sinceLast).toEqual({ added: [], removed: [], newPhotos: ["Gray"] })
  })

  test("turns down the code of a browser that's showing the demo, which would only publish it again", async () => {
    const t = convexTest(schema, modules)
    await closet(t)
    await t.mutation(internal.sample.publish, { code: codeOf(A) })
    await t.mutation(api.sample.loadSample, { device: B })
    await expect(t.mutation(internal.sample.publish, { code: codeOf(B) })).rejects.toThrow("Nothing was published: that's the code of a browser that's showing the demo")
    await expect(t.mutation(internal.sample.publish, { code: codeOf(B), dryRun: true })).rejects.toThrow("Checked, nothing changed: that's the code")
    // With a piece of its own in it, it's somebody's closet.
    await t.run((ctx) => ctx.db.insert("items", { owner: B, category: "SHIRTS", subcategory: "T-SHIRTS", code: "SH-09", createdAt: 9 } as never))
    expect((await t.mutation(internal.sample.publish, { code: codeOf(B) })).pieces).toBe(4)
  })
})

describe("publishing the sample without some pieces", () => {
  // A's closet as above, plus a hoodie and a fragrance, and an outfit made
  // with the hoodie.
  async function withExtras(t: T) {
    const a = await closet(t)
    const insert = (fields: Record<string, unknown>) =>
      t.run((ctx) => ctx.db.insert("items", { owner: A, createdAt: 3, ...fields } as never))
    const hoodie = await insert({ category: "OUTERWEAR", subcategory: "HOODIES", code: "HD-01", name: "SHMG Zip Hoodie", frontImageId: await file(t, 7) })
    await insert({ category: "ACCESSORIES", subcategory: "FRAGRANCES", code: "FR-01", name: "Dove Body Spray", frontImageId: await file(t, 8) })
    await t.run((ctx) =>
      ctx.db.insert("outfits", { owner: A, hoodieId: hoodie, pantsId: a.pants, shoesId: a.shoes, accessoryIds: [], createdAt: 4, name: "Hoodie Day" })
    )
    return a
  }

  test("leaves out the pieces it names and the outfits made with them, and says which", async () => {
    const t = convexTest(schema, modules)
    await withExtras(t)
    expect(await t.mutation(internal.sample.publish, { code: codeOf(A), leaveOut: ["shmg hoodie", "dove"] })).toEqual({
      pieces: 3,
      outfits: 1,
      leftOut: ["SHMG Zip Hoodie", "Dove Body Spray"],
      outfitsLeftOut: 1,
      sinceLast: { added: ["White Tee", "PT-01", "SN-01"], removed: [], newPhotos: [] },
    })
    await t.mutation(api.sample.loadSample, { device: B })
    const pieces = await t.query(api.items.getAllItems, { device: B })
    expect(pieces.map((piece) => piece.name ?? piece.code).sort()).toEqual(["PT-01", "SN-01", "White Tee"])
    const outfits = await t.query(api.outfits.getAllOutfits, { device: B })
    expect(outfits.map((outfit) => outfit.name)).toEqual(["Easy Sunday"])
  })

  test("names a piece by words of its name or code, in any order or case", async () => {
    const t = convexTest(schema, modules)
    await withExtras(t)
    const published = await t.mutation(internal.sample.publish, { code: codeOf(A), leaveOut: ["TEE white", "pt-01"] })
    expect(published.leftOut).toEqual(["White Tee", "PT-01"])
    // Both outfits have the pants in them.
    expect(published).toMatchObject({ pieces: 3, outfits: 0, outfitsLeftOut: 2 })
  })

  test("publishes nothing when a name matches no piece, leaving the last sample in place", async () => {
    const t = convexTest(schema, modules)
    await withExtras(t)
    await t.mutation(internal.sample.publish, { code: codeOf(A) })
    await expect(
      t.mutation(internal.sample.publish, { code: codeOf(A), leaveOut: ["dove", "nylon track jacket", "wb-01"] })
    ).rejects.toThrow('no piece is named "nylon track jacket", "wb-01"')
    expect(await t.query(api.sample.sampleInfo, { device: B })).toEqual({ pieces: 5, outfits: 2 })
  })

  test("names a piece by its brand and type too, singular or plural, grey or gray", async () => {
    const t = convexTest(schema, modules)
    await withExtras(t)
    const insert = (fields: Record<string, unknown>) =>
      t.run((ctx) => ctx.db.insert("items", { owner: A, createdAt: 5, ...fields } as never))
    await insert({ category: "OUTERWEAR", subcategory: "HOODIES", code: "HD-02", name: "Shrunken Zip-Up", brand: "YEEZY", frontImageId: await file(t, 9) })
    await insert({ category: "OUTERWEAR", subcategory: "JACKETS", code: "JK-01", name: "Grey Herald Tribune Jacket", frontImageId: await file(t, 10) })
    const published = await t.mutation(internal.sample.publish, { code: codeOf(A), leaveOut: ["yeezy shrunken hoodie", "gray herald tribune"] })
    expect(published.leftOut).toEqual(["Shrunken Zip-Up", "Grey Herald Tribune Jacket"])
  })

  test("says which pieces come closest to a name that matches none", async () => {
    const t = convexTest(schema, modules)
    await withExtras(t)
    await expect(t.mutation(internal.sample.publish, { code: codeOf(A), leaveOut: ["dove deodorant"] })).rejects.toThrow(
      'no piece is named "dove deodorant" (closest: "Dove Body Spray")'
    )
  })

  test("a dry run says what it would publish and leave out, and changes nothing", async () => {
    const t = convexTest(schema, modules)
    await withExtras(t)
    await t.mutation(internal.sample.publish, { code: codeOf(A) })
    expect(await t.mutation(internal.sample.publish, { code: codeOf(A), leaveOut: ["shmg hoodie"], dryRun: true })).toEqual({
      pieces: 4,
      outfits: 1,
      leftOut: ["SHMG Zip Hoodie"],
      outfitsLeftOut: 1,
      sinceLast: { added: [], removed: ["SHMG Zip Hoodie"], newPhotos: [] },
      wouldPublish: ["White Tee", "PT-01", "SN-01", "Dove Body Spray"],
      withoutSmallPictures: { pieces: 4, outfits: 1 },
    })
    // The last sample is as it was.
    expect(await t.query(api.sample.sampleInfo, { device: B })).toEqual({ pieces: 5, outfits: 2 })
    await expect(
      t.mutation(internal.sample.publish, { code: codeOf(A), leaveOut: ["nylon"], dryRun: true })
    ).rejects.toThrow('Checked, nothing changed: no piece is named "nylon"')
  })
})

describe("demo mode", () => {
  test("is a closet of example pieces and none of its own", async () => {
    const t = convexTest(schema, modules)
    await closet(t)
    await t.mutation(internal.sample.publish, { code: codeOf(A) })
    expect(await t.query(api.examples.demoMode, { device: B })).toEqual({ examples: 0, own: 0 })
    await t.mutation(api.sample.loadSample, { device: B })
    expect(await t.query(api.examples.demoMode, { device: B })).toEqual({ examples: 3, own: 0 })
    await t.mutation(api.items.createItem, { device: B, category: "HATS", code: "AC-01" })
    expect(await t.query(api.examples.demoMode, { device: B })).toEqual({ examples: 3, own: 1 })
  })

  test("ends with the example pieces gone, and the outfits made with them", async () => {
    const t = convexTest(schema, modules)
    await closet(t)
    await t.mutation(internal.sample.publish, { code: codeOf(A) })
    await t.mutation(api.sample.loadSample, { device: B })
    expect(await t.mutation(api.examples.removeExamplePieces, { device: B })).toBe(3)
    expect(await t.query(api.examples.demoMode, { device: B })).toEqual({ examples: 0, own: 0 })
    expect(await t.query(api.outfits.getAllOutfits, { device: B })).toEqual([])
    // And the sample is still there to load again.
    expect(await t.mutation(api.sample.loadSample, { device: B })).toEqual({ pieces: 3, outfits: 1 })
  })
})

describe("made-up numbers for the demo", () => {
  // The same numbers every time.
  const seq = (...values: number[]) => {
    let i = 0
    return () => values[i++ % values.length]
  }

  test("wears and a price in a believable range for what the piece is", async () => {
    const { demoNumbers } = await import("../convex/demoNumbers")
    for (let i = 0; i < 200; i++) {
      const boots = demoNumbers({ category: "SHOES", subcategory: "BOOTS" })
      expect(boots.timesWorn).toBeGreaterThanOrEqual(0)
      expect(boots.timesWorn).toBeLessThanOrEqual(24)
      if (boots.itemValue) {
        const amount = Number(boots.itemValue.slice(1))
        expect(boots.itemValue).toMatch(/^\$\d+$/)
        expect(amount % 5).toBe(0)
        expect(amount).toBeGreaterThanOrEqual(120)
        expect(amount).toBeLessThanOrEqual(320)
      }
    }
    // Some unworn, some without a price.
    expect(demoNumbers({ category: "SHIRTS", subcategory: "T-SHIRTS" }, seq(0.1, 0.5, 0.5))).toEqual({ timesWorn: 0, itemValue: "$40" })
    expect(demoNumbers({ category: "PANTS" }, seq(0.9, 0.99, 0.05))).toEqual({ timesWorn: 24 })
  })
})

describe("cleaning the owner's numbers out of demos loaded before", () => {
  test("takes the sample's own price, size and condition off each demo copy, and keeps a visitor's own", async () => {
    const t = convexTest(schema, modules)
    const photo = await file(t, 9)
    const other = await file(t, 10)
    const insert = (fields: Record<string, unknown>) =>
      t.run((ctx) => ctx.db.insert("items", { createdAt: 1, category: "SHIRTS", subcategory: "T-SHIRTS", code: "SH-01", ...fields } as never))
    // The sample as it was, with the owner's numbers.
    const original = await insert({ owner: "sample", frontImageId: photo, itemValue: "$437", size: "M", condition: "GOOD" })
    // A demo that loaded it, one where the visitor typed their own price,
    // and a real piece that happens to cost the same.
    const copy = await insert({ owner: B, example: true, frontImageId: photo, itemValue: "$437", size: "M", condition: "GOOD", timesWorn: 2 })
    const typed = await insert({ owner: C, example: true, frontImageId: photo, itemValue: "$20", size: "L" })
    const own = await insert({ owner: A, frontImageId: other, itemValue: "$437", size: "M" })

    expect(await t.mutation(internal.migrations.scrubDemoCopies, {})).toBe(
      "Done: 1 demo piece cleaned, and the sample's own prices, sizes and conditions cleared."
    )
    const get = (id: Id<"items">) => t.run((ctx) => ctx.db.get(id))
    const cleaned = await get(copy)
    expect(cleaned?.itemValue).not.toBe("$437")
    expect(cleaned?.size).toBeUndefined()
    expect(cleaned?.condition).toBeUndefined()
    expect(cleaned?.timesWorn).toBe(2)
    expect(await get(typed)).toMatchObject({ itemValue: "$20" })
    expect((await get(typed))?.size).toBe("L")
    expect(await get(own)).toMatchObject({ itemValue: "$437", size: "M" })
    const sample = await get(original)
    expect(sample?.itemValue).toBeUndefined()
    expect(sample?.size).toBeUndefined()
    expect(sample?.condition).toBeUndefined()
  })
})
