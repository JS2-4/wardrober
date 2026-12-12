// The example pieces (convex/examples.ts): a new closet's copy of the sample,
// marked as examples, which make way for your own pieces a category at a
// time, taking the outfits made with them along, and go all at once with
// REMOVE EXAMPLE PIECES. The sample's photos stay throughout.
import { convexTest } from "convex-test"
import { describe, expect, test } from "vitest"
import schema from "../convex/schema"
import { api, internal } from "../convex/_generated/api"
import type { Id } from "../convex/_generated/dataModel"

const modules = import.meta.glob("../convex/**/*.*s")
type T = ReturnType<typeof convexTest>

const A = "A".repeat(25)
const B = "B".repeat(25)
const codeOf = (key: string) => key.toLowerCase().replace(/(.{5})(?=.)/g, "$1-")

const file = (t: T, n: number) => t.run((ctx) => ctx.storage.store(new Blob([new Uint8Array(64).fill(n)], { type: "image/png" })))
const exists = (t: T, id: Id<"_storage">) => t.run(async (ctx) => (await ctx.db.system.get("_storage", id)) !== null)

// A sample of two shirts, pants and shoes, with one outfit of each shirt and
// a cap that's in no outfit; loaded into B's closet as its examples.
async function withExamples(t: T) {
  const insert = async (category: string, code: string, n: number) =>
    t.run(async (ctx) =>
      ctx.db.insert("items", { owner: A, category, code, createdAt: n, frontImageId: await ctx.storage.store(new Blob([new Uint8Array(8).fill(n)])) })
    )
  const white = await insert("SHIRTS", "SH-01", 1)
  const black = await insert("SHIRTS", "SH-02", 2)
  const pants = await insert("PANTS", "PT-01", 3)
  const shoes = await insert("SHOES", "SN-01", 4)
  await insert("ACCESSORIES", "AC-01", 5)
  const look = await file(t, 9)
  for (const [shirt, name] of [[white, "White Day"], [black, "Black Night"]] as const) {
    await t.run((ctx) =>
      ctx.db.insert("outfits", { owner: A, shirtId: shirt, pantsId: pants, shoesId: shoes, accessoryIds: [], createdAt: 6, name, lookImageId: look })
    )
  }
  await t.mutation(internal.sample.publish, { code: codeOf(A) })
  await t.mutation(api.sample.loadSample, { device: B })
  return { look }
}

const closetOf = async (t: T) => (await t.query(api.items.getAllItems, { device: B })).map((p) => `${p.code}${p.example ? "*" : ""}`)
const outfitsOf = async (t: T) => (await t.query(api.outfits.getAllOutfits, { device: B })).map((o) => o.name)

describe("example pieces", () => {
  test("a loaded sample is the closet's examples", async () => {
    const t = convexTest(schema, modules)
    await withExamples(t)
    expect(await closetOf(t)).toEqual(["SH-01*", "SH-02*", "PT-01*", "SN-01*", "AC-01*"])
    expect(await t.query(api.examples.exampleCount, { device: B })).toBe(5)
    // The sample itself isn't marked; only the closets that load it are.
    const sample = await t.run((ctx) => ctx.db.query("items").withIndex("by_owner", (q) => q.eq("owner", "sample")).collect())
    expect(sample.every((piece) => piece.example === undefined)).toBe(true)
  })

  test("your first shirt takes the example shirts, and the outfits made with them", async () => {
    const t = convexTest(schema, modules)
    const { look } = await withExamples(t)
    await t.mutation(api.items.createItem, { device: B, category: "SHIRTS", subcategory: "T-SHIRTS", code: "SH-03", frontImageId: await file(t, 7) })

    expect(await closetOf(t)).toEqual(["PT-01*", "SN-01*", "AC-01*", "SH-03"])
    expect(await outfitsOf(t)).toEqual([])
    // The sample's photos and pictures are still there, for everyone else.
    expect(await exists(t, look)).toBe(true)
    expect((await t.query(api.sample.sampleInfo, { device: A }))?.pieces).toBe(5)

    // A second shirt has nothing left to take; pants take the example pants.
    await t.mutation(api.items.createItem, { device: B, category: "SHIRTS", code: "SH-04" })
    await t.mutation(api.items.createItem, { device: B, category: "PANTS", code: "PT-02" })
    expect(await closetOf(t)).toEqual(["SN-01*", "AC-01*", "SH-03", "SH-04", "PT-02"])
  })

  test("an outfit of your own pieces is never touched", async () => {
    const t = convexTest(schema, modules)
    await withExamples(t)
    const mine = await t.mutation(api.items.createItem, { device: B, category: "PANTS", code: "PT-02" })
    const ownOnly = await t.run((ctx) => ctx.db.insert("outfits", { owner: B, pantsId: mine, accessoryIds: [], createdAt: 9, name: "Mine" }))
    await t.mutation(api.items.createItem, { device: B, category: "SHIRTS", code: "SH-03" })
    expect(await outfitsOf(t)).toEqual(["Mine"])
    expect(await t.run((ctx) => ctx.db.get(ownOnly))).not.toBeNull()
  })

  test("REMOVE EXAMPLE PIECES takes them all, and leaves your own", async () => {
    const t = convexTest(schema, modules)
    const { look } = await withExamples(t)
    await t.mutation(api.items.createItem, { device: B, category: "SHOES", code: "SN-02" })
    expect(await t.mutation(api.examples.removeExamplePieces, { device: B })).toBe(4)
    expect(await closetOf(t)).toEqual(["SN-02"])
    expect(await outfitsOf(t)).toEqual([])
    expect(await t.query(api.examples.exampleCount, { device: B })).toBe(0)
    expect(await exists(t, look)).toBe(true)
    // Nothing to remove the second time, and nobody else's examples.
    expect(await t.mutation(api.examples.removeExamplePieces, { device: B })).toBe(0)
    expect(await t.mutation(api.examples.removeExamplePieces, { device: A })).toBe(0)
  })
})
