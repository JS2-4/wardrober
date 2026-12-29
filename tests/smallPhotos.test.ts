// @vitest-environment node
// The small pictures the grids show (app/smallPhotos.ts): small copies of
// pieces' photos (saveSmallCopies in convex/items.ts) and outfits' pictures
// (savePictures in convex/outfits.ts). Each closet's own, only ever of what's
// there now, and gone with it. And FlatLay's layout, which the pictures are
// drawn by: PICTURE_VERSION has to change when it does.
import { convexTest } from "convex-test"
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import schema from "../convex/schema"
import { api, internal } from "../convex/_generated/api"
import type { Id } from "../convex/_generated/dataModel"
import { LARGEST_PICTURE, LARGEST_SMALL } from "../convex/files"
import { MOST_COPIES } from "../convex/items"
import { MOST_PICTURES, PICTURE_VERSION, pictureKeyOf } from "../convex/outfits"
import { arrangeFlatLay, type FlatLayPiece } from "../app/outfits/flatLay"

const modules = import.meta.glob("../convex/**/*.*s")
type T = ReturnType<typeof convexTest>
const A = "A".repeat(25)
const B = "B".repeat(25)

beforeEach(() => {
  vi.useFakeTimers({ now: Date.parse("2026-12-28T12:00:00Z") })
})
afterEach(() => {
  vi.useRealTimers()
})

let n = 0
const store = (t: T, type = "image/png", size = 200) =>
  t.run((ctx) => ctx.storage.store(new Blob([new Uint8Array(size).fill(++n % 256)], { type })))
const webp = (t: T, size = 200) => store(t, "image/webp", size)
const exists = (t: T, id: Id<"_storage">) => t.run(async (ctx) => (await ctx.db.system.get("_storage", id)) !== null)
const files = (t: T) => t.run(async (ctx) => (await ctx.db.system.query("_storage").collect()).length)
const claimedBy = (t: T, id: Id<"_storage">) =>
  t.run(async (ctx) => (await ctx.db.query("fileOwners").collect()).find((claim) => claim.file === id)?.owner)

async function piece(t: T, device: string, category: string, subcategory: string, back = false) {
  const [photo, backPhoto] = [await store(t), back ? await store(t) : undefined]
  const id = await t.mutation(api.items.createItem, { device, category, subcategory, code: "X-01", frontImageId: photo, backImageId: backPhoto })
  return { id, photo, backPhoto }
}
const saveCopy = async (t: T, device: string, id: Id<"items">, of: Id<"_storage">, side: "front" | "back" = "front", small?: Id<"_storage">) => {
  const copy = small ?? (await webp(t))
  await t.mutation(api.items.saveSmallCopies, { device, copies: [{ id, side, of, small: copy }] })
  return copy
}
const first = async (t: T, device = A) => (await t.query(api.items.getAllItems, { device }))[0]

