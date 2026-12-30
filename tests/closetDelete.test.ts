// @vitest-environment node
// DELETE MY CLOSET (convex/closet.ts): everything of someone goes, and
// nothing of anyone else's.
import { convexTest } from "convex-test"
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import { registerCore } from "@convex-dev/auth/test"
import { registerGoogleOauth } from "@convex-dev/auth/components/google/test"
import { registerAppleOauth } from "@convex-dev/auth/components/apple/test"
import schema from "../convex/schema"
import { api, internal } from "../convex/_generated/api"
import type { Id } from "../convex/_generated/dataModel"

const modules = import.meta.glob("../convex/**/*.*s")
const key = (letter: string) => letter.repeat(25)
const [ANN, BEN] = ["1", "2"].map(key)

function backend() {
  const t = convexTest(schema, modules)
  registerCore(t as never)
  registerGoogleOauth(t as never)
  registerAppleOauth(t as never)
  return t
}
type T = ReturnType<typeof backend>

beforeEach(() => vi.useFakeTimers())
afterEach(() => vi.useRealTimers())
const settle = (t: T) => t.finishAllScheduledFunctions(vi.runAllTimers)

// A row in every table a closet can be in, its profile followed and following.
async function full(t: T, owner: string, username: string) {
  const ids = await t.run(async (ctx) => {
    const store = (n: number) => ctx.storage.store(new Blob([new Uint8Array(64).fill(n)], { type: "image/png" }))
    const claimed = async (n: number) => {
      const file = await store(n)
      await ctx.db.insert("fileOwners", { owner, file } as never)
      return file
    }
    const shirt = await ctx.db.insert("items", { owner, category: "SHIRTS", code: "SH-01", name: "Tee", createdAt: 1, frontImageId: await claimed(1), backImageId: await claimed(2), frontSmallId: await claimed(3) })
    const outfit = await ctx.db.insert("outfits", { owner, shirtId: shirt, accessoryIds: [], createdAt: 2, pictureId: await claimed(4) } as never) as Id<"outfits">
    await ctx.db.insert("wears", { owner, outfitId: outfit, day: "2026-12-10", at: 1, selfieId: await claimed(5) })
    await ctx.db.insert("collections", { owner, name: "Work", outfitIds: [outfit], createdAt: 1 } as never)
    await ctx.db.insert("bodyProfile", { owner, heightCm: 180, updatedAt: 1 } as never)
    await ctx.db.insert("sizeCharts", { owner, imageId: await claimed(6), garmentType: "SHIRT", createdAt: 1 } as never)
    await ctx.db.insert("aiChoices", { owner, on: true, at: 1 })
    await ctx.db.insert("enhancements", { owner, item: shirt, side: "front", of: await claimed(8), step: "made", raw: await claimed(9), at: 1 })
    // Uploaded, and in nothing.
    await claimed(7)
    return { shirt, outfit }
  })
  await t.run(async (ctx) => void (await ctx.db.insert("users", { service: "google", closet: owner, createdAt: 1 })))
  await t.mutation(api.profiles.save, { device: owner, username, name: "", bio: "", isPrivate: false, showCalendar: true })
  await t.mutation(api.posts.add, { device: owner, itemId: ids.shirt, caption: "", canLike: true, canRate: true })
  await t.run(async (ctx) => {
    for (const user of await ctx.db.query("users").collect()) await ctx.db.delete(user._id)
  })
  return ids
}

// Every row anywhere that has this key in it, by table.
const leftOf = (t: T, owner: string) =>
  t.run(async (ctx) => {
    const left: Record<string, number> = {}
    for (const table of Object.keys(schema.tables)) {
      const rows = (await ctx.db.query(table as "items").collect()).filter((row) => JSON.stringify(row).includes(owner))
      if (rows.length) left[table] = rows.length
    }
    return left
  })
const files = (t: T) => t.run(async (ctx) => (await ctx.db.system.query("_storage").collect()).length)

