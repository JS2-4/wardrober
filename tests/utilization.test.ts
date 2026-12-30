// @vitest-environment node
// UTILIZATION on the analytics page: the score, its grade and who gets one
// (app/analytics/utilization.ts), the days it goes by (convex/utilization.ts,
// convex/wears.ts), and the demo's (convex/demoNumbers.ts), which never count
// towards anyone's own.
import { convexTest } from "convex-test"
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import schema from "../convex/schema"
import { api, internal } from "../convex/_generated/api"
import type { Id } from "../convex/_generated/dataModel"
import { demoWears } from "../convex/demoNumbers"
import { addDays, byCategory, dayAt, gradeOf, GRACE, mostWorn, PERIOD, periodStart, underutilized, utilizationOf, type Log, type WearPiece } from "../app/analytics/utilization"

const modules = import.meta.glob("../convex/**/*.*s")
type T = ReturnType<typeof convexTest>

const A = "A".repeat(25)
const B = "B".repeat(25)
const NOW = Date.parse("2026-12-30T18:00:00Z")
const TODAY = "2026-12-30"
const CATEGORIES = ["OUTERWEAR", "SHIRTS", "PANTS", "SHOES", "ACCESSORIES"]
const DAY = 24 * 60 * 60 * 1000

beforeEach(() => {
  vi.stubEnv("TZ", "UTC")
  vi.useFakeTimers({ now: NOW })
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllEnvs()
})

let made = 0
const ago = (days: number) => NOW - days * DAY
const piece = (category: string, more: Partial<WearPiece> = {}): WearPiece => ({ _id: `p${++made}`, category, createdAt: ago(200), timesWorn: 0, ...more })
const some = (n: number, category = "SHIRTS", more: Partial<WearPiece> = {}) => Array.from({ length: n }, () => piece(category, more))
/** What the server would say, of these pieces worn once each. */
const log = (worn: WearPiece[], first: string | null = "2026-01-05", wears = 1): Log => ({ first, pieces: worn.map(({ _id }) => ({ id: _id, wears, last: "2026-12-20" })) })

describe("the score", () => {
  test("is the pieces worn in the last 60 days, each once, of all that count", () => {
    const pieces = some(59)
    const use = utilizationOf(pieces, log(pieces.slice(0, 48), undefined, 9), TODAY)
    expect(use).toMatchObject({ state: "GRADED", percent: 81, grade: "A", of: 59, demo: false, gradedFrom: null })
    expect([use.worn.length, use.unworn.length]).toEqual([48, 11])
  })

  test("is graded A from 80, B from 60, C from 40, and D under that", () => {
    expect([100, 81, 80, 79, 60, 59, 40, 39, 0].map(gradeOf)).toEqual(["A", "A", "A", "B", "B", "C", "C", "D", "D"])
    // By the percent that's shown, so an 80 is never a B.
    const pieces = some(152)
    expect(utilizationOf(pieces, log(pieces.slice(0, 121)), TODAY)).toMatchObject({ percent: 80, grade: "A" })
    const never = some(4)
    expect(utilizationOf(never, log([]), TODAY)).toMatchObject({ state: "GRADED", percent: 0, grade: "D" })
  })

  test("asks for exactly 60 days, today among them", () => {
    expect(periodStart(TODAY)).toBe("2026-11-01")
    expect(addDays(periodStart(TODAY), PERIOD - 1)).toBe(TODAY)
    // Over a clock change, and a new year.
    expect(addDays("2026-03-07", 2)).toBe("2026-03-09")
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01")
  })

  test("doesn't count a piece till it's been here a week, worn or not", () => {
    const old = some(4)
    const [lastNew, firstOld, today] = [piece("PANTS", { createdAt: ago(GRACE - 1) }), piece("PANTS", { createdAt: ago(GRACE) }), piece("SHOES", { createdAt: NOW })]
    const use = utilizationOf([...old, lastNew, firstOld, today], log([old[0], lastNew]), TODAY)
    expect(use).toMatchObject({ of: 5, percent: 20 })
    expect(use.fresh.map(({ piece, from }) => [piece._id, from])).toEqual([[lastNew._id, "2026-12-31"], [today._id, "2027-01-06"]])
    expect(use.unworn.map(({ piece }) => piece._id)).toContain(firstOld._id)
    // It's in MOST WORN all the same.
    expect(use.lately.map(({ piece }) => piece._id)).toContain(lastNew._id)
  })

  test("leaves out what's been marked OUT OF SEASON, and guesses at nothing else", () => {
    const coat = piece("OUTERWEAR", { outOfSeason: true })
    const shorts = piece("PANTS", { subcategory: "SHORTS" } as never)
    const tee = piece("SHIRTS")
    const use = utilizationOf([coat, shorts, tee], log([tee]), TODAY)
    expect(use).toMatchObject({ of: 2, percent: 50 })
    expect(use.outOfSeason.map(({ piece }) => piece._id)).toEqual([coat._id])
    expect(utilizationOf([coat], log([]), TODAY)).toMatchObject({ state: "NONE COUNT", percent: null, grade: null })
  })
})