describe("small copies", () => {
  test("shown for the photo they're of, belong to the closet, and go with the piece", async () => {
    const t = convexTest(schema, modules)
    const { id, photo, backPhoto } = await piece(t, A, "SHIRTS", "T-SHIRTS", true)
    expect((await first(t)).frontSmallUrl).toBeNull()
    const small = await saveCopy(t, A, id, photo)
    const back = await saveCopy(t, A, id, backPhoto!, "back")
    const item = await first(t)
    expect(item.frontSmallUrl).toBeTruthy()
    expect(item.frontSmallUrl).not.toBe(item.frontImageUrl)
    expect(item.backSmallUrl).toBeTruthy()
    expect(await claimedBy(t, small)).toBe(A)
    await t.mutation(api.items.deleteItem, { device: A, id })
    await t.mutation(api.deleted.empty, { device: A })
    for (const file of [photo, backPhoto!, small, back]) expect(await exists(t, file)).toBe(false)
    expect(await files(t)).toBe(0)
  })

  test("a new photo takes the old one's copy with it; a switch to the other version waits for a new one", async () => {
    const t = convexTest(schema, modules)
    const { id, photo } = await piece(t, A, "SHIRTS", "T-SHIRTS")
    const small = await saveCopy(t, A, id, photo)
    const next = await store(t)
    await t.mutation(api.items.updateItem, { device: A, id, category: "SHIRTS", frontImageId: next })
    expect(await exists(t, small)).toBe(false)
    expect((await first(t)).frontSmallUrl).toBeNull()

    const copy = await saveCopy(t, A, id, next)
    const enhanced = await store(t)
    await t.mutation(api.items.setEnhancedPhoto, { device: A, id, side: "front", enhancedImageId: enhanced })
    // Of the photo as it was: not shown any more, and replaced by the next.
    expect((await first(t)).frontSmallUrl).toBeNull()
    await saveCopy(t, A, id, enhanced)
    expect(await exists(t, copy)).toBe(false)
    expect((await first(t)).frontSmallUrl).toBeTruthy()
  })

  test("one that's late, a second one, or for someone else's piece is thrown away", async () => {
    const t = convexTest(schema, modules)
    const { id, photo } = await piece(t, A, "SHIRTS", "T-SHIRTS")
    const theirs = await saveCopy(t, B, id, photo)
    expect(await exists(t, theirs)).toBe(false)
    expect((await first(t)).frontSmallUrl).toBeNull()

    const small = await saveCopy(t, A, id, photo)
    const second = await saveCopy(t, A, id, photo)
    expect(await exists(t, second)).toBe(false)
    expect(await exists(t, small)).toBe(true)
    const late = await saveCopy(t, A, id, await store(t))
    expect(await exists(t, late)).toBe(false)
  })

  test("nobody can use, or have thrown away, a file that isn't their own new upload", async () => {
    const t = convexTest(schema, modules)
    const victim = await piece(t, A, "SHIRTS", "T-SHIRTS")
    const small = await saveCopy(t, A, victim.id, victim.photo)
    const thief = await piece(t, B, "SHIRTS", "T-SHIRTS")
    for (const file of [victim.photo, small]) {
      await saveCopy(t, B, thief.id, thief.photo, "front", file)
      // Refused outright, and as a leftover.
      await saveCopy(t, B, thief.id, victim.photo, "front", file)
      expect(await exists(t, file)).toBe(true)
      expect(await claimedBy(t, file)).toBe(A)
    }
    expect((await first(t, B)).frontSmallUrl).toBeNull()
  })

  test("only a small WebP, and so many at once", async () => {
    const t = convexTest(schema, modules)
    const { id, photo } = await piece(t, A, "SHIRTS", "T-SHIRTS")
    for (const wrong of [await store(t, "image/png"), await store(t, "image/svg+xml"), await webp(t, LARGEST_SMALL + 1)]) {
      await saveCopy(t, A, id, photo, "front", wrong)
      expect(await exists(t, wrong)).toBe(false)
    }
    expect((await first(t)).frontSmallUrl).toBeNull()
    const small = await webp(t)
    const copies = Array.from({ length: MOST_COPIES + 1 }, () => ({ id, side: "front" as const, of: photo, small }))
    await expect(t.mutation(api.items.saveSmallCopies, { device: A, copies })).rejects.toThrow(/too many/)
  })
})

async function outfitOf(t: T, device = A) {
  const shirt = await piece(t, device, "SHIRTS", "T-SHIRTS")
  const pants = await piece(t, device, "PANTS", "LONG PANTS")
  const shoes = await piece(t, device, "SHOES", "SNEAKERS")
  const id = await t.mutation(api.outfits.createOutfit, { device, shirtId: shirt.id, pantsId: pants.id, shoesId: shoes.id, accessoryIds: [] })
  return { id, shirt, pants, shoes }
}
const card = async (t: T, device = A) => (await t.query(api.outfits.getAllOutfits, { device }))[0]
async function savePicture(t: T, device: string, id: Id<"outfits">, of: string, picture?: Id<"_storage">) {
  const file = picture ?? (await webp(t))
  await t.mutation(api.outfits.savePictures, { device, pictures: [{ id, of, picture: file }] })
  return file
}

