// @vitest-environment node
// SHUFFLE in BUILD OUTFIT (app/outfits/new/shuffle.ts): outfits that go
// together, in the rows you haven't picked in. (GUIDED SHUFFLE, which asks AI,
// is in stylist.test.ts.)
import { describe, expect, test } from "vitest"
import { shuffleOutfit, tagsOf, type ShuffleItem, type ShuffleRowKey } from "../app/outfits/new/shuffle"
import { takesBelt } from "../convex/stylist"

let n = 0
const piece = (category: string, subcategory: string, name: string, extra: Partial<ShuffleItem> = {}): ShuffleItem => ({
  _id: `i${++n}`,
  code: `X-${n}`,
  category,
  subcategory,
  name,
  ...extra,
})
const color = (...names: string[]) => ({ colors: names.map((name) => ({ name, hex: "#000000" })) })
const goesWith = (...pairs: [string, string][]) => ({ complementaryColors: pairs.map(([name, tier]) => ({ name, tier })) })

// The builder's rows, as app/outfits/new/page.tsx has them.
const rows: { key: ShuffleRowKey; holds: (item: ShuffleItem) => boolean }[] = [
  { key: "hoodie", holds: (item) => item.category === "OUTERWEAR" && item.subcategory === "HOODIES" },
  { key: "jacket", holds: (item) => item.category === "OUTERWEAR" && item.subcategory !== "HOODIES" },
  { key: "longSleeve", holds: (item) => item.category === "SHIRTS" && item.subcategory === "LONG SLEEVE" },
  { key: "shirt", holds: (item) => item.category === "SHIRTS" && item.subcategory !== "LONG SLEEVE" },
  { key: "pants", holds: (item) => item.category === "PANTS" },
  { key: "shoes", holds: (item) => item.category === "SHOES" },
  { key: "hat", holds: (item) => item.category === "ACCESSORIES" && item.subcategory === "HATS" },
  { key: "accessories", holds: (item) => item.category === "ACCESSORIES" && item.subcategory !== "HATS" },
]
const ALL: ShuffleRowKey[] = rows.map((row) => row.key)

const blackTee = piece("SHIRTS", "T-SHIRTS", "Black Tee", { ...color("BLACK"), silhouette: "boxy, oversized", tags: ["streetwear", "minimalist"] })
const whiteTee = piece("SHIRTS", "T-SHIRTS", "White Tee", { ...color("WHITE"), silhouette: "slim, fitted", tags: ["minimalist", "classic"] })
const redTee = piece("SHIRTS", "T-SHIRTS", "Red Graphic Tee", { ...color("RED"), ...goesWith(["BLACK", "EXCELLENT"], ["WHITE", "STRONG"], ["NAVY", "GOOD"]), tags: ["streetwear"] })
const brownFlannel = piece("SHIRTS", "BUTTON UP", "Brown Flannel Overshirt", { ...color("BROWN"), material: "cotton flannel", tags: ["workwear", "vintage"] })
const greyCargos = piece("PANTS", "LONG PANTS", "Grey Nylon Cargos", { ...color("GRAY"), silhouette: "baggy, wide-leg", material: "nylon ripstop", tags: ["utility", "techwear"] })
const blackSlims = piece("PANTS", "LONG PANTS", "Black Slim Trousers", { ...color("BLACK"), silhouette: "slim, tapered", tags: ["minimalist", "smart casual"] })
const khakiCarpenter = piece("PANTS", "LONG PANTS", "Khaki Carpenter Pants", { ...color("TAN"), material: "cotton duck canvas", silhouette: "relaxed, straight", tags: ["workwear"] })
const greenShorts = piece("PANTS", "SHORTS", "Green Shorts", { ...color("GREEN"), tags: ["athleisure"] })
const whiteSneakers = piece("SHOES", "SNEAKERS", "White Sneakers", { ...color("WHITE"), tags: ["streetwear", "minimalist"] })
const brownBoots = piece("SHOES", "BOOTS", "Brown Work Boots", { ...color("BROWN"), material: "leather", tags: ["workwear"] })
const greyHoodie = piece("OUTERWEAR", "HOODIES", "Grey Hoodie", { ...color("GRAY"), silhouette: "oversized", tags: ["streetwear", "athleisure"] })
const oliveJacket = piece("OUTERWEAR", "JACKETS", "Olive Canvas Chore Jacket", { ...color("OLIVE"), material: "canvas", tags: ["workwear"] })
const blackCap = piece("ACCESSORIES", "HATS", "Black Cap", { ...color("BLACK"), tags: ["streetwear"] })
const silverChain = piece("ACCESSORIES", "JEWELRY", "Silver Chain", { ...color("SILVER"), tags: ["streetwear"] })

