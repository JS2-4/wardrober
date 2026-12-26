// SHARE on a piece's page (convex/pieceShare.ts): a link anyone can open to
// see the piece, read-only, with its price only when the closet says so,
// and nothing else of the closet; the stars visitors give it, which only its
// closet sees.
import { convexTest } from "convex-test"
import { describe, expect, test } from "vitest"
import schema from "../convex/schema"
import { api, internal } from "../convex/_generated/api"

const modules = import.meta.glob("../convex/**/*.*s")
type T = ReturnType<typeof convexTest>

const A = "A".repeat(25)
const B = "B".repeat(25)
const C = "C".repeat(25)
const D = "D".repeat(25)
const codeOf = (key: string) => key.toLowerCase().replace(/(.{5})(?=.)/g, "$1-")
const TOKEN = "abcdefghij234567klmn"
const OTHER = "zzzzzzzzzz777777aaaa"

// A's jacket: photographed front and back, priced, worn, analysed.
async function jacket(t: T, owner = A) {
  const front = await t.run((ctx) => ctx.storage.store(new Blob([new Uint8Array(64).fill(1)], { type: "image/png" })))
  const back = await t.run((ctx) => ctx.storage.store(new Blob([new Uint8Array(64).fill(2)], { type: "image/png" })))
  return await t.run((ctx) =>
    ctx.db.insert("items", {
      owner,
      createdAt: 1,
      category: "OUTERWEAR",
      subcategory: "JACKETS",
      code: "OW-01",
      name: "Olive Work Jacket",
      brand: "Carhartt",
      frontImageId: front,
      backImageId: back,
      itemValue: "$240",
      size: "M",
      condition: "GOOD",
      timesWorn: 9,
      favorite: true,
      material: "cotton duck canvas",
      description: "A boxy chore coat in heavy canvas.",
      complementaryColors: [{ name: "CREAM", hex: "#eee", tier: "EXCELLENT" }],
    } as never)
  )
}

describe("sharing a piece", () => {
  test("makes a link anyone can open, showing the piece, and nothing of whose it is", async () => {
    const t = convexTest(schema, modules)
    const id = await jacket(t)
    expect(await t.query(api.pieceShare.sharedPiece, { token: TOKEN })).toBeNull()
    expect(await t.mutation(api.pieceShare.sharePiece, { device: A, id, token: TOKEN, showPrice: false })).toBe(TOKEN)

    const shared = await t.query(api.pieceShare.sharedPiece, { token: TOKEN })
    expect(shared).toMatchObject({
      name: "Olive Work Jacket",
      brand: "Carhartt",
      category: "OUTERWEAR",
      subcategory: "JACKETS",
      price: null,
      yours: false,
      yourStars: null,
    })
    expect(shared!.frontImageUrl).toMatch(/^https?:/)
    expect(shared!.backImageUrl).toMatch(/^https?:/)
    const text = JSON.stringify(shared)
    for (const secret of [A, "owner", "favorite", "timesWorn", "frontImageId", "shareToken", "$240", "size", "GOOD", "canvas", "CREAM"]) {
      expect(text).not.toContain(secret)
    }
    // Its own closet is told it's theirs.
    expect(await t.query(api.pieceShare.sharedPiece, { token: TOKEN, device: A })).toMatchObject({ yours: true })
  })

  test("shows the price only with INCLUDE PRICE, which can change once it's shared", async () => {
    const t = convexTest(schema, modules)
    const id = await jacket(t)
    await t.mutation(api.pieceShare.sharePiece, { device: A, id, token: TOKEN, showPrice: true })
    expect((await t.query(api.pieceShare.sharedPiece, { token: TOKEN }))?.price).toBe("$240")
    await t.mutation(api.pieceShare.setSharePrice, { device: A, id, showPrice: false })
    expect((await t.query(api.pieceShare.sharedPiece, { token: TOKEN }))?.price).toBeNull()
    await expect(t.mutation(api.pieceShare.setSharePrice, { device: B, id, showPrice: true })).rejects.toThrow("isn't in this closet")
  })

  test("keeps the piece's first link when it's shared again", async () => {
    const t = convexTest(schema, modules)
    const id = await jacket(t)
    await t.mutation(api.pieceShare.sharePiece, { device: A, id, token: TOKEN, showPrice: false })
    expect(await t.mutation(api.pieceShare.sharePiece, { device: A, id, token: OTHER, showPrice: false })).toBe(TOKEN)
    expect(await t.query(api.pieceShare.sharedPiece, { token: OTHER })).toBeNull()
  })

  test("is only for its own closet, with a link made the right way, that no other piece has", async () => {
    const t = convexTest(schema, modules)
    const id = await jacket(t)
    const theirs = await jacket(t, B)
    await expect(t.mutation(api.pieceShare.sharePiece, { device: B, id, token: TOKEN, showPrice: false })).rejects.toThrow("isn't in this closet")
    await expect(t.mutation(api.pieceShare.sharePiece, { device: A, id, token: "short", showPrice: false })).rejects.toThrow("isn't a share link")
    await t.mutation(api.pieceShare.sharePiece, { device: B, id: theirs, token: TOKEN, showPrice: false })
    await expect(t.mutation(api.pieceShare.sharePiece, { device: A, id, token: TOKEN, showPrice: false })).rejects.toThrow("taken")
  })

  test("ends with STOP SHARING, or with the piece", async () => {
    const t = convexTest(schema, modules)
    const id = await jacket(t)
    await t.mutation(api.pieceShare.sharePiece, { device: A, id, token: TOKEN, showPrice: true })
    await t.mutation(api.pieceShare.stopSharingPiece, { device: A, id })
    expect(await t.query(api.pieceShare.sharedPiece, { token: TOKEN })).toBeNull()
    expect((await t.run((ctx) => ctx.db.get(id)))?.sharePrice).toBeUndefined()
    await t.mutation(api.pieceShare.sharePiece, { device: A, id, token: OTHER, showPrice: false })
    await t.mutation(api.items.deleteItem, { device: A, id })
    expect(await t.query(api.pieceShare.sharedPiece, { token: OTHER })).toBeNull()
  })

  test("isn't carried into the sample closet's copies", async () => {
    const t = convexTest(schema, modules)
    const id = await jacket(t)
    await t.mutation(api.pieceShare.sharePiece, { device: A, id, token: TOKEN, showPrice: true })
    await t.mutation(internal.sample.publish, { code: codeOf(A) })
    await t.mutation(api.sample.loadSample, { device: C })
    const [copy] = await t.query(api.items.getAllItems, { device: C })
    expect(copy.shareToken).toBeUndefined()
    expect(copy.sharePrice).toBeUndefined()
  })
})

