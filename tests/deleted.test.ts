// @vitest-environment node
// RECENTLY DELETED (convex/deleted.ts): what's deleted is out of the closet
// and out of everyone's sight at once, can be put back as it was for 30 days,
// and then goes for good, photos and all.
import { convexTest } from "convex-test"
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import { registerCore } from "@convex-dev/auth/test"
import { registerGoogleOauth } from "@convex-dev/auth/components/google/test"
import { registerAppleOauth } from "@convex-dev/auth/components/apple/test"
import schema from "../convex/schema"
import { api, internal } from "../convex/_generated/api"
import type { Id } from "../convex/_generated/dataModel"
import { DAYS_KEPT } from "../convex/daysKept"
import { MOST_KEPT } from "../convex/deleted"
import { binOf } from "../convex/device"

const modules = import.meta.glob("../convex/**/*.*s")
const key = (letter: string) => letter.repeat(25)
const [ANN, BEN, NEW] = ["1", "2", "3"].map(key)
const DAY = 24 * 60 * 60 * 1000

function backend() {
  const t = convexTest(schema, modules)
  registerCore(t as never)
  registerGoogleOauth(t as never)
  registerAppleOauth(t as never)
  return t
}
type T = ReturnType<typeof backend>

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date("2026-12-10T12:00:00Z"))
})
afterEach(() => vi.useRealTimers())
// Days going by, with what's done every day done at the end of them
// (convex/crons.ts), and whatever that starts.
async function later(t: T, days: number) {
  vi.advanceTimersByTime(days * DAY + 1000)
  await t.mutation(internal.deleted.sweep, {})
  await t.finishAllScheduledFunctions(vi.runAllTimers)
}

let n = 0
const store = (t: T, owner: string) =>
  t.run(async (ctx) => {
    const file = await ctx.storage.store(new Blob([new Uint8Array(64).fill(++n % 250)], { type: "image/png" }))
    await ctx.db.insert("fileOwners", { file, owner })
    return file
  })
const piece = async (t: T, owner: string, name: string, more: object = {}) => {
  const frontImageId = await store(t, owner)
  return await t.run((ctx) => ctx.db.insert("items", { owner, category: "SHIRTS", code: "SH-01", name, createdAt: 1, timesWorn: 3, frontImageId, ...more }))
}
const outfitOf = async (t: T, owner: string, shirtId: Id<"items">, more: object = {}) => {
  const pictureId = await store(t, owner)
  return await t.run((ctx) => ctx.db.insert("outfits", { owner, shirtId, accessoryIds: [], createdAt: 2, name: "Friday", analyzedAt: 1, rating: 4, pictureId, ...more }))
}
const files = (t: T) => t.run(async (ctx) => (await ctx.db.system.query("_storage").collect()).length)
const closet = async (t: T, device: string) => (await t.query(api.items.getAllItems, { device })).map((item) => item.name)
const bin = async (t: T, device: string) => (await t.query(api.deleted.list, { device })).map(({ kind, name }) => `${kind} ${name}`)

