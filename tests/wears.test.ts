// @vitest-environment node
// The calendar of worn outfits (convex/wears.ts): days logged and taken
// back, what they count, the days an outfit worn before the calendar gets,
// time zones, and fit selfies, which only their closet sees and which never
// take anyone else's photo with them.
import { convexTest } from "convex-test"
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import schema from "../convex/schema"
import { api } from "../convex/_generated/api"
import type { Id } from "../convex/_generated/dataModel"
import { MOST_A_DAY, SELFIES_A_DAY } from "../convex/wears"

const modules = import.meta.glob("../convex/**/*.*s")
type T = ReturnType<typeof convexTest>

const A = "A".repeat(25)
const B = "B".repeat(25)
// 15 June 2026, 3pm UTC: 8am in California (UTC-7, offset 420), and already
// 1am on the 16th in Sydney (UTC+10, offset -600).
const NOW = Date.parse("2026-06-15T15:00:00Z")
const LA = 420
const SYDNEY = -600

beforeEach(() => {
  vi.useFakeTimers({ now: NOW })
})
afterEach(() => {
  vi.useRealTimers()
})

// A closet with two pieces and an outfit made of them (and one more piece
// not in it), straight into the tables, with nothing to run.
async function closet(t: T, device = A) {
  return await t.run(async (ctx) => {
    const piece = (code: string) => ctx.db.insert("items", { owner: device, category: "SHIRTS", code, createdAt: 1 } as never)
    const shirt = await piece("SH-01")
    const pants = await piece("PA-01")
    const other = await piece("SH-02")
    const outfit = await ctx.db.insert("outfits", { owner: device, shirtId: shirt, pantsId: pants, accessoryIds: [], createdAt: 2 } as never)
    return { shirt, pants, other, outfit }
  })
}

async function counts(t: T, c: Awaited<ReturnType<typeof closet>>) {
  return await t.run(async (ctx) => {
    const outfit = (await ctx.db.get(c.outfit))!
    const worn = async (id: Id<"items">) => (await ctx.db.get(id))?.timesWorn ?? 0
    return {
      times: outfit.timesWorn ?? 0,
      last: outfit.lastWornAt,
      previous: outfit.previousWornAt,
      pieces: [await worn(c.shirt), await worn(c.pants), await worn(c.other)],
    }
  })
}

const days = async (t: T, device = A, from = "2026-01-01", to = "2026-12-31") =>
  (await t.query(api.wears.getWears, { device, from, to })).map((wear) => wear.day)

describe("an outfit made for a day", () => {
  // What NEW OUTFIT on a day of the calendar saves.
  async function pieces(t: T, device = A) {
    return await t.run(async (ctx) => {
      const piece = (category: string, code: string) => ctx.db.insert("items", { owner: device, category, code, createdAt: 1 } as never)
      return { shirtId: await piece("SHIRTS", "SH-01"), pantsId: await piece("PANTS", "PA-01"), shoesId: await piece("SHOES", "SO-01"), accessoryIds: [] }
    })
  }
  const saved = (t: T) => t.run(async (ctx) => await ctx.db.query("outfits").collect())

  test("is on the day as it's saved, worn once, and so are its pieces", async () => {
    const t = convexTest(schema, modules)
    const made = await pieces(t)
    const id = await t.mutation(api.outfits.createOutfit, { device: A, ...made, wornOn: { day: "2026-06-10", tzOffset: LA } })
    expect((await t.query(api.wears.getWears, { device: A, from: "2026-06-01", to: "2026-06-30" })).map(({ day, outfitId }) => [day, outfitId])).toEqual([
      ["2026-06-10", id],
    ])
    expect((await saved(t))[0]).toMatchObject({ timesWorn: 1, lastWornAt: Date.parse("2026-06-10T19:00:00Z") })
    expect((await t.run((ctx) => ctx.db.get(made.shirtId)))?.timesWorn).toBe(1)
  })

  test("isn't saved at all if the day can't take it", async () => {
    const t = convexTest(schema, modules)
    const made = await pieces(t)
    const make = (day: string) => t.mutation(api.outfits.createOutfit, { device: A, ...made, wornOn: { day, tzOffset: LA } })
    await expect(make("2026-06-16")).rejects.toThrow("That day hasn't happened yet")
    await expect(make("2026-02-30")).rejects.toThrow("That isn't a day")
    expect(await saved(t)).toEqual([])
    for (let i = 0; i < MOST_A_DAY; i++) await make("2026-06-10")
    await expect(make("2026-06-10")).rejects.toThrow("A day can have up to")
    expect(await saved(t)).toHaveLength(MOST_A_DAY)
  })

  test("without a day, isn't worn", async () => {
    const t = convexTest(schema, modules)
    await t.mutation(api.outfits.createOutfit, { device: A, ...(await pieces(t)) })
    expect(await days(t)).toEqual([])
    expect((await saved(t))[0].timesWorn).toBeUndefined()
  })
})