describe("before there's enough to go by", () => {
  test("no pieces: no score", () => {
    expect(utilizationOf([], { first: null, pieces: [] }, TODAY)).toMatchObject({ state: "NO PIECES", percent: null, grade: null, of: 0 })
  })

  test("nothing logged: no score, however long the pieces have been here", () => {
    expect(utilizationOf(some(20), { first: null, pieces: [] }, TODAY)).toMatchObject({ state: "NOT STARTED", percent: null, grade: null })
  })

  test("the first 60 days: how much, with no grade, and when there will be", () => {
    const pieces = some(10)
    const use = utilizationOf(pieces, log(pieces.slice(0, 2), "2026-12-10"), TODAY)
    expect(use).toMatchObject({ state: "BUILDING", percent: 20, grade: null, gradedFrom: "2027-02-08" })
    // To the day.
    expect(utilizationOf(pieces, log(pieces.slice(0, 2), addDays(TODAY, 1 - PERIOD)), TODAY)).toMatchObject({ state: "BUILDING", gradedFrom: "2026-12-31" })
    expect(utilizationOf(pieces, log(pieces.slice(0, 2), addDays(TODAY, -PERIOD)), TODAY)).toMatchObject({ state: "GRADED", grade: "D" })
  })

  test("a day filled in from long ago doesn't make a new closet an old one", () => {
    const pieces = some(10, "SHIRTS", { createdAt: ago(20) })
    expect(utilizationOf(pieces, log(pieces.slice(0, 1), "2025-01-01"), TODAY)).toMatchObject({ state: "BUILDING", gradedFrom: addDays(dayAt(ago(20)), PERIOD) })
  })

  test("all of them new: none count yet, and nothing's graded", () => {
    const pieces = some(5, "SHIRTS", { createdAt: ago(3) })
    expect(utilizationOf(pieces, log(pieces, "2026-12-28"), TODAY)).toMatchObject({ state: "NONE COUNT", percent: null, grade: null, of: 0 })
  })
})