describe("a deleted piece", () => {
  test("leaves the closet, and comes back as it was", async () => {
    const t = backend()
    const tee = await piece(t, ANN, "Tee", { brand: "Uniqlo", itemValue: "$20" })
    const outfit = await outfitOf(t, ANN, tee)
    await t.mutation(api.items.deleteItem, { device: ANN, id: tee })

    expect(await closet(t, ANN)).toEqual([])
    expect(await t.query(api.items.getItem, { device: ANN, id: tee })).toBeNull()
    const [there] = await t.query(api.deleted.list, { device: ANN })
    expect(there).toMatchObject({ id: tee, kind: "PIECE", name: "Tee" })
    expect(Math.abs(there.goesAt - Date.now() - DAYS_KEPT * DAY)).toBeLessThan(DAY)
    expect(there.pictureUrl).toBeTruthy()
    // Its outfit's shown without it, and is to be rated without it.
    expect((await t.query(api.outfits.getOutfit, { device: ANN, id: outfit }))?.pieces).toEqual([])
    // Its photo's kept; the outfit's picture, which had it in, isn't.
    expect(await files(t)).toBe(1)

    await t.mutation(api.deleted.putBack, { device: ANN, kind: "PIECE", id: tee })
    expect(await bin(t, ANN)).toEqual([])
    const back = await t.run((ctx) => ctx.db.get(tee))
    expect(back).toMatchObject({ owner: ANN, name: "Tee", brand: "Uniqlo", itemValue: "$20", timesWorn: 3 })
    expect(back?.deletedAt).toBeUndefined()
    expect((await t.query(api.outfits.getOutfit, { device: ANN, id: outfit }))?.pieces.map(({ name }) => name)).toEqual(["Tee"])
    // And the 30 days that were counting don't take it.
    await later(t, DAYS_KEPT + 1)
    expect(await closet(t, ANN)).toEqual(["Tee"])
  })

  test("goes for good after 30 days, its photo with it", async () => {
    const t = backend()
    const tee = await piece(t, ANN, "Tee")
    await t.mutation(api.items.deleteItem, { device: ANN, id: tee })
    await later(t, DAYS_KEPT - 1)
    expect(await bin(t, ANN)).toEqual(["PIECE Tee"])
    await later(t, 1)
    expect(await bin(t, ANN)).toEqual([])
    expect(await t.run((ctx) => ctx.db.get(tee))).toBeNull()
    expect(await files(t)).toBe(0)
    expect(await t.run(async (ctx) => (await ctx.db.query("fileOwners").collect()).length)).toBe(0)
    await expect(t.mutation(api.deleted.putBack, { device: ANN, kind: "PIECE", id: tee })).rejects.toThrow("for good")
  })

  test("a hundred due at once all go", async () => {
    const t = backend()
    for (let i = 0; i < 90; i++) await t.mutation(api.items.deleteItem, { device: i % 2 ? ANN : BEN, id: await piece(t, i % 2 ? ANN : BEN, `Tee ${i}`) })
    await piece(t, ANN, "Keep")
    await later(t, DAYS_KEPT)
    expect([await bin(t, ANN), await bin(t, BEN), await closet(t, ANN), await files(t)]).toEqual([[], [], ["Keep"], 1])
  })

  test("put back and deleted again has its 30 days afresh", async () => {
    const t = backend()
    const tee = await piece(t, ANN, "Tee")
    await t.mutation(api.items.deleteItem, { device: ANN, id: tee })
    await later(t, 20)
    await t.mutation(api.deleted.putBack, { device: ANN, kind: "PIECE", id: tee })
    await t.mutation(api.items.deleteItem, { device: ANN, id: tee })
    await later(t, 15)
    expect(await bin(t, ANN)).toEqual(["PIECE Tee"])
    await later(t, 15)
    expect(await bin(t, ANN)).toEqual([])
  })

  test("is out of everyone's sight at once", async () => {
    const t = backend()
    const tee = await piece(t, ANN, "Tee")
    const token = "a".repeat(20)
    await t.mutation(api.pieceShare.sharePiece, { device: ANN, id: tee, token, showPrice: true } as never)
    await t.mutation(api.pieceShare.ratePiece, { device: BEN, token, stars: 5 })
    await t.run(async (ctx) => void (await ctx.db.insert("users", { service: "google", closet: ANN, createdAt: 1 })))
    await t.mutation(api.profiles.save, { device: ANN, username: "ann", name: "", bio: "", isPrivate: false, showCalendar: true })
    await t.mutation(api.posts.add, { device: ANN, itemId: tee, caption: "", canLike: true, canRate: true })
    expect((await t.query(api.posts.list, { device: BEN, username: "ann", limit: 9 }))).not.toBeNull()

    await t.mutation(api.items.deleteItem, { device: ANN, id: tee })
    expect(await t.query(api.pieceShare.sharedPiece, { token })).toBeNull()
    expect(await t.run(async (ctx) => [(await ctx.db.query("posts").collect()).length, (await ctx.db.query("pieceRatings").collect()).length])).toEqual([0, 0])
    // Put back, it's private again.
    await t.mutation(api.deleted.putBack, { device: ANN, kind: "PIECE", id: tee })
    expect(await t.query(api.pieceShare.sharedPiece, { token })).toBeNull()
    expect(await t.run(async (ctx) => (await ctx.db.query("posts").collect()).length)).toBe(0)
  })
})

