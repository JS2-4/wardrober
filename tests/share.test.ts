// SHARE (convex/outfits.ts): an outfit's link, which shows it to anyone who
// has it, read-only, and nothing else of the closet. And START THE DEMO OVER
// (convex/sample.ts), which puts a demo closet back as the sample was.
import { convexTest } from "convex-test"
import { describe, expect, test } from "vitest"
import schema from "../convex/schema"
import { api, internal } from "../convex/_generated/api"

const modules = import.meta.glob("../convex/**/*.*s")
type T = ReturnType<typeof convexTest>

const A = "A".repeat(25)
const B = "B".repeat(25)
const codeOf = (key: string) => key.toLowerCase().replace(/(.{5})(?=.)/g, "$1-")
const TOKEN = "abcdefghij234567klmn"
const OTHER = "zzzzzzzzzz777777aaaa"

// A's closet: a named, rated outfit of a shirt and pants.
async function closet(t: T, owner = A) {
  const front = await t.run((ctx) => ctx.storage.store(new Blob([new Uint8Array(64).fill(1)], { type: "image/png" })))
  const insert = (fields: Record<string, unknown>) =>
    t.run((ctx) => ctx.db.insert("items", { owner, createdAt: 1, ...fields } as never))
  const shirt = await insert({ category: "SHIRTS", subcategory: "T-SHIRTS", code: "SH-01", name: "White Tee", brand: "Uniqlo", frontImageId: front })
  const pants = await insert({ category: "PANTS", subcategory: "LONG PANTS", code: "PT-01", name: "Black Cargos" })
  const outfit = await t.run((ctx) =>
    ctx.db.insert("outfits", {
      owner,
      shirtId: shirt,
      pantsId: pants,
      accessoryIds: [],
      createdAt: 2,
      name: "Easy Sunday",
      rating: 7.4,
      scores: { cohesion: 7.5, silhouette: 7, style: 7.6 },
      strengths: ["Clean contrast"],
      timesWorn: 3,
      favorite: true,
      analyzedAt: 3,
    })
  )
  return { shirt, pants, outfit }
}

describe("sharing an outfit", () => {
  test("makes a link anyone can open, showing the outfit and its pieces, and nothing of whose it is", async () => {
    const t = convexTest(schema, modules)
    const { outfit } = await closet(t)
    expect(await t.query(api.outfits.sharedOutfit, { token: TOKEN })).toBeNull()
    expect(await t.mutation(api.outfits.shareOutfit, { device: A, id: outfit, token: TOKEN })).toBe(TOKEN)

    const shared = await t.query(api.outfits.sharedOutfit, { token: TOKEN })
    expect(shared).toMatchObject({ name: "Easy Sunday", rating: 7.4, strengths: ["Clean contrast"] })
    expect(shared!.pieces.map((piece) => [piece.name, piece.slot, piece.brand])).toEqual([
      ["White Tee", "SHIRT", "Uniqlo"],
      ["Black Cargos", "PANTS", undefined],
    ])
    expect(shared!.pieces[0].frontImageUrl).toMatch(/^https?:/)
    // Nothing about the closet it's in.
    const text = JSON.stringify(shared)
    for (const secret of [A, "owner", "favorite", "timesWorn", "frontImageId", "shareToken"]) expect(text).not.toContain(secret)
  })

  test("keeps the outfit's first link when it's shared again", async () => {
    const t = convexTest(schema, modules)
    const { outfit } = await closet(t)
    await t.mutation(api.outfits.shareOutfit, { device: A, id: outfit, token: TOKEN })
    expect(await t.mutation(api.outfits.shareOutfit, { device: A, id: outfit, token: OTHER })).toBe(TOKEN)
    expect(await t.query(api.outfits.sharedOutfit, { token: OTHER })).toBeNull()
  })

  test("is only for its own closet, with a link made the right way, that no other outfit has", async () => {
    const t = convexTest(schema, modules)
    const { outfit } = await closet(t)
    const b = await closet(t, B)
    await expect(t.mutation(api.outfits.shareOutfit, { device: B, id: outfit, token: TOKEN })).rejects.toThrow("isn't in this closet")
    await expect(t.mutation(api.outfits.shareOutfit, { device: A, id: outfit, token: "short" })).rejects.toThrow("isn't a share link")
    await t.mutation(api.outfits.shareOutfit, { device: A, id: outfit, token: TOKEN })
    await expect(t.mutation(api.outfits.shareOutfit, { device: B, id: b.outfit, token: TOKEN })).rejects.toThrow("taken")
  })

  test("ends with STOP SHARING, or with the outfit", async () => {
    const t = convexTest(schema, modules)
    const { outfit } = await closet(t)
    await t.mutation(api.outfits.shareOutfit, { device: A, id: outfit, token: TOKEN })
    // Someone else's STOP SHARING does nothing.
    await t.mutation(api.outfits.stopSharing, { device: B, id: outfit })
    expect(await t.query(api.outfits.sharedOutfit, { token: TOKEN })).not.toBeNull()
    await t.mutation(api.outfits.stopSharing, { device: A, id: outfit })
    expect(await t.query(api.outfits.sharedOutfit, { token: TOKEN })).toBeNull()

    await t.mutation(api.outfits.shareOutfit, { device: A, id: outfit, token: OTHER })
    await t.mutation(api.outfits.deleteOutfit, { device: A, id: outfit })
    expect(await t.query(api.outfits.sharedOutfit, { token: OTHER })).toBeNull()
  })

  test("shows the pieces still in the closet", async () => {
    const t = convexTest(schema, modules)
    const { outfit, pants } = await closet(t)
    await t.mutation(api.outfits.shareOutfit, { device: A, id: outfit, token: TOKEN })
    await t.mutation(api.items.deleteItem, { device: A, id: pants })
    const shared = await t.query(api.outfits.sharedOutfit, { token: TOKEN })
    expect(shared!.pieces.map((piece) => piece.name)).toEqual(["White Tee"])
  })

  test("isn't carried into the sample closet's copies, or into a backup", async () => {
    const t = convexTest(schema, modules)
    const { outfit } = await closet(t)
    await t.mutation(api.outfits.shareOutfit, { device: A, id: outfit, token: TOKEN })
    await t.mutation(internal.sample.publish, { code: codeOf(A) })
    await t.mutation(api.sample.loadSample, { device: B })
    const [copy] = await t.query(api.outfits.getAllOutfits, { device: B })
    expect(copy.shareToken).toBeUndefined()
    // A's link still shows A's outfit.
    expect((await t.query(api.outfits.sharedOutfit, { token: TOKEN }))!.name).toBe("Easy Sunday")

    const page = await t.query(api.backup.exportPage, { device: A, table: "outfits", paginationOpts: { numItems: 10, cursor: null } })
    expect((page.docs[0] as Record<string, unknown>).name).toBe("Easy Sunday")
    expect((page.docs[0] as Record<string, unknown>).shareToken).toBeUndefined()
  })
})

