// @vitest-environment node
// SHUFFLE and GUIDED SHUFFLE in BUILD OUTFIT (app/outfits/new/shuffle.ts):
// random picks for the rows you haven't picked in, matched to what you chose.
import { describe, expect, test } from "vitest"
import {
  NO_PREFERENCES,
  parsePreferences,
  shuffleOutfit,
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

const blackTee = piece("SHIRTS", "T-SHIRTS", "Black Tee", { ...color("BLACK"), silhouette: "boxy, oversized" })
const whiteTee = piece("SHIRTS", "T-SHIRTS", "White Tee", { ...color("WHITE"), silhouette: "slim, fitted" })
const redGraphicTee = piece("SHIRTS", "T-SHIRTS", "Red Graphic Tee", { ...color("RED", "YELLOW"), description: "A bold graphic print." })
const brownFlannel = piece("SHIRTS", "BUTTON UP", "Brown Flannel Overshirt", { ...color("BROWN"), material: "cotton flannel" })
const greyCargos = piece("PANTS", "LONG PANTS", "Grey Nylon Cargos", { ...color("GRAY"), silhouette: "baggy, wide-leg", material: "nylon ripstop" })
const blackSlims = piece("PANTS", "LONG PANTS", "Black Slim Trousers", { ...color("BLACK"), silhouette: "slim, tapered" })
const khakiCarpenter = piece("PANTS", "LONG PANTS", "Khaki Carpenter Pants", { ...color("TAN"), material: "cotton duck canvas", silhouette: "relaxed, straight" })
const whiteSneakers = piece("SHOES", "SNEAKERS", "White Sneakers", color("WHITE"))
const brownBoots = piece("SHOES", "BOOTS", "Brown Work Boots", { ...color("BROWN"), material: "leather" })
const greyHoodie = piece("OUTERWEAR", "HOODIES", "Grey Hoodie", { ...color("GRAY"), silhouette: "oversized" })
const oliveJacket = piece("OUTERWEAR", "JACKETS", "Olive Canvas Chore Jacket", { ...color("OLIVE"), material: "canvas" })
const blackCap = piece("ACCESSORIES", "HATS", "Black Cap", color("BLACK"))
const silverChain = piece("ACCESSORIES", "JEWELRY", "Silver Chain", color("SILVER"))
const fragrance = piece("ACCESSORIES", "FRAGRANCES", "Cedar Eau de Parfum")

const closet = [blackTee, whiteTee, redGraphicTee, brownFlannel, greyCargos, blackSlims, khakiCarpenter, whiteSneakers, brownBoots, greyHoodie, oliveJacket, blackCap, silverChain, fragrance]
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

// Every pick a hundred shuffles make in one row.
function picksOver(row: Exclude<ShuffleRowKey, "accessories">, preferences: ShufflePreferences, kept: ShuffleItem[] = [], fill = ALL) {
  const seen = new Map<string | null, number>()
  for (let seed = 1; seed <= 100; seed++) {
    const result = shuffleOutfit({ rows, items: closet, kept, fill, preferences, random: seeded(seed) })
    const id = result.picks[row] ?? null
    seen.set(id, (seen.get(id) ?? 0) + 1)
  }
  return seen
}
const nameOf = (id: string | null) => (id ? byId.get(id)!.name : null)

describe("SHUFFLE", () => {
  test("always a shirt, pants and footwear; the extras some of the time", () => {
    const extras = { hoodie: 0, jacket: 0, hat: 0, accessories: 0 }
    for (let seed = 1; seed <= 200; seed++) {
      const result = shuffleOutfit({ rows, items: closet, kept: [], fill: ALL, random: seeded(seed) })
      expect(result.picks.shirt).toBeTruthy()
      expect(result.picks.pants).toBeTruthy()
      expect(result.picks.shoes).toBeTruthy()
      if (result.picks.hoodie) extras.hoodie++
      if (result.picks.jacket) extras.jacket++
      if (result.picks.hat) extras.hat++
      if (result.accessories!.length > 0) extras.accessories++
      expect(result.accessories!.length).toBeLessThanOrEqual(1)
      expect(result.shuffled.sort()).toEqual([...ALL].sort())
    }
    for (const count of Object.values(extras)) {
      expect(count).toBeGreaterThan(60)
      expect(count).toBeLessThan(140)
    }
  })

  test("only the rows asked for: your own picks are left alone", () => {
    const result = shuffleOutfit({ rows, items: closet, kept: [blackTee], fill: ["pants", "shoes"], random: seeded(3) })
    expect(Object.keys(result.picks).sort()).toEqual(["pants", "shoes"])
    expect(result.accessories).toBeUndefined()
    expect(result.shuffled).toEqual(["pants", "shoes"])
  })

  test("every piece in a row gets its turn", () => {
    const seen = picksOver("shirt", NO_PREFERENCES)
    expect([...seen.keys()].map(nameOf).sort()).toEqual(["Black Tee", "Brown Flannel Overshirt", "Red Graphic Tee", "White Tee"])
  })

  test("a row with nothing in the closet gets nothing", () => {
    const result = shuffleOutfit({ rows, items: [blackTee], kept: [], fill: ALL, random: seeded(1) })
    expect(result.picks).toMatchObject({ shirt: blackTee._id, pants: null, shoes: null, hoodie: null })
  })
})

describe("GUIDED SHUFFLE", () => {
  test("WORKWEAR: the carpenter pants and the work boots", () => {
    expect([...picksOver("pants", prefs({ aesthetic: "WORKWEAR" })).keys()].map(nameOf)).toEqual(["Khaki Carpenter Pants"])
    expect([...picksOver("shoes", prefs({ aesthetic: "WORKWEAR" })).keys()].map(nameOf)).toEqual(["Brown Work Boots"])
  })

  test("UTILITARIAN: the nylon cargos", () => {
    expect([...picksOver("pants", prefs({ aesthetic: "UTILITARIAN" })).keys()].map(nameOf)).toEqual(["Grey Nylon Cargos"])
  })

  test("MINIMALIST: never the graphic tee", () => {
    const seen = [...picksOver("shirt", prefs({ aesthetic: "MINIMALIST" })).keys()].map(nameOf)
    expect(seen).not.toContain("Red Graphic Tee")
  })

  test("MONOCHROME: black, white and grey only", () => {
    for (const row of ["shirt", "pants", "shoes"] as const) {
      for (const id of picksOver(row, prefs({ palette: "MONOCHROME" })).keys()) {
        const colors = byId.get(id!)!.colors!.map((c) => c.name)
        expect(colors.every((name) => ["BLACK", "WHITE", "GRAY"].includes(name))).toBe(true)
      }
    }
  })

  test("EARTH TONES: the browns, tans and olives", () => {
    expect([...picksOver("shirt", prefs({ palette: "EARTH" })).keys()].map(nameOf)).toEqual(["Brown Flannel Overshirt"])
    expect([...picksOver("pants", prefs({ palette: "EARTH" })).keys()].map(nameOf)).toEqual(["Khaki Carpenter Pants"])
  })

  test("TONAL: the rest follow the colour of a piece you picked", () => {
    // A brown shirt kept: the tan pants, the beige family.
    expect([...picksOver("pants", prefs({ palette: "TONAL" }), [brownFlannel], ["pants", "shoes"]).keys()].map(nameOf)).toEqual(["Khaki Carpenter Pants"])
    // A grey hoodie kept: the grey cargos and black trousers, not the tan.
    expect([...picksOver("pants", prefs({ palette: "TONAL" }), [greyHoodie], ["pants"]).keys()].map(nameOf).sort()).toEqual(["Black Slim Trousers", "Grey Nylon Cargos"])
  })

  test("OVERSIZED: the boxy tee and the baggy cargos", () => {
    expect([...picksOver("shirt", prefs({ silhouette: "OVERSIZED" })).keys()].map(nameOf)).toEqual(["Black Tee"])
    expect([...picksOver("pants", prefs({ silhouette: "OVERSIZED" })).keys()].map(nameOf)).toEqual(["Grey Nylon Cargos"])
  })

  test("BALANCED: a roomy top gets close pants, and a close one roomy pants", () => {
    expect([...picksOver("pants", prefs({ silhouette: "BALANCED" }), [blackTee], ["pants"]).keys()].map(nameOf)).toEqual(["Black Slim Trousers"])
    expect([...picksOver("pants", prefs({ silhouette: "BALANCED" }), [whiteTee], ["pants"]).keys()].map(nameOf).sort()).toEqual(["Grey Nylon Cargos", "Khaki Carpenter Pants"])
  })

  test("a tag of your own picks the pieces that say it", () => {
    expect([...picksOver("pants", prefs({ tags: ["nylon"] })).keys()].map(nameOf)).toEqual(["Grey Nylon Cargos"])
    // "flannels" finds the flannel.
    expect([...picksOver("shirt", prefs({ tags: ["flannels"] })).keys()].map(nameOf)).toEqual(["Brown Flannel Overshirt"])
  })

  test("nothing fits: picked at random anyway, and said so", () => {
    const result = shuffleOutfit({ rows, items: closet, kept: [], fill: ALL, preferences: prefs({ tags: ["sequins"] }), random: seeded(2) })
    expect(result.picks.shirt).toBeTruthy()
    expect(result.unmatched).toEqual(["shirt", "pants", "shoes"])
    // The extras stay out when nothing fits.
    expect(result.picks.hoodie).toBeNull()
    expect(result.picks.hat).toBeNull()
    expect(result.accessories).toEqual([])
  })

  test("an extra goes in only when something in its row fits", () => {
    // Workwear: the olive chore jacket fits, the grey hoodie doesn't.
    const seen = picksOver("jacket", prefs({ aesthetic: "WORKWEAR" }))
    expect(new Set([...seen.keys()].map(nameOf))).toEqual(new Set(["Olive Canvas Chore Jacket", null]))
    expect([...picksOver("hoodie", prefs({ aesthetic: "WORKWEAR" })).keys()]).toEqual([null])
  })
})

describe("the preferences kept in the browser", () => {
  test("read back, and anything else ignored", () => {
    expect(parsePreferences(null)).toEqual(NO_PREFERENCES)
    expect(parsePreferences("not json")).toEqual(NO_PREFERENCES)
    expect(
      parsePreferences(JSON.stringify({ aesthetic: "WORKWEAR", silhouette: "WIGGLY", palette: "EARTH", tags: ["  Technical ", "technical", 4, "layered", "a", "b", "c", "d"] }))
    ).toEqual({ aesthetic: "WORKWEAR", silhouette: null, palette: "EARTH", tags: ["technical", "layered", "a", "b", "c"] })
  })
})