describe("an outfit's picture", () => {
  test("asked for until it's there, then shown, and gone with the outfit", async () => {
    const t = convexTest(schema, modules)
    const { id } = await outfitOf(t)
    const before = await card(t)
    expect(before.pictureUrl).toBeNull()
    expect(before.pictureToMake).toMatch(new RegExp(`^${PICTURE_VERSION}-`))
    const picture = await savePicture(t, A, id, before.pictureToMake!)
    const after = await card(t)
    expect(after.pictureUrl).toBeTruthy()
    expect(after.pictureToMake).toBeNull()
    expect((await t.query(api.outfits.getOutfit, { device: A, id }))!.pictureUrl).toBe(after.pictureUrl)
    expect(await claimedBy(t, picture)).toBe(A)
    await t.mutation(api.outfits.deleteOutfit, { device: A, id })
    await t.mutation(api.deleted.empty, { device: A })
    expect(await exists(t, picture)).toBe(false)
  })

  test("not shown once the outfit, a piece's photo or how it's worn has changed", async () => {
    const t = convexTest(schema, modules)
    const { id, shirt, pants, shoes } = await outfitOf(t)
    const picture = await savePicture(t, A, id, (await card(t)).pictureToMake!)
    const stale = async () => {
      const { pictureUrl, pictureToMake } = await card(t)
      expect(pictureUrl).toBeNull()
      expect(pictureToMake).toBeTruthy()
      return pictureToMake!
    }
    const hat = await piece(t, A, "ACCESSORIES", "HATS")
    await t.mutation(api.outfits.updateOutfit, { device: A, id, shirtId: shirt.id, pantsId: pants.id, shoesId: shoes.id, accessoryIds: [hat.id] })
    const second = await savePicture(t, A, id, await stale())
    expect(await exists(t, picture)).toBe(false)
    // The shoes turned round.
    await t.run((ctx) => ctx.db.patch(shoes.id, { needsFlip: true }))
    const third = await savePicture(t, A, id, await stale())
    expect(await exists(t, second)).toBe(false)
    // Enhancing a piece keeps the old photo, so the picture can wait.
    await t.mutation(api.items.setEnhancedPhoto, { device: A, id: shirt.id, side: "front", enhancedImageId: await store(t) })
    await stale()
    expect(await exists(t, third)).toBe(true)
  })

  test("a deleted piece, or a photo that's replaced, takes every picture it's in with it", async () => {
    const t = convexTest(schema, modules)
    const { id, shirt, pants } = await outfitOf(t)
    const other = await outfitOf(t)
    const [ours, theirs] = await Promise.all(
      [id, other.id].map(async (outfit) => {
        const { pictureToMake } = (await t.query(api.outfits.getOutfit, { device: A, id: outfit }))!
        return await savePicture(t, A, outfit, pictureToMake!)
      })
    )
    await t.mutation(api.items.updateItem, { device: A, id: shirt.id, category: "SHIRTS", frontImageId: await store(t) })
    expect(await exists(t, ours)).toBe(false)
    const again = await savePicture(t, A, id, (await t.query(api.outfits.getOutfit, { device: A, id }))!.pictureToMake!)
    expect(await exists(t, again)).toBe(true)
    await t.mutation(api.items.deleteItem, { device: A, id: pants.id })
    expect(await exists(t, again)).toBe(false)
    // An outfit without it keeps its own.
    expect(await exists(t, theirs)).toBe(true)
  })

  test("only its closet's to save, of what it is now, and a small WebP", async () => {
    const t = convexTest(schema, modules)
    const { id } = await outfitOf(t)
    const of = (await card(t)).pictureToMake!
    for (const wrong of [
      await savePicture(t, B, id, of),
      await savePicture(t, A, id, "1-something-else"),
      await savePicture(t, A, id, of, await store(t, "image/png")),
      await savePicture(t, A, id, of, await webp(t, LARGEST_PICTURE + 1)),
    ]) {
      expect(await exists(t, wrong)).toBe(false)
    }
    const victim = await piece(t, B, "SHIRTS", "T-SHIRTS")
    await savePicture(t, A, id, of, victim.photo)
    expect(await exists(t, victim.photo)).toBe(true)
    expect((await card(t)).pictureUrl).toBeNull()
    const picture = await webp(t)
    const pictures = Array.from({ length: MOST_PICTURES + 1 }, () => ({ id, of, picture }))
    await expect(t.mutation(api.outfits.savePictures, { device: A, pictures })).rejects.toThrow(/too many/)
  })

  test("on a shared link too, with nothing that names a file", async () => {
    const t = convexTest(schema, modules)
    const { id } = await outfitOf(t)
    await savePicture(t, A, id, (await card(t)).pictureToMake!)
    const token = "a".repeat(20)
    await t.mutation(api.outfits.shareOutfit, { device: A, id, token })
    const shared = (await t.query(api.outfits.sharedOutfit, { token }))!
    expect(shared.pictureUrl).toBe((await card(t)).pictureUrl)
    expect(JSON.stringify(shared)).not.toMatch(/ImageId|SmallId|pictureId|pictureOf|"owner"/)
  })
})