describe("what's around it", () => {
  test("each category, by the same rules, adds up to the whole", () => {
    const [coats, tees, pants] = [some(4, "OUTERWEAR"), some(3, "SHIRTS"), [...some(2, "PANTS"), piece("PANTS", { createdAt: ago(1) })]]
    const use = utilizationOf([...coats, ...tees, ...pants], log([...coats.slice(0, 3), ...tees, pants[0], pants[2]]), TODAY)
    const rows = byCategory(use, CATEGORIES)
    expect(rows).toEqual([
      { category: "OUTERWEAR", worn: 3, of: 4, percent: 75 },
      { category: "SHIRTS", worn: 3, of: 3, percent: 100 },
      { category: "PANTS", worn: 1, of: 2, percent: 50 },
      { category: "SHOES", worn: 0, of: 0, percent: null },
      { category: "ACCESSORIES", worn: 0, of: 0, percent: null },
    ])
    expect([rows.reduce((all, { worn }) => all + worn, 0), rows.reduce((all, { of }) => all + of, 0)]).toEqual([use.worn.length, use.of])
  })

  test("underutilized: the ones not worn lately, least ever worn and longest here first, then any worn once", () => {
    const [often, once, never, longAgo, newer] = [piece("SHIRTS"), piece("SHIRTS"), piece("SHIRTS", { createdAt: ago(100) }), piece("SHIRTS", { timesWorn: 30 }), piece("PANTS", { createdAt: ago(90) })]
    const fresh = piece("SHIRTS", { createdAt: ago(2) })
    const out = piece("SHIRTS", { outOfSeason: true })
    const use = utilizationOf([often, once, never, longAgo, newer, fresh, out], { first: "2026-01-01", pieces: [{ id: often._id, wears: 4, last: TODAY }, { id: once._id, wears: 1, last: TODAY }] }, TODAY)
    expect(underutilized(use, "ALL", 9).map(({ piece }) => piece._id)).toEqual([never, newer, longAgo, once].map(({ _id }) => _id))
    expect(underutilized(use, "PANTS", 9).map(({ piece }) => piece._id)).toEqual([newer._id])
    expect(underutilized(use, "SHOES", 9)).toEqual([])
  })

  test("most worn: in the period, or ever, of the categories picked", () => {
    const [tee, jeans, old] = [piece("SHIRTS", { timesWorn: 5 }), piece("PANTS", { timesWorn: 3 }), piece("SHIRTS", { timesWorn: 40 })]
    const all = [tee, jeans, old]
    const use = utilizationOf(all, { first: "2026-01-01", pieces: [{ id: tee._id, wears: 2, last: TODAY }, { id: jeans._id, wears: 3, last: TODAY }] }, TODAY)
    const worn = (more: object) => mostWorn(all, use, { category: "ALL", ever: false, included: CATEGORIES, most: 3, ...more }).map(({ piece, wears }) => [piece._id, wears])
    expect(worn({})).toEqual([[jeans._id, 3], [tee._id, 2]])
    expect(worn({ ever: true })).toEqual([[old._id, 40], [tee._id, 5], [jeans._id, 3]])
    expect(worn({ category: "SHIRTS" })).toEqual([[tee._id, 2]])
    expect(worn({ included: ["PANTS"] })).toEqual([[jeans._id, 3]])
  })
})

describe("the demo's wears", () => {
  const closet = [...some(19, "OUTERWEAR"), ...some(9), ...some(15, "PANTS"), ...some(5, "SHOES"), ...some(11, "ACCESSORIES")]

  test("are always an A, in every category, with some left unworn, by the sums anyone's goes through", () => {
    for (let round = 0; round < 40; round++) {
      const days = demoWears(closet)
      const demo = closet.map((one, at) => ({ ...one, example: true, demoWears: days[at], timesWorn: days[at].length }))
      const use = utilizationOf(demo, { first: null, pieces: [] }, TODAY)
      expect(use).toMatchObject({ state: "GRADED", grade: "A", demo: true, of: 59 })
      expect(use.percent).toBeGreaterThanOrEqual(80)
      expect(use.percent).toBeLessThanOrEqual(85)
      for (const { percent } of byCategory(use, CATEGORIES)) expect(percent).toBeGreaterThanOrEqual(60)
      expect(days.every((one) => new Set(one).size === one.length && one.every((day) => day >= 0 && day <= PERIOD))).toBe(true)
      // Every number of it from the one record.
      expect(use.worn.length).toBe(days.filter((one) => one.some((day) => day < PERIOD)).length)
      expect(use.unworn.every(({ piece }) => piece.timesWorn === 0)).toBe(true)
      expect(mostWorn(demo, use, { category: "ALL", ever: true, included: CATEGORIES, most: 1 })[0].wears).toBe(Math.max(...demo.map(({ timesWorn }) => timesWorn)))
    }
    // However few there are.
    for (let n = 1; n < 20; n++) {
      const days = demoWears(closet.slice(0, n))
      expect(gradeOf(Math.round((days.filter((one) => one.length > 0).length / n) * 100))).toBe("A")
    }
  })

  test("are the same whenever it's opened", () => {
    const days = demoWears(closet)
    const demo = closet.map((one, at) => ({ ...one, example: true, demoWears: days[at] }))
    const [now, later] = [TODAY, "2027-06-30"].map((day) => utilizationOf(demo, { first: null, pieces: [] }, day))
    expect(later.percent).toBe(now.percent)
    expect(later.state).toBe("GRADED")
  })
})

