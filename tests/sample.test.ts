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
  const insert = (fields: Record<string, unknown>) =>
    t.run((ctx) => ctx.db.insert("items", { owner, createdAt: 1, timesWorn: 3, ...fields } as never))
  const shirt = await insert({ category: "SHIRTS", subcategory: "T-SHIRTS", code: "SH-01", name: "White Tee", frontImageId: front, frontOriginalImageId: original, frontEnhancedImageId: front, backImageId: back, favorite: true })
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
    expect(await t.mutation(internal.sample.publish, { code: codeOf(A) })).toEqual({ pieces: 3, outfits: 1 })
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
    // Unworn, as a sample starts.
    expect(shirt.timesWorn).toBeUndefined()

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
    expect(await t.mutation(internal.sample.publish, { code: codeOf(A) })).toEqual({ pieces: 2, outfits: 1 })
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