describe("the demo and backups", () => {
  // As the device shows it, which sample:publish takes.
  const code = A.replace(/(.{5})(?=.)/g, "$1-")

  test("a demo shares the sample's, makes none of its own, and can't change them", async () => {
    const t = convexTest(schema, modules)
    const { id, shirt, pants, shoes } = await outfitOf(t)
    const small = await saveCopy(t, A, shirt.id, shirt.photo)
    for (const { id, photo } of [pants, shoes]) await saveCopy(t, A, id, photo)
    const picture = await savePicture(t, A, id, (await card(t)).pictureToMake!)
    await t.mutation(internal.sample.publish, { code })
    await t.mutation(api.sample.loadSample, { device: B })

    const [demo, look] = [await t.query(api.items.getAllItems, { device: B }), await card(t, B)]
    expect(demo.every((item) => item.example && item.frontSmallUrl)).toBe(true)
    expect(look.pictureUrl).toBe((await card(t)).pictureUrl)

    // Nothing it's sent, or does, takes the sample's away.
    const tee = demo.find((item) => item.category === "SHIRTS")!
    await t.run((ctx) => ctx.db.patch(tee._id, { frontSmallId: undefined, frontSmallOf: undefined }))
    const offered = await saveCopy(t, B, tee._id, tee.frontImageId!)
    expect(await exists(t, offered)).toBe(false)
    await t.run((ctx) => ctx.db.patch(look._id, { pictureId: undefined, pictureOf: undefined }))
    expect((await card(t, B)).pictureToMake).toBeNull()
    await t.mutation(api.examples.removeExamplePieces, { device: B })
    await t.mutation(api.items.deleteItem, { device: A, id: shirt.id })
    for (const file of [small, picture]) expect(await exists(t, file)).toBe(true)
  })

  test("a backup leaves them out, and a restore starts without", async () => {
    const t = convexTest(schema, modules)
    const { id, shirt } = await outfitOf(t)
    const small = await saveCopy(t, A, shirt.id, shirt.photo)
    const picture = await savePicture(t, A, id, (await card(t)).pictureToMake!)
    const page = (table: string) =>
      t.query(api.backup.exportPage, { device: A, table, paginationOpts: { numItems: 50, cursor: null } })
    const [items, outfits] = [await page("items"), await page("outfits")]
    expect(items.files).toHaveLength(3)
    expect(outfits.files).toHaveLength(0)
    expect(JSON.stringify([items.docs, outfits.docs])).not.toMatch(/Small|picture/)
    expect((await t.query(api.backup.currentCounts, { device: A })).find(({ table }) => table === "items")!.photos).toBe(3)

    // Even one put into the file by hand.
    const photos = await Promise.all(items.files.map(async ({ id }) => ({ from: id as string, to: await store(t) })))
    const meddled = items.docs.map((doc) => ({ ...doc, frontSmallId: doc.frontImageId, frontSmallOf: "x" }))
    await t.mutation(api.backup.restoreBackup, {
      device: A,
      tables: [{ table: "items", docs: meddled }, { table: "outfits", docs: outfits.docs }],
      files: photos,
    })
    for (const file of [small, picture]) expect(await exists(t, file)).toBe(false)
    expect((await t.query(api.items.getAllItems, { device: A })).every((item) => item.frontSmallUrl === null)).toBe(true)
    expect((await card(t)).pictureToMake).toBeTruthy()
  })
})