// ——— On the server ———

const add = (t: T, fields: Record<string, unknown>, owner = A) =>
  t.run((ctx) => ctx.db.insert("items", { owner, category: "SHIRTS", code: "SH-01", createdAt: ago(200), ...fields } as never)) as Promise<Id<"items">>
const outfitOf = (t: T, pieces: { shirtId?: Id<"items">; pantsId?: Id<"items">; shoesId?: Id<"items"> }, owner = A) =>
  t.run((ctx) => ctx.db.insert("outfits", { owner, accessoryIds: [], createdAt: ago(100), ...pieces }))
const worn = (t: T, device = A) => t.query(api.utilization.worn, { device, from: periodStart(TODAY), to: TODAY })
const wear = (t: T, id: Id<"outfits">, day: string, device = A) => t.mutation(api.wears.logWearOn, { device, id, day, tzOffset: 0 })
const scored = async (t: T, device = A) => utilizationOf(await t.query(api.items.getAllItems, { device }), await worn(t, device), TODAY)

describe("the days it goes by", () => {
  test("follow what's logged, taken back, deleted and put back", async () => {
    const t = convexTest(schema, modules)
    const [tee, jeans, shoes] = [await add(t, {}), await add(t, { category: "PANTS" }), await add(t, { category: "SHOES" })]
    const outfit = await outfitOf(t, { shirtId: tee, pantsId: jeans })
    const other = await outfitOf(t, { shirtId: tee })
    expect(await worn(t)).toEqual({ first: null, pieces: [] })
    expect((await scored(t)).state).toBe("NOT STARTED")

    await wear(t, outfit, "2026-10-31")
    // The day before the period: a start, and nothing in it.
    expect(await worn(t)).toEqual({ first: "2026-10-31", pieces: [] })
    await wear(t, outfit, "2026-11-01")
    await wear(t, outfit, "2026-12-24")
    await wear(t, other, "2026-12-24")
    expect((await worn(t)).pieces).toEqual([{ id: tee, wears: 3, last: "2026-12-24" }, { id: jeans, wears: 2, last: "2026-12-24" }])
    expect(await scored(t)).toMatchObject({ state: "GRADED", percent: 67, of: 3 })

    await t.mutation(api.wears.unlogWearOn, { device: A, id: outfit, day: "2026-12-24", tzOffset: 0 })
    await t.mutation(api.wears.unlogWearOn, { device: A, id: outfit, day: "2026-11-01", tzOffset: 0 })
    expect((await worn(t)).pieces).toEqual([{ id: tee, wears: 1, last: "2026-12-24" }])
    expect(await scored(t)).toMatchObject({ percent: 33 })

    // A piece that's gone doesn't count, either way.
    await t.mutation(api.items.deleteItem, { device: A, id: shoes })
    expect(await scored(t)).toMatchObject({ percent: 50, of: 2 })
    // Nor an outfit's days, till it's put back.
    await t.mutation(api.outfits.deleteOutfit, { device: A, id: other })
    expect((await worn(t)).pieces).toEqual([])
    await t.mutation(api.deleted.putBack, { device: A, kind: "OUTFIT", id: other })
    expect((await worn(t)).pieces).toEqual([{ id: tee, wears: 1, last: "2026-12-24" }])
    // Nobody else's.
    expect(await worn(t, B)).toEqual({ first: null, pieces: [] })
  })

  test("keep the pieces that were worn, when the outfit's made of others since", async () => {
    const t = convexTest(schema, modules)
    const [tee, polo, jeans] = [await add(t, {}), await add(t, {}), await add(t, { category: "PANTS" })]
    const outfit = await outfitOf(t, { shirtId: tee, pantsId: jeans })
    await wear(t, outfit, "2026-12-01")
    await t.mutation(api.outfits.updateOutfit, { device: A, id: outfit, shirtId: polo, pantsId: jeans, accessoryIds: [] })
    expect((await worn(t)).pieces.map(({ id }) => id)).toEqual([tee, jeans])
    await wear(t, outfit, "2026-12-02")
    expect((await worn(t)).pieces).toEqual([{ id: tee, wears: 1, last: "2026-12-01" }, { id: jeans, wears: 2, last: "2026-12-02" }, { id: polo, wears: 1, last: "2026-12-02" }])
    // Taken back, it's from the ones it was.
    await t.mutation(api.wears.unlogWearOn, { device: A, id: outfit, day: "2026-12-01", tzOffset: 0 })
    const times = async (id: Id<"items">) => (await t.run((ctx) => ctx.db.get(id)))?.timesWorn
    expect([await times(tee), await times(polo), await times(jeans)]).toEqual([0, 1, 1])
  })

  test("aren't made up from how many wears a piece has", async () => {
    const t = convexTest(schema, modules)
    const tee = await add(t, { timesWorn: 40 })
    await t.mutation(api.utilization.prepare, { device: A, tzOffset: 0 })
    expect(await worn(t)).toEqual({ first: null, pieces: [] })
    // Only from days there are: an outfit's last two, from before the calendar.
    const outfit = await outfitOf(t, { shirtId: tee })
    await t.run((ctx) => ctx.db.patch("outfits", outfit, { timesWorn: 9, lastWornAt: ago(3), previousWornAt: ago(70) }))
    await t.mutation(api.utilization.prepare, { device: A, tzOffset: 0 })
    await t.mutation(api.utilization.prepare, { device: A, tzOffset: 0 })
    expect(await worn(t)).toEqual({ first: dayAt(ago(70)), pieces: [{ id: tee, wears: 1, last: dayAt(ago(3)) }] })
  })

  test("OUT OF SEASON is its owner's to say", async () => {
    const t = convexTest(schema, modules)
    const coat = await add(t, { category: "OUTERWEAR" })
    await expect(t.mutation(api.utilization.setOutOfSeason, { device: B, id: coat, out: true })).rejects.toThrow("isn't in your closet")
    await t.mutation(api.utilization.setOutOfSeason, { device: A, id: coat, out: true })
    expect((await t.run((ctx) => ctx.db.get(coat)))?.outOfSeason).toBe(true)
    await t.mutation(api.utilization.setOutOfSeason, { device: A, id: coat, out: false })
    expect(await t.run((ctx) => ctx.db.get(coat))).not.toHaveProperty("outOfSeason")
  })
})

