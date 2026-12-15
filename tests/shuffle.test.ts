// @vitest-environment node
// SHUFFLE and GUIDED SHUFFLE in BUILD OUTFIT (app/outfits/new/shuffle.ts):
// outfits that go together, in the rows you haven't picked in, to what you
// chose.
import { describe, expect, test } from "vitest"
import {
  NO_PREFERENCES,
  parsePreferences,
  shuffleOutfit,
  STYLES,
  tagsOf,
  takesBelt,
  type ShuffleItem,
  type ShufflePreferences,
  type ShuffleRowKey,
} from "../app/outfits/new/shuffle"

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
  { key: "shirt", holds: (item) => item.category === "SHIRTS" },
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

const prefs = (over: Partial<ShufflePreferences>): ShufflePreferences => ({ ...NO_PREFERENCES, ...over })
const nameOf = (id: string | null | undefined) => (id ? byId.get(id)!.name! : null)

// A hundred shuffles' outfits.
function outfits(preferences: ShufflePreferences = NO_PREFERENCES, kept: ShuffleItem[] = [], fill = ALL, items = closet) {
  return Array.from({ length: 100 }, (_, i) => shuffleOutfit({ rows, items, kept, fill, preferences, random: seeded(i + 1) }))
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

  test("the rest go with it: a red tee gets neutral pants, never the green shorts", () => {
    const pants = picksIn(outfits(NO_PREFERENCES, [redTee], ["pants", "shoes"]), "pants")
    expect(pants.has("Green Shorts")).toBe(false)
    expect([...pants].every((name) => ["Black Slim Trousers", "Grey Nylon Cargos", "Khaki Carpenter Pants"].includes(name!))).toBe(true)
  })

  test("styles stay together: a flannel gets the carpenter pants and the work boots", () => {
    const results = outfits(NO_PREFERENCES, [brownFlannel], ["pants", "shoes"])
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
      outfits(NO_PREFERENCES, [whiteTee, pants, whiteSneakers], ["accessories"], items).filter((result) => result.accessories?.includes(belt._id)).length
    // Its analysis said none; or, from before it asked, its words say drawstring.
    expect(belts(flagged)).toBe(0)
    expect(belts(joggers)).toBe(0)
    // With loops, it can.
    expect(belts(looped)).toBeGreaterThan(0)
  })

  test("no boots with shorts", () => {
    const shoes = picksIn(outfits(NO_PREFERENCES, [whiteTee, greenShorts], ["shoes"]), "shoes")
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
    const results = outfits(NO_PREFERENCES, [redTee, blackSlims, whiteSneakers], ["hoodie", "jacket"])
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
  const results = outfits(NO_PREFERENCES, [brownFlannel, khakiCarpenter, brownBoots], ["accessories"], [...closet, fragrance])
  expect(results.some((result) => result.accessories?.includes(fragrance._id))).toBe(true)
})

describe("GUIDED SHUFFLE", () => {
  test("a style tag: pieces tagged with it", () => {
    const results = outfits(prefs({ style: "workwear" }))
    expect(picksIn(results, "shirt")).toEqual(new Set(["Brown Flannel Overshirt"]))
    expect(picksIn(results, "pants")).toEqual(new Set(["Khaki Carpenter Pants"]))
    expect(picksIn(results, "shoes")).toEqual(new Set(["Brown Work Boots"]))
  })

  test("a related style counts too: utility finds the techwear cargos", () => {
    expect(picksIn(outfits(prefs({ style: "techwear" })), "pants")).toEqual(new Set(["Grey Nylon Cargos"]))
  })

  test("a palette chooses the shirt; the rest just go with it", () => {
    const results = outfits(prefs({ palette: "EARTH" }))
    expect(picksIn(results, "shirt")).toEqual(new Set(["Brown Flannel Overshirt"]))
    // Not chosen for being earthy, but for going with the flannel.
    expect(picksIn(results, "pants")).toEqual(new Set(["Khaki Carpenter Pants"]))
    const mono = outfits(prefs({ palette: "MONOCHROME" }))
    expect(picksIn(mono, "shirt")).toEqual(new Set(["Black Tee", "White Tee"]))
  })

  test("a silhouette chooses the shirt", () => {
    expect(picksIn(outfits(prefs({ silhouette: "OVERSIZED" })), "shirt")).toEqual(new Set(["Black Tee"]))
    expect(picksIn(outfits(prefs({ silhouette: "STRUCTURED" })), "shirt")).toEqual(new Set(["White Tee"]))
  })

  test("BALANCED: a roomy shirt gets close pants", () => {
    expect(picksIn(outfits(prefs({ silhouette: "BALANCED" }), [blackTee], ["pants"]), "pants")).toEqual(new Set(["Black Slim Trousers"]))
  })

  test("TONAL: the rest follow the shirt's colour", () => {
    expect(picksIn(outfits(prefs({ palette: "TONAL" }), [brownFlannel], ["pants"]), "pants")).toEqual(new Set(["Khaki Carpenter Pants"]))
  })

  test("a tag of your own: the pieces that say it", () => {
    expect(picksIn(outfits(prefs({ tags: ["nylon"] })), "pants")).toEqual(new Set(["Grey Nylon Cargos"]))
    // "flannels" finds the flannel.
    expect(picksIn(outfits(prefs({ tags: ["flannels"] })), "shirt")).toEqual(new Set(["Brown Flannel Overshirt"]))
  })

  test("nothing fits: what goes best goes in, and that's said", () => {
    const result = shuffleOutfit({ rows, items: closet, kept: [], fill: ALL, preferences: prefs({ tags: ["sequins"] }), random: seeded(2) })
    expect(result.picks.shirt).toBeTruthy()
    expect(result.unmatched).toEqual(["shirt", "pants", "shoes"])
    // No extras when nothing fits.
    expect(result.picks.hoodie).toBeNull()
    expect(result.picks.hat).toBeNull()
    expect(result.accessories).toEqual([])
  })
})

describe("the choices", () => {
  test("the style tags are the outfits' twenty, in capitals", () => {
    expect(STYLES).toHaveLength(20)
    expect(STYLES[0]).toEqual({ key: "minimalist", label: "MINIMALIST" })
    expect(STYLES.find((style) => style.key === "smart casual")?.label).toBe("SMART CASUAL")
  })

  test("kept in the browser, read back, and anything else ignored", () => {
    expect(parsePreferences(null)).toEqual(NO_PREFERENCES)
    expect(parsePreferences("not json")).toEqual(NO_PREFERENCES)
    expect(
      parsePreferences(JSON.stringify({ style: "workwear", silhouette: "WIGGLY", palette: "EARTH", tags: ["  Technical ", "technical", 4, "layered", "a", "b", "c", "d"] }))
    ).toEqual({ style: "workwear", silhouette: null, palette: "EARTH", tags: ["technical", "layered", "a", "b", "c"] })
    expect(parsePreferences(JSON.stringify({ style: "disco" })).style).toBeNull()
    // An earlier version's aesthetic, as the style tag it became.
    expect(parsePreferences(JSON.stringify({ aesthetic: "UTILITARIAN" })).style).toBe("utility")
  })
})