describe("starting the demo over", () => {
  test("puts a demo closet back as the sample was", async () => {
    const t = convexTest(schema, modules)
    await closet(t)
    await t.mutation(internal.sample.publish, { code: codeOf(A) })
    await t.mutation(api.sample.loadSample, { device: B })
    // B deletes a piece, which leaves its outfit a piece short, and
    // favourites another.
    const [shirt, pants] = await t.query(api.items.getAllItems, { device: B })
    await t.mutation(api.items.deleteItem, { device: B, id: shirt._id })
    await t.mutation(api.items.toggleFavorite, { device: B, id: pants._id })
    expect((await t.query(api.outfits.getAllOutfits, { device: B }))[0].pieceCount).toBe(1)

    expect(await t.mutation(api.sample.restartDemo, { device: B })).toEqual({ pieces: 2, outfits: 1 })
    const pieces = await t.query(api.items.getAllItems, { device: B })
    expect(pieces.map((piece) => [piece.name, piece.example, piece.favorite ?? false])).toEqual([
      ["White Tee", true, false],
      ["Black Cargos", true, false],
    ])
    const outfits = await t.query(api.outfits.getAllOutfits, { device: B })
    expect(outfits.map((outfit) => [outfit.name, outfit.pieceCount])).toEqual([["Easy Sunday", 2]])
  })

  test("works from an empty closet too, and only for a closet with no pieces of its own", async () => {
    const t = convexTest(schema, modules)
    await closet(t)
    await t.mutation(internal.sample.publish, { code: codeOf(A) })
    expect(await t.mutation(api.sample.restartDemo, { device: B })).toEqual({ pieces: 2, outfits: 1 })
    await t.mutation(api.items.createItem, { device: B, category: "HATS", code: "AC-01" })
    await expect(t.mutation(api.sample.restartDemo, { device: B })).rejects.toThrow("no pieces of your own")
    // Nothing was touched.
    expect(await t.query(api.items.getAllItems, { device: B })).toHaveLength(3)
  })

  test("needs a sample to go back to", async () => {
    const t = convexTest(schema, modules)
    await expect(t.mutation(api.sample.restartDemo, { device: B })).rejects.toThrow("no sample closet")
  })
})