describe("stars on a shared piece", () => {
  async function shared(t: T) {
    const id = await jacket(t)
    await t.mutation(api.pieceShare.sharePiece, { device: A, id, token: TOKEN, showPrice: false })
    return id
  }

  test("come from anyone with the link, one rating per browser, and only the piece's closet sees them", async () => {
    const t = convexTest(schema, modules)
    const id = await shared(t)
    await t.mutation(api.pieceShare.ratePiece, { device: B, token: TOKEN, stars: 4 })
    await t.mutation(api.pieceShare.ratePiece, { device: C, token: TOKEN, stars: 5 })
    await t.mutation(api.pieceShare.ratePiece, { device: B, token: TOKEN, stars: 2 })
    expect((await t.query(api.pieceShare.sharedPiece, { token: TOKEN, device: B }))?.yourStars).toBe(2)
    expect(await t.query(api.pieceShare.pieceRatings, { device: A, id })).toEqual({ count: 2, average: 3.5, byStars: [0, 1, 0, 0, 1] })
    expect(await t.query(api.pieceShare.pieceRatings, { device: D, id })).toBeNull()
  })

  test("are 1 to 5, not from the piece's own closet, and only on a link that's shared", async () => {
    const t = convexTest(schema, modules)
    const id = await shared(t)
    await expect(t.mutation(api.pieceShare.ratePiece, { device: B, token: TOKEN, stars: 6 })).rejects.toThrow("1 to 5")
    await expect(t.mutation(api.pieceShare.ratePiece, { device: A, token: TOKEN, stars: 5 })).rejects.toThrow("yours")
    await t.mutation(api.pieceShare.stopSharingPiece, { device: A, id })
    await expect(t.mutation(api.pieceShare.ratePiece, { device: B, token: TOKEN, stars: 5 })).rejects.toThrow("isn't shared any more")
  })

  test("go with the piece, deleted or removed as an example", async () => {
    const t = convexTest(schema, modules)
    const id = await shared(t)
    await t.mutation(api.pieceShare.ratePiece, { device: B, token: TOKEN, stars: 4 })
    await t.mutation(api.items.deleteItem, { device: A, id })
    expect(await t.run((ctx) => ctx.db.query("pieceRatings").collect())).toEqual([])

    const example = await t.run((ctx) =>
      ctx.db.insert("items", { owner: C, createdAt: 1, category: "SHIRTS", subcategory: "T-SHIRTS", code: "SH-01", example: true, shareToken: OTHER } as never)
    )
    await t.mutation(api.pieceShare.ratePiece, { device: B, token: OTHER, stars: 3 })
    await t.mutation(api.examples.removeExamplePieces, { device: C })
    expect(await t.run((ctx) => ctx.db.get(example))).toBeNull()
    expect(await t.run((ctx) => ctx.db.query("pieceRatings").collect())).toEqual([])
  })
})