const closet = [blackTee, whiteTee, redTee, brownFlannel, greyCargos, blackSlims, khakiCarpenter, greenShorts, whiteSneakers, brownBoots, greyHoodie, oliveJacket, blackCap, silverChain]
const byId = new Map(closet.map((item) => [item._id, item]))

// A repeatable "random" (mulberry32): the same run of numbers for a seed.
function seeded(seed: number) {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const nameOf = (id: string | null | undefined) => (id ? byId.get(id)!.name! : null)

// A hundred shuffles' outfits.
function outfits(kept: ShuffleItem[] = [], fill = ALL, items = closet) {
  return Array.from({ length: 100 }, (_, i) => shuffleOutfit({ rows, items, kept, fill, random: seeded(i + 1) }))
}
// Every piece the shuffles put in a row.
const picksIn = (results: ReturnType<typeof outfits>, row: Exclude<ShuffleRowKey, "accessories">) =>
  new Set(results.map((result) => nameOf(result.picks[row])))

describe("SHUFFLE", () => {
  test("always a shirt, pants and footwear; the extras some of the time", () => {
    const results = outfits()
    for (const result of results) {
      expect(result.picks.shirt).toBeTruthy()
      expect(result.picks.pants).toBeTruthy()
      expect(result.picks.shoes).toBeTruthy()
      expect(result.accessories!.length).toBeLessThanOrEqual(1)
      expect([...result.shuffled].sort()).toEqual([...ALL].sort())
    }
    const hoodies = results.filter((result) => result.picks.hoodie).length
    expect(hoodies).toBeGreaterThan(10)
    expect(hoodies).toBeLessThan(90)
  })

  test("the shirt is the chance: every one comes up", () => {
    expect(picksIn(outfits(), "shirt")).toEqual(new Set(["Black Tee", "White Tee", "Red Graphic Tee", "Brown Flannel Overshirt"]))
  })

  test("a long sleeve on its own, and now and then under a T-shirt or button up", () => {
    const thermal = piece("SHIRTS", "LONG SLEEVE", "White Thermal", { ...color("WHITE"), tags: ["workwear", "minimalist"] })
    const items = [...closet, thermal]
    const results = outfits([], ALL, items)
    // One of the two, always.
    for (const { picks } of results) expect(picks.shirt || picks.longSleeve).toBeTruthy()
    const [both, alone] = [results.filter(({ picks }) => picks.shirt && picks.longSleeve), results.filter(({ picks }) => !picks.shirt)]
    expect(both.length).toBeGreaterThan(3)
    expect(both.length).toBeLessThan(35)
    expect(alone.length).toBeGreaterThan(3)
    // Around a pick of your own: one can go with it, and your own's never doubled.
    const under = outfits([blackTee], ALL.filter((key) => key !== "shirt"), items).filter(({ picks }) => picks.longSleeve)
    expect(under.length).toBeGreaterThan(3)
    expect(under.length).toBeLessThan(40)
    for (const { picks } of outfits([thermal], ALL.filter((key) => key !== "longSleeve"), items)) expect(picks.longSleeve).toBeUndefined()
    // With only long sleeves, that's the shirt.
    const only = outfits([], ALL, items.filter((item) => item.category !== "SHIRTS" || item === thermal))
    for (const { picks } of only) expect([picks.longSleeve, picks.shirt]).toEqual([thermal._id, null])
  })

  test("the rest go with it: a red tee gets neutral pants, never the green shorts", () => {
    const pants = picksIn(outfits([redTee], ["pants", "shoes"]), "pants")
    expect(pants.has("Green Shorts")).toBe(false)
    expect([...pants].every((name) => ["Black Slim Trousers", "Grey Nylon Cargos", "Khaki Carpenter Pants"].includes(name!))).toBe(true)
  })

  test("styles stay together: a flannel gets the carpenter pants and the work boots", () => {
    const results = outfits([brownFlannel], ["pants", "shoes"])
    expect(picksIn(results, "pants")).toEqual(new Set(["Khaki Carpenter Pants"]))
    expect(picksIn(results, "shoes")).toEqual(new Set(["Brown Work Boots"]))
  })

  test("no belt with pants that have no belt loops", () => {
    const belt = piece("ACCESSORIES", "BELTS", "Black Leather Belt", { ...color("BLACK"), tags: ["minimalist", "workwear"] })
    const joggers = piece("PANTS", "LONG PANTS", "Grey Joggers", { ...color("GRAY"), description: "Fleece joggers with a drawstring waist.", tags: ["athleisure"] })
    const flagged = piece("PANTS", "LONG PANTS", "Black Pants", { ...color("BLACK"), beltLoops: false, tags: ["minimalist"] })
    const looped = piece("PANTS", "LONG PANTS", "Black Trousers", { ...color("BLACK"), beltLoops: true, tags: ["minimalist"] })
    const items = [...closet, belt]
    const belts = (pants: ShuffleItem) =>
      outfits([whiteTee, pants, whiteSneakers], ["accessories"], items).filter((result) => result.accessories?.includes(belt._id)).length
    // Its analysis said none; or, from before it asked, its words say drawstring.
    expect(belts(flagged)).toBe(0)
    expect(belts(joggers)).toBe(0)
    // With loops, it can.
    expect(belts(looped)).toBeGreaterThan(0)
  })

  test("no scarf with shorts", () => {
    const scarf = piece("ACCESSORIES", "SCARVES", "Black Wool Scarf", { ...color("BLACK"), tags: ["minimalist"] })
    const scarves = (pants: ShuffleItem) =>
      outfits([whiteTee, pants, whiteSneakers], ["accessories"], [...closet, scarf]).filter((result) => result.accessories?.includes(scarf._id)).length
    const trousers = piece("PANTS", "LONG PANTS", "Black Trousers", { ...color("BLACK"), tags: ["minimalist"] })
    expect(scarves(greenShorts)).toBe(0)
    expect(scarves(trousers)).toBeGreaterThan(0)
  })

  test("no boots with shorts", () => {
    const shoes = picksIn(outfits([whiteTee, greenShorts], ["shoes"]), "shoes")
    expect(shoes).toEqual(new Set(["White Sneakers"]))
  })

  test("only the rows asked for: your own picks are left alone", () => {
    const result = shuffleOutfit({ rows, items: closet, kept: [blackTee], fill: ["pants", "shoes"], random: seeded(3) })
    expect(Object.keys(result.picks).sort()).toEqual(["pants", "shoes"])
    expect(result.accessories).toBeUndefined()
    expect(result.shuffled).toEqual(["pants", "shoes"])
  })

  test("a row with nothing in the closet gets nothing", () => {
    const result = shuffleOutfit({ rows, items: [blackTee], kept: [], fill: ALL, random: seeded(1) })
    expect(result.picks).toMatchObject({ shirt: blackTee._id, pants: null, shoes: null, hoodie: null })
  })

  test("an extra only goes in when it goes with the outfit", () => {
    // The olive chore jacket with a red graphic tee and nothing listing olive:
    // rarely, if ever, next to the grey hoodie's chances.
    const results = outfits([redTee, blackSlims, whiteSneakers], ["hoodie", "jacket"])
    const hoodies = results.filter((result) => result.picks.hoodie).length
    const jackets = results.filter((result) => result.picks.jacket).length
    expect(hoodies).toBeGreaterThan(jackets)
  })
})

test("whether pants take a belt: their analysis, or else their words", () => {
  expect(takesBelt(piece("PANTS", "LONG PANTS", "Wide Pants", { beltLoops: true, description: "Drawstring waist." }))).toBe(true)
  expect(takesBelt(piece("PANTS", "SHORTS", "Mesh Shorts", { description: "Elastic waistband." }))).toBe(false)
  expect(takesBelt(piece("PANTS", "LONG PANTS", "Grey Sweatpants"))).toBe(false)
  expect(takesBelt(piece("PANTS", "LONG PANTS", "Blue Jeans"))).toBe(true)
  expect(takesBelt(piece("PANTS", "LONG PANTS", "Wide Pants"))).toBeNull()
})

test("a fragrance's style is its scent's, never its bottle's", () => {
  const fragrance = piece("ACCESSORIES", "FRAGRANCES", "Cedar Eau de Parfum", {
    ...color("RED"),
    tags: ["luxury"],
    whenToApply: { outfit: ["Workwear", "Rugged"] },
  })
  expect(tagsOf(fragrance)).toEqual(["workwear", "outdoor"])
  // With nothing said of its scent, its own tags.
  expect(tagsOf({ ...fragrance, whenToApply: undefined })).toEqual(["luxury"])
  // Its red bottle doesn't stop it joining a brown work outfit.
  const results = outfits([brownFlannel, khakiCarpenter, brownBoots], ["accessories"], [...closet, fragrance])
  expect(results.some((result) => result.accessories?.includes(fragrance._id))).toBe(true)
})