describe("a deleted outfit", () => {
  test("comes back with its days, its selfie and its place in a collection", async () => {
    const t = backend()
    const tee = await piece(t, ANN, "Tee")
    const outfit = await outfitOf(t, ANN, tee, { shareToken: "b".repeat(20), timesWorn: 1 })
    const selfieId = await store(t, ANN)
    await t.run(async (ctx) => {
      await ctx.db.insert("wears", { owner: ANN, outfitId: outfit, day: "2026-12-09", at: 1, selfieId })
      await ctx.db.insert("collections", { owner: ANN, name: "Work", outfitIds: [outfit], createdAt: 1 })
    })
    const wears = () => t.query(api.wears.getWears, { device: ANN, from: "2026-12-01", to: "2026-12-31" } as never) as Promise<unknown[]>
    const inWork = async () => (await t.query(api.collections.getCollections, { device: ANN }))[0].outfitIds
    const before = JSON.stringify(await wears())

    await t.mutation(api.outfits.deleteOutfit, { device: ANN, id: outfit })
    expect(await bin(t, ANN)).toEqual(["OUTFIT Friday"])
    expect((await t.query(api.outfits.getAllOutfits, { device: ANN })).length).toBe(0)
    expect(JSON.stringify(await wears())).not.toContain("2026-12-09")
    expect(await inWork()).toEqual([])
    expect(await t.query(api.outfits.sharedOutfit, { token: "b".repeat(20) })).toBeNull()

    await t.mutation(api.deleted.putBack, { device: ANN, kind: "OUTFIT", id: outfit })
    expect(JSON.stringify(await wears())).toBe(before)
    expect(await inWork()).toEqual([outfit])
    expect(await t.run((ctx) => ctx.db.get(outfit))).toMatchObject({ owner: ANN, name: "Friday", rating: 4, timesWorn: 1 })
    expect(await files(t)).toBe(3)
  })

  test("goes for good with everything of it", async () => {
    const t = backend()
    const tee = await piece(t, ANN, "Tee")
    const outfit = await outfitOf(t, ANN, tee)
    const selfieId = await store(t, ANN)
    await t.run(async (ctx) => {
      await ctx.db.insert("wears", { owner: ANN, outfitId: outfit, day: "2026-12-09", at: 1, selfieId })
      await ctx.db.insert("collections", { owner: ANN, name: "Work", outfitIds: [outfit], createdAt: 1 })
    })
    await t.mutation(api.outfits.deleteOutfit, { device: ANN, id: outfit })
    await later(t, DAYS_KEPT)
    // Only the tee's photo.
    expect(await files(t)).toBe(1)
    expect(await t.run(async (ctx) => [(await ctx.db.query("wears").collect()).length, (await ctx.db.query("collections").first())!.outfitIds])).toEqual([0, []])
  })
})