describe("logging a day", () => {
  test("counts once for the outfit and each of its pieces, and is taken back", async () => {
    const t = convexTest(schema, modules)
    const c = await closet(t)
    await t.mutation(api.wears.logWearOn, { device: A, id: c.outfit, day: "2026-06-10", tzOffset: LA })
    // Midday there, that day.
    expect(await counts(t, c)).toEqual({ times: 1, last: Date.parse("2026-06-10T19:00:00Z"), previous: undefined, pieces: [1, 1, 0] })
    // The same day again: still once.
    await t.mutation(api.wears.logWearOn, { device: A, id: c.outfit, day: "2026-06-10", tzOffset: LA })
    expect((await counts(t, c)).times).toBe(1)

    // Today: now. Last today, and the 10th before it.
    await t.mutation(api.wears.logWearOn, { device: A, id: c.outfit, day: "2026-06-15", tzOffset: LA })
    const twice = await counts(t, c)
    expect(twice).toMatchObject({ times: 2, previous: Date.parse("2026-06-10T19:00:00Z"), pieces: [2, 2, 0] })
    expect(twice.last! - NOW).toBeLessThan(1000)
    expect(await days(t)).toEqual(["2026-06-10", "2026-06-15"])

    // Taking the 10th back leaves today.
    await t.mutation(api.wears.unlogWearOn, { device: A, id: c.outfit, day: "2026-06-10", tzOffset: LA })
    const once = await counts(t, c)
    expect(once).toMatchObject({ times: 1, last: twice.last, pieces: [1, 1, 0] })
    expect(once.previous).toBeUndefined()
    await t.mutation(api.wears.unlogWearOn, { device: A, id: c.outfit, day: "2026-06-15", tzOffset: LA })
    expect(await counts(t, c)).toEqual({ times: 0, last: undefined, previous: undefined, pieces: [0, 0, 0] })
    expect(await days(t)).toEqual([])
  })

  test("goes by the day where the phone is, and never a day still to come there", async () => {
    const t = convexTest(schema, modules)
    const c = await closet(t)
    const log = (day: string, tzOffset: number) => t.mutation(api.wears.logWearOn, { device: A, id: c.outfit, day, tzOffset })
    // It's already the 16th in Sydney, but not in California.
    await log("2026-06-16", SYDNEY)
    await expect(log("2026-06-17", SYDNEY)).rejects.toThrow("That day hasn't happened yet")
    await expect(log("2026-06-16", LA)).rejects.toThrow("That day hasn't happened yet")
    expect((await counts(t, c)).last! - NOW).toBeLessThan(1000)
    // Not a day, before the calendar starts, or not a time zone.
    await expect(log("2026-02-30", LA)).rejects.toThrow("That isn't a day")
    await expect(log("15/06/2026", LA)).rejects.toThrow("That isn't a day")
    await expect(log("1999-12-31", LA)).rejects.toThrow("That isn't a day")
    await expect(log("2026-06-10", 2000)).rejects.toThrow("That isn't a time zone")
  })

  test("only on its own closet's outfits, and only so many a day", async () => {
    const t = convexTest(schema, modules)
    const c = await closet(t)
    await expect(t.mutation(api.wears.logWearOn, { device: B, id: c.outfit, day: "2026-06-10", tzOffset: LA })).rejects.toThrow("Outfit not found")
    await t.mutation(api.wears.logWearOn, { device: A, id: c.outfit, day: "2026-06-10", tzOffset: LA })
    // Another closet sees none of it.
    expect(await days(t, B)).toEqual([])
    expect(await days(t, A, "2026-06-11", "2026-06-30")).toEqual([])

    const more = await t.run(async (ctx) =>
      Promise.all(Array.from({ length: MOST_A_DAY }, (_, i) => ctx.db.insert("outfits", { owner: A, accessoryIds: [], createdAt: 10 + i } as never)))
    )
    for (const id of more.slice(0, MOST_A_DAY - 1)) await t.mutation(api.wears.logWearOn, { device: A, id, day: "2026-06-10", tzOffset: LA })
    await expect(
      t.mutation(api.wears.logWearOn, { device: A, id: more[MOST_A_DAY - 1], day: "2026-06-10", tzOffset: LA })
    ).rejects.toThrow(`A day can have up to ${MOST_A_DAY} outfits`)
  })

  test("WORE IT TODAY is today on the calendar", async () => {
    const t = convexTest(schema, modules)
    const c = await closet(t)
    // Midnight where the phone is: California.
    const today = Date.parse("2026-06-15T07:00:00Z")
    await t.mutation(api.outfits.setWornToday, { device: A, id: c.outfit, today, worn: true })
    expect(await days(t)).toEqual(["2026-06-15"])
    await t.mutation(api.outfits.setWornToday, { device: A, id: c.outfit, today, worn: false })
    expect(await days(t)).toEqual([])
  })
})