test("a picture's key goes by everything that places a piece, and nothing that doesn't", () => {
  const photo = "p1" as Id<"_storage">
  const tee = { slot: "SHIRT", category: "SHIRTS", subcategory: "T-SHIRTS", frontImageId: photo }
  const key = pictureKeyOf([tee])
  expect(pictureKeyOf([{ ...tee, name: "Renamed" } as typeof tee])).toBe(key)
  expect(pictureKeyOf([tee, { ...tee, frontImageId: undefined }])).toBe(key)
  for (const change of [{ slot: "OUTERWEAR 1" }, { subcategory: "LONG SLEEVE" }, { needsFlip: true }, { frontImageId: "p2" as Id<"_storage"> }]) {
    expect(pictureKeyOf([{ ...tee, ...change }])).not.toBe(key)
  }
  expect(pictureKeyOf([])).toBeNull()
  expect(pictureKeyOf([{ ...tee, frontImageId: undefined }])).toBeNull()
})

// Outfits already pictured are only made again when PICTURE_VERSION goes up.
test("the layout hasn't changed without PICTURE_VERSION", () => {
  const shaped = (id: string, slot: string, subcategory: string, aspect: number): FlatLayPiece => ({
    id, url: "", slot, subcategory, bounds: { left: 0.1, top: 0.1, right: 0.9, bottom: 0.9, aspect },
  })
  const everything = [
    shaped("tee", "SHIRT", "T-SHIRTS", 1.24), shaped("pants", "PANTS", "LONG PANTS", 0.63), shaped("shoes", "FOOTWEAR", "SNEAKERS", 2.05),
    shaped("hoodie", "OUTERWEAR 1", "HOODIES", 0.86), shaped("jacket", "OUTERWEAR 2", "JACKETS", 0.93), shaped("hat", "ACCESSORY", "HATS", 1.05),
    shaped("bag", "ACCESSORY", "BAGS", 0.6), shaped("belt", "ACCESSORY", "BELTS", 1.7), shaped("ring", "ACCESSORY", "JEWELRY", 1),
    shaped("glasses", "ACCESSORY", "SUNGLASSES", 2), shaped("scent", "ACCESSORY", "FRAGRANCES", 0.4),
  ]
  const shorts = [everything[0], shaped("shorts", "PANTS", "SHORTS", 1.1), everything[2], everything[9]]
  const places = [everything, everything.slice(0, 3), shorts].map((pieces) =>
    arrangeFlatLay(pieces).map((p) => [p.id, p.z, p.rotate, ...[p.image!.left, p.image!.top, p.image!.width].map((at) => Math.round(at * 10) / 10)].join(" "))
  )
  // Changed on purpose? Add one to PICTURE_VERSION (convex/outfits.ts), then
  // update this with: npx vitest run tests/smallPhotos.test.ts -u
  expect({ PICTURE_VERSION, places }).toMatchSnapshot()
})