describe("deleting a closet", () => {
  test("leaves nothing of it, and all of everyone else's", async () => {
    const t = backend()
    const ann = await full(t, ANN, "ann")
    const ben = await full(t, BEN, "ben")
    await t.mutation(api.follows.follow, { device: ANN, username: "ben" })
    await t.mutation(api.follows.follow, { device: BEN, username: "ann" })
    await t.run(async (ctx) => {
      const post = (await ctx.db.query("posts").collect()).find(({ owner }) => owner === BEN)!
      await ctx.db.insert("visitorRatings", { outfitId: ben.outfit, rater: ANN, stars: 4, ratedAt: 1 })
      await ctx.db.insert("visitorRatings", { outfitId: ann.outfit, rater: BEN, stars: 5, ratedAt: 1 })
      await ctx.db.insert("pieceRatings", { itemId: ben.shirt, rater: ANN, stars: 4, ratedAt: 1 })
      await ctx.db.insert("blocks", { owner: "3".repeat(25), blocked: ANN })
      void post
    })
    const post = await t.run(async (ctx) => (await ctx.db.query("posts").collect()).find(({ owner }) => owner === BEN)!._id)
    await t.mutation(api.posts.like, { device: ANN, id: post, liked: true })
    const before = await leftOf(t, BEN)
    expect(await files(t)).toBe(18)

    await t.mutation(api.closet.remove, { device: ANN })
    // What anyone else could see is gone before the rest is.
    expect(await t.query(api.profiles.view, { device: BEN, username: "ann" })).toBeNull()
    await settle(t)

    expect(await leftOf(t, ANN)).toEqual({})
    expect(await files(t)).toBe(9)
    // Ben has all he had, but for what he gave hers.
    expect(await leftOf(t, BEN)).toEqual({ ...before, visitorRatings: undefined, reactions: undefined, follows: undefined })
    expect(await t.query(api.profiles.view, { device: BEN, username: "ben" })).toMatchObject({ followers: 0, following: 0 })
    expect(await t.run(async (ctx) => (await ctx.db.get(post))?.likes ?? 0)).toBe(0)
    expect(await t.query(api.accounts.closetExists, { device: ANN })).toBe(false)
  })

  test("a big one goes a batch at a time", async () => {
    const t = backend()
    await t.run(async (ctx) => {
      for (let i = 0; i < 130; i++) {
        const file = await ctx.storage.store(new Blob([new Uint8Array(8).fill(i)]))
        await ctx.db.insert("fileOwners", { owner: ANN, file } as never)
        await ctx.db.insert("items", { owner: ANN, category: "SHIRTS", code: `SH-${i}`, createdAt: i, frontImageId: file })
      }
    })
    await t.mutation(api.closet.remove, { device: ANN })
    expect((await leftOf(t, ANN)).items).toBe(90)
    await settle(t)
    expect(await leftOf(t, ANN)).toEqual({})
    expect(await files(t)).toBe(0)
  })

  test("the demo's photos stay for everyone else's demo", async () => {
    const t = backend()
    await full(t, BEN, "ben")
    await t.mutation(internal.sample.publish, { code: "22222-22222-22222-22222-22222" })
    await t.mutation(api.sample.loadSample, { device: ANN })
    await t.mutation(api.closet.remove, { device: ANN })
    // And its publisher's own.
    await t.mutation(api.closet.remove, { device: BEN })
    await settle(t)
    expect(await leftOf(t, BEN)).toEqual({})
    await t.mutation(api.sample.loadSample, { device: "4".repeat(25) })
    for (const piece of await t.query(api.items.getAllItems, { device: "4".repeat(25) })) expect(piece.frontImageUrl).not.toBeNull()
  })

  test("a closet on an account takes being signed in to it", async () => {
    const t = backend()
    await full(t, ANN, "ann")
    await t.run(async (ctx) => void (await ctx.db.insert("users", { service: "google", closet: ANN, createdAt: 1 })))
    await expect(t.mutation(api.closet.remove, { device: ANN })).rejects.toThrow("Sign in to this closet's account first")
    await settle(t)
    expect(await t.query(api.items.getAllItems, { device: ANN })).toHaveLength(1)
    expect(await t.query(api.profiles.view, { device: BEN, username: "ann" })).not.toBeNull()
  })

  test("a report it made is still looked at, without who made it", async () => {
    const t = backend()
    await full(t, ANN, "ann")
    await full(t, BEN, "ben")
    await t.mutation(api.reports.send, { device: ANN, username: "ben", reason: "hate" })
    await t.mutation(api.closet.remove, { device: ANN })
    await settle(t)
    expect(await leftOf(t, ANN)).toEqual({})
    const [report] = await t.run((ctx) => ctx.db.query("reports").collect())
    expect(report).toMatchObject({ username: "ben", reason: "hate" })
    expect(report.done).toBeUndefined()
  })
})