describe("an outfit worn before the calendar", () => {
  test("gets its days from when it was last worn and the time before, once, counted already", async () => {
    const t = convexTest(schema, modules)
    const c = await closet(t)
    const last = Date.parse("2026-06-12T18:00:00Z")
    const before = Date.parse("2026-05-30T02:00:00Z") // the evening of the 29th in California
    await t.run((ctx) => ctx.db.patch(c.outfit, { lastWornAt: last, previousWornAt: before, timesWorn: 5 }))
    await t.mutation(api.wears.seedWears, { device: A, tzOffset: LA })
    await t.mutation(api.wears.seedWears, { device: A, tzOffset: LA })
    expect(await days(t)).toEqual(["2026-05-29", "2026-06-12"])
    expect(await counts(t, c)).toMatchObject({ times: 5, last, previous: before })

    // Taking back the last leaves the one before as last.
    await t.mutation(api.wears.unlogWearOn, { device: A, id: c.outfit, day: "2026-06-12", tzOffset: LA })
    const after = await counts(t, c)
    expect(after).toMatchObject({ times: 4, last: before })
    expect(after.previous).toBeUndefined()
  })

  test("keeps them when a day's changed before the calendar's opened", async () => {
    const t = convexTest(schema, modules)
    const c = await closet(t)
    const last = Date.parse("2026-06-12T18:00:00Z")
    await t.run((ctx) => ctx.db.patch(c.outfit, { lastWornAt: last, timesWorn: 1 }))
    await t.mutation(api.wears.logWearOn, { device: A, id: c.outfit, day: "2026-06-14", tzOffset: LA })
    expect(await days(t)).toEqual(["2026-06-12", "2026-06-14"])
    expect(await counts(t, c)).toMatchObject({ times: 2, previous: last })
  })
})

