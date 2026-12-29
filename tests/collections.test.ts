// Collections of outfits you make yourself (convex/collections.ts): + OTHER
// under COLLECTIONS on the outfits page, filled when it's made, from its •••
// menu, or from an outfit card's ADD TO COLLECTION.
import { convexTest } from "convex-test"
import { describe, expect, test } from "vitest"
import schema from "../convex/schema"
import { api } from "../convex/_generated/api"
import type { Id } from "../convex/_generated/dataModel"

const modules = import.meta.glob("../convex/**/*.*s")
type T = ReturnType<typeof convexTest>

const A = "A".repeat(25)
const B = "B".repeat(25)

// An outfit of `owner`'s (its pieces don't matter here).
const outfit = (t: T, owner: string, name: string) =>
  t.run((ctx) => ctx.db.insert("outfits", { owner, accessoryIds: [], createdAt: 1, name }))
const mine = (t: T, device = A) => t.query(api.collections.getCollections, { device })

describe("collections of your own", () => {
  test("made with a name and outfits; only your own outfits go in, once each", async () => {
    const t = convexTest(schema, modules)
    const one = await outfit(t, A, "One")
    const two = await outfit(t, A, "Two")
    const theirs = await outfit(t, B, "Theirs")
    const id = await t.mutation(api.collections.saveCollection, {
      device: A,
      name: "  Summer   fits ",
      outfitIds: [one, theirs, two, one],
    })
    expect(await mine(t)).toEqual([{ _id: id, name: "Summer fits", createdAt: expect.any(Number), outfitIds: [one, two] }])
    // Another device doesn't see it.
    expect(await mine(t, B)).toEqual([])
  })

  test("needs a name, and one you haven't used", async () => {
    const t = convexTest(schema, modules)
    await expect(t.mutation(api.collections.saveCollection, { device: A, name: "   ", outfitIds: [] })).rejects.toThrow(
      "Give the collection a name"
    )
    const first = await t.mutation(api.collections.saveCollection, { device: A, name: "Date night", outfitIds: [] })
    await expect(t.mutation(api.collections.saveCollection, { device: A, name: "DATE NIGHT", outfitIds: [] })).rejects.toThrow(
      "You already have a collection called DATE NIGHT"
    )
    // Saving it again under its own name is fine, and another device can use it.
    await t.mutation(api.collections.saveCollection, { device: A, id: first, name: "Date Night", outfitIds: [] })
    await t.mutation(api.collections.saveCollection, { device: B, name: "Date night", outfitIds: [] })
    expect((await mine(t)).map((c) => c.name)).toEqual(["Date Night"])
  })

  test("renamed and refilled from its ••• menu; only by its own device", async () => {
    const t = convexTest(schema, modules)
    const one = await outfit(t, A, "One")
    const two = await outfit(t, A, "Two")
    const id = await t.mutation(api.collections.saveCollection, { device: A, name: "Work", outfitIds: [one] })
    await t.mutation(api.collections.saveCollection, { device: A, id, name: "Office", outfitIds: [two] })
    expect(await mine(t)).toMatchObject([{ _id: id, name: "Office", outfitIds: [two] }])
    await expect(t.mutation(api.collections.saveCollection, { device: B, id, name: "Mine now", outfitIds: [] })).rejects.toThrow(
      "Collection not found"
    )
  })

  test("an outfit added from its card, and taken out again", async () => {
    const t = convexTest(schema, modules)
    const one = await outfit(t, A, "One")
    const two = await outfit(t, A, "Two")
    const id = await t.mutation(api.collections.saveCollection, { device: A, name: "Travel", outfitIds: [one] })
    await t.mutation(api.collections.setInCollection, { device: A, id, outfitId: two, inIt: true })
    await t.mutation(api.collections.setInCollection, { device: A, id, outfitId: two, inIt: true })
    expect((await mine(t))[0].outfitIds).toEqual([one, two])
    await t.mutation(api.collections.setInCollection, { device: A, id, outfitId: one, inIt: false })
    expect((await mine(t))[0].outfitIds).toEqual([two])
    const theirs = await outfit(t, B, "Theirs")
    await expect(t.mutation(api.collections.setInCollection, { device: A, id, outfitId: theirs, inIt: true })).rejects.toThrow(
      "Outfit not found"
    )
    await expect(t.mutation(api.collections.setInCollection, { device: B, id, outfitId: theirs, inIt: true })).rejects.toThrow(
      "Collection not found"
    )
  })

  test("a deleted outfit leaves its collections; a deleted collection leaves its outfits", async () => {
    const t = convexTest(schema, modules)
    const one = await outfit(t, A, "One")
    const two = await outfit(t, A, "Two")
    const id = await t.mutation(api.collections.saveCollection, { device: A, name: "Weekend", outfitIds: [one, two] })
    await t.mutation(api.outfits.deleteOutfit, { device: A, id: one })
    expect((await mine(t))[0].outfitIds).toEqual([two])
    // It's in it still, should it be put back, until it's gone for good.
    await t.mutation(api.deleted.empty, { device: A })
    expect(await t.run(async (ctx) => (await ctx.db.get(id))?.outfitIds)).toEqual([two])
    await t.mutation(api.collections.deleteCollection, { device: B, id })
    expect(await mine(t)).toHaveLength(1)
    await t.mutation(api.collections.deleteCollection, { device: A, id })
    expect(await mine(t)).toEqual([])
    expect(await t.run((ctx) => ctx.db.get(two as Id<"outfits">))).not.toBeNull()
  })

  test("listed oldest first", async () => {
    const t = convexTest(schema, modules)
    for (const name of ["First", "Second", "Third"]) {
      await t.mutation(api.collections.saveCollection, { device: A, name, outfitIds: [] })
    }
    expect((await mine(t)).map((c) => c.name)).toEqual(["First", "Second", "Third"])
  })
})