describe("the list", () => {
  test("is only ever your own", async () => {
    const t = backend()
    const tee = await piece(t, ANN, "Tee")
    await t.mutation(api.items.deleteItem, { device: ANN, id: tee })
    expect(await bin(t, BEN)).toEqual([])
    await expect(t.mutation(api.deleted.putBack, { device: BEN, kind: "PIECE", id: tee })).rejects.toThrow("for good")
    await t.mutation(api.deleted.empty, { device: BEN })
    expect(await bin(t, ANN)).toEqual(["PIECE Tee"])
    // A bin's name isn't a key.
    await expect(t.query(api.items.getAllItems, { device: binOf(ANN) })).rejects.toThrow("key isn't valid")
  })

  test("doesn't have the demo's pieces, or outfits made with them", async () => {
    const t = backend()
    const example = await piece(t, ANN, "Demo tee", { example: true })
    const outfit = await outfitOf(t, ANN, example)
    await t.mutation(api.outfits.deleteOutfit, { device: ANN, id: outfit })
    await t.mutation(api.items.deleteItem, { device: ANN, id: example })
    expect(await bin(t, ANN)).toEqual([])
    expect(await files(t)).toBe(0)
  })

  test("DELETE ALL NOW empties it, and nothing else", async () => {
    const t = backend()
    await piece(t, ANN, "Keep")
    for (let i = 0; i < 45; i++) await t.mutation(api.items.deleteItem, { device: ANN, id: await piece(t, ANN, `Tee ${i}`) })
    expect((await bin(t, ANN)).length).toBe(45)
    await t.mutation(api.deleted.empty, { device: ANN })
    // The rest go in batches of their own.
    await t.finishAllScheduledFunctions(vi.runAllTimers)
    expect(await bin(t, ANN)).toEqual([])
    expect(await closet(t, ANN)).toEqual(["Keep"])
    expect(await files(t)).toBe(1)
  })

  test("keeps only so many, the latest", async () => {
    const t = backend()
    for (let i = 0; i < MOST_KEPT + 2; i++) {
      vi.advanceTimersByTime(1000)
      await t.mutation(api.items.deleteItem, { device: ANN, id: await piece(t, ANN, `Tee ${i}`) })
    }
    const kept = await bin(t, ANN)
    expect(kept.length).toBe(MOST_KEPT)
    expect(kept[0]).toBe(`PIECE Tee ${MOST_KEPT + 1}`)
    expect(kept).not.toContain("PIECE Tee 1")
    expect(await files(t)).toBe(MOST_KEPT)
  })

  test("goes with the closet: to a new code, and when it's all deleted", async () => {
    const t = backend()
    const tee = await piece(t, ANN, "Tee")
    const outfit = await outfitOf(t, ANN, tee)
    await t.run(async (ctx) => void (await ctx.db.insert("wears", { owner: ANN, outfitId: outfit, day: "2026-12-09", at: 1 })))
    await t.mutation(api.outfits.deleteOutfit, { device: ANN, id: outfit })
    await t.mutation(api.items.deleteItem, { device: ANN, id: tee })
    await t.mutation(api.accounts.changeKey, { device: ANN, to: NEW })
    expect(await bin(t, ANN)).toEqual([])
    expect((await bin(t, NEW)).sort()).toEqual(["OUTFIT Friday", "PIECE Tee"])

    await t.mutation(api.closet.remove, { device: NEW })
    await later(t, 0.001)
    expect(await t.run(async (ctx) => (await Promise.all((["items", "outfits", "wears", "fileOwners"] as const).map((table) => ctx.db.query(table).collect()))).flat().length)).toBe(0)
    expect(await files(t)).toBe(0)
  })

  test("isn't in a backup, and one doesn't clear it", async () => {
    const t = backend()
    const tee = await piece(t, ANN, "Tee")
    await t.mutation(api.items.deleteItem, { device: ANN, id: tee })
    const page = await t.query(api.backup.exportPage, { device: ANN, table: "items", paginationOpts: { numItems: 10, cursor: null } })
    expect(page.docs).toEqual([])
    // A made-up backup can't say something's been deleted.
    await t.mutation(api.backup.restoreBackup, { device: ANN, files: [], tables: [{ table: "items", docs: [{ _id: "x", _creationTime: 1, category: "SHIRTS", code: "SH-01", name: "Back", createdAt: 1, deletedAt: 5 }] }] })
    expect(await closet(t, ANN)).toEqual(["Back"])
    expect(await t.run(async (ctx) => (await ctx.db.query("items").collect()).filter((item) => item.deletedAt !== undefined).map(({ name }) => name))).toEqual(["Tee"])
    expect(await bin(t, ANN)).toEqual(["PIECE Tee"])
  })
})