describe("a fit selfie", () => {
  const image = (bytes = 2000, type = "image/jpeg") => new Blob([new Uint8Array(bytes).fill(7)], { type })
  const store = (t: T, blob = image()) => t.run((ctx) => ctx.storage.store(blob))
  const exists = (t: T, id: Id<"_storage">) => t.run(async (ctx) => (await ctx.db.system.get("_storage", id)) !== null)
  const set = (t: T, id: Id<"outfits">, selfie: Id<"_storage"> | null, day = "2026-06-14", device = A) =>
    t.mutation(api.wears.setWearSelfie, { device, id, day, selfie })

  test("goes on a day the outfit was worn, replaces the last, and comes off", async () => {
    const t = convexTest(schema, modules)
    const c = await closet(t)
    const first = await store(t)
    // Not worn that day: refused, and the upload goes.
    expect(await set(t, c.outfit, first)).toBe("That outfit wasn't worn that day")
    expect(await exists(t, first)).toBe(false)

    await t.mutation(api.wears.logWearOn, { device: A, id: c.outfit, day: "2026-06-14", tzOffset: LA })
    const second = await store(t)
    expect(await set(t, c.outfit, second)).toBeNull()
    const shown = await t.query(api.wears.getWears, { device: A, from: "2026-06-14", to: "2026-06-14" })
    expect(shown[0].selfieUrl).toEqual(expect.any(String))

    // A new one takes its place, and the old file goes.
    const third = await store(t)
    await set(t, c.outfit, third)
    expect(await exists(t, second)).toBe(false)
    // Off.
    await set(t, c.outfit, null)
    expect(await exists(t, third)).toBe(false)
    expect((await t.query(api.wears.getWears, { device: A, from: "2026-06-14", to: "2026-06-14" }))[0].selfieUrl).toBeNull()
  })

  test("goes with its day, and with its outfit", async () => {
    const t = convexTest(schema, modules)
    const c = await closet(t)
    await t.mutation(api.wears.logWearOn, { device: A, id: c.outfit, day: "2026-06-14", tzOffset: LA })
    await t.mutation(api.wears.logWearOn, { device: A, id: c.outfit, day: "2026-06-13", tzOffset: LA })
    const one = await store(t)
    const two = await store(t)
    await set(t, c.outfit, one, "2026-06-14")
    await set(t, c.outfit, two, "2026-06-13")
    await t.mutation(api.wears.unlogWearOn, { device: A, id: c.outfit, day: "2026-06-14", tzOffset: LA })
    expect(await exists(t, one)).toBe(false)
    await t.mutation(api.outfits.deleteOutfit, { device: A, id: c.outfit })
    await t.mutation(api.deleted.empty, { device: A })
    expect(await exists(t, two)).toBe(false)
    expect(await t.run((ctx) => ctx.db.query("wears").collect())).toEqual([])
  })

  test("is only an image, not too big, and only so many a day", async () => {
    const t = convexTest(schema, modules)
    const c = await closet(t)
    await t.mutation(api.wears.logWearOn, { device: A, id: c.outfit, day: "2026-06-14", tzOffset: LA })
    const pdf = await store(t, image(2000, "application/pdf"))
    expect(await set(t, c.outfit, pdf)).toBe("That photo can't be used")
    expect(await exists(t, pdf)).toBe(false)
    expect(await set(t, c.outfit, await store(t, image(5 * 1024 * 1024)))).toBe("That photo can't be used")
    for (let i = 0; i < SELFIES_A_DAY; i++) expect(await set(t, c.outfit, await store(t))).toBeNull()
    expect(await set(t, c.outfit, await store(t))).toBe(`This device can add up to ${SELFIES_A_DAY} selfies a day`)
    // Another closet can't put one on it.
    await expect(set(t, c.outfit, await store(t), "2026-06-14", B)).rejects.toThrow("Outfit not found")
  })

  test("never takes a photo that wasn't just uploaded: it could be someone else's", async () => {
    const t = convexTest(schema, modules)
    const c = await closet(t)
    await t.mutation(api.wears.logWearOn, { device: A, id: c.outfit, day: "2026-06-14", tzOffset: LA })
    // Someone's photo, from long enough ago, whose id is in a shared page's address.
    const theirs = await store(t)
    vi.setSystemTime(NOW + 20 * 60 * 1000)
    expect(await set(t, c.outfit, theirs)).toBe("That photo can't be used")
    // Refused, and left where it was.
    expect(await exists(t, theirs)).toBe(true)
  })
})