describe("from the demo to a closet of one's own", () => {
  async function demo(t: T) {
    for (const [category, n] of [["OUTERWEAR", 4], ["SHIRTS", 5], ["PANTS", 5], ["SHOES", 3], ["ACCESSORIES", 3]] as const) {
      for (let i = 0; i < n; i++) await add(t, { category, code: `${category}-${i}`, timesWorn: 99, outOfSeason: i === 0 })
    }
    const [tee] = await t.run(async (ctx) => (await ctx.db.query("items").collect()).filter((one) => one.category === "SHIRTS"))
    const [jeans] = await t.run(async (ctx) => (await ctx.db.query("items").collect()).filter((one) => one.category === "PANTS"))
    await outfitOf(t, { shirtId: tee._id, pantsId: jeans._id })
    await t.mutation(internal.sample.publish, { code: A.toLowerCase().replace(/(.{5})(?=.)/g, "$1-") })
    await t.mutation(api.sample.loadSample, { device: B })
  }

  test("the demo is graded, with nothing of its owner's, and counts what's tried in it", async () => {
    const t = convexTest(schema, modules)
    await demo(t)
    const before = await scored(t, B)
    expect(before).toMatchObject({ state: "GRADED", grade: "A", demo: true, of: 20, percent: 85 })
    const pieces = await t.query(api.items.getAllItems, { device: B })
    for (const one of pieces) expect(one.timesWorn).toBe(one.demoWears!.length)
    const [outfit] = await t.query(api.outfits.getAllOutfits, { device: B })
    const sums = async () => (await scored(t, B)).lately.reduce((all, { wears }) => all + wears, 0)
    const had = await sums()
    await wear(t, outfit._id, TODAY, B)
    expect(await sums()).toBe(had + 2)
  })

  test("the first piece of one's own starts from nothing, with none of the demo's wears left anywhere", async () => {
    const t = convexTest(schema, modules)
    await demo(t)
    const mine = await t.mutation(api.items.createItem, { device: B, category: "SHOES", code: "SN-01" })
    const left = await t.query(api.items.getAllItems, { device: B })
    expect(left.filter((one) => one.example)).toHaveLength(17)
    for (const one of left) {
      expect(one).not.toHaveProperty("demoWears")
      expect(one.timesWorn).toBe(0)
    }
    expect(await scored(t, B)).toMatchObject({ state: "NOT STARTED", demo: false, percent: null, grade: null })

    // An outfit of it with one of the demo's: only it counts.
    const jeans = left.find((one) => one.category === "PANTS")!
    const outfit = await outfitOf(t, { shoesId: mine, pantsId: jeans._id }, B)
    await wear(t, outfit, TODAY, B)
    const now = await scored(t, B)
    expect(now).toMatchObject({ demo: false, state: "NONE COUNT" })
    expect(now.lately.map(({ piece }) => piece._id)).toEqual([mine])
    expect(mostWorn(await t.query(api.items.getAllItems, { device: B }), now, { category: "ALL", ever: true, included: CATEGORIES, most: 9 }).map(({ piece }) => piece._id)).toEqual([mine])
    // Another piece doesn't take that back.
    await t.mutation(api.items.createItem, { device: B, category: "SHIRTS", code: "SH-01" })
    expect((await t.run((ctx) => ctx.db.get(jeans._id)))?.timesWorn).toBe(1)
    // A week on, it's under way.
    vi.setSystemTime(NOW + 7 * DAY)
    const later = utilizationOf(await t.query(api.items.getAllItems, { device: B }), await worn(t, B), addDays(TODAY, 7))
    expect(later).toMatchObject({ state: "BUILDING", percent: 50, grade: null, gradedFrom: addDays(TODAY, PERIOD) })
  })

  test("a wear of the demo's own outfits isn't a start", async () => {
    const t = convexTest(schema, modules)
    await demo(t)
    const [outfit] = await t.query(api.outfits.getAllOutfits, { device: B })
    await wear(t, outfit._id, "2026-08-01", B)
    await t.mutation(api.items.createItem, { device: B, category: "SHOES", code: "SN-01" })
    expect((await worn(t, B)).first).toBeNull()
    expect((await scored(t, B)).state).toBe("NOT STARTED")
  })

  test("a demo from before its wears had days gets some, once", async () => {
    const t = convexTest(schema, modules)
    for (let i = 0; i < 12; i++) await add(t, { example: true, timesWorn: i % 3 }, B)
    await t.mutation(api.utilization.prepare, { device: B, tzOffset: 0 })
    const given = await t.query(api.items.getAllItems, { device: B })
    expect((await scored(t, B)).grade).toBe("A")
    await t.mutation(api.utilization.prepare, { device: B, tzOffset: 0 })
    expect(await t.query(api.items.getAllItems, { device: B })).toEqual(given)
  })
})
