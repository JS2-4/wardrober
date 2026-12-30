// @vitest-environment node
// The analytics page's numbers (app/analytics/wardrobeRating.ts): the
// wardrobe rating's calculated parts, the overall, purchase cost and wear.
import { describe, expect, test } from "vitest"
import {
  balanceOf,
  basisOf,
  breakdown,
  byPrice,
  CRITERIA,
  cohesionOf,
  individualityOf,
  leastWorn,
  MOST_CHECKED,
  moneyText,
  mostWorn,
  overallOf,
  parseValue,
  priceByCategory,
  purchaseCost,
  qualityOf,
  rateWardrobe,
  utilization,
  versatilityOf,
  type Part,
  type RatingPiece,
  type Review,
} from "../app/analytics/wardrobeRating"
import { priceText, typedPrice } from "../app/price"

let n = 0
const piece = (category: string, subcategory: string, extra: Partial<RatingPiece> = {}): RatingPiece => ({
  _id: `i${++n}`,
  code: `X-${n}`,
  category,
  subcategory,
  createdAt: n,
  ...extra,
})
const color = (...names: string[]) => ({ colors: names.map((name) => ({ name, hex: "#000000" })) })

// A small closet that goes together: neutrals, one style.
const cohesive = (): RatingPiece[] => [
  piece("SHIRTS", "T-SHIRTS", { ...color("BLACK"), tags: ["minimalist"] }),
  piece("SHIRTS", "T-SHIRTS", { ...color("WHITE"), tags: ["minimalist"] }),
  piece("SHIRTS", "LONG SLEEVE", { ...color("GRAY"), tags: ["minimalist", "classic"] }),
  piece("PANTS", "LONG PANTS", { ...color("BLACK"), tags: ["minimalist"] }),
  piece("PANTS", "SHORTS", { ...color("BEIGE"), tags: ["minimalist"] }),
  piece("SHOES", "SNEAKERS", { ...color("WHITE"), tags: ["minimalist"] }),
  piece("OUTERWEAR", "JACKETS", { ...color("NAVY"), tags: ["minimalist", "classic"] }),
  piece("ACCESSORIES", "HATS", { ...color("BLACK"), tags: ["minimalist"] }),
]

// One that doesn't: loud colours of different families, styles all over.
const clashing = (): RatingPiece[] => [
  piece("SHIRTS", "T-SHIRTS", { ...color("RED"), tags: ["grunge"] }),
  piece("SHIRTS", "T-SHIRTS", { ...color("PURPLE"), tags: ["preppy"] }),
  piece("PANTS", "LONG PANTS", { ...color("GREEN"), tags: ["gorpcore"] }),
  piece("PANTS", "LONG PANTS", { ...color("ORANGE"), tags: ["luxury"] }),
  piece("SHOES", "SNEAKERS", { ...color("YELLOW"), tags: ["military"] }),
]

const review: Review = {
  quality: { score: 7, rated: 8, why: "Well-made basics with clean construction." },
  individuality: { score: 6, why: "Clean but familiar minimalism." },
  materials: { score: 9, why: "Cottons and wools sit well together." },
}

describe("cohesion", () => {
  test("a closet whose colours and styles go together beats one that clashes", () => {
    const good = cohesionOf(cohesive())
    const bad = cohesionOf(clashing())
    expect(good.score).not.toBeNull()
    expect(bad.score).not.toBeNull()
    expect(good.score!).toBeGreaterThan(7)
    expect(bad.score!).toBeLessThan(4)
    expect(good.why).toMatch(/pair well/)
    expect(bad.why).toMatch(/clash/)
  })

  test("needs two categories to compare", () => {
    expect(cohesionOf([piece("SHIRTS", "T-SHIRTS"), piece("SHIRTS", "T-SHIRTS")]).score).toBeNull()
  })

  test("only judges what's known: a piece not yet analyzed doesn't drag it down", () => {
    const closet = cohesive()
    const withUnread = [...closet, piece("PANTS", "LONG PANTS"), piece("OUTERWEAR", "HOODIES")]
    expect(cohesionOf(withUnread).score).toBe(cohesionOf(closet).score)
    expect(cohesionOf([piece("SHIRTS", "T-SHIRTS"), piece("PANTS", "LONG PANTS")])).toMatchObject({ score: null, why: expect.stringMatching(/^Analyze/) })
  })

  test("a fragrance's bottle doesn't count", () => {
    const closet = cohesive()
    const withScent = [...closet, piece("ACCESSORIES", "FRAGRANCES", { ...color("PINK") })]
    expect(cohesionOf(withScent).score).toBe(cohesionOf(closet).score)
  })

  test("AI's read of the materials is a fifth of it, once rated", () => {
    const calculated = cohesionOf(cohesive()).score!
    const rated = cohesionOf(cohesive(), review)
    expect(rated.ai).toBe(true)
    expect(rated.score).toBeCloseTo(0.8 * calculated + 0.2 * 9, 1)
    expect(rated.why).toContain("Cottons and wools")
  })
})

describe("versatility", () => {
  test("counts the shirt, pants and footwear combinations that go together", () => {
    const result = versatilityOf(cohesive())
    // 3 shirts × 2 pants × 1 footwear, all neutral and minimalist.
    expect(result.outfits).toBe(6)
    expect(result.estimated).toBe(false)
    expect(result.why).toMatch(/^6 outfits go together, using 7 of 7 pieces\.$/)
  })

  test("leaves out combinations that clash or don't make sense", () => {
    const shirt = piece("SHIRTS", "T-SHIRTS", { ...color("WHITE") })
    const shorts = piece("PANTS", "SHORTS", { ...color("BLACK") })
    const boots = piece("SHOES", "BOOTS", { ...color("BLACK") })
    const sneakers = piece("SHOES", "SNEAKERS", { ...color("WHITE") })
    expect(versatilityOf([shirt, shorts, boots]).outfits).toBe(0)
    expect(versatilityOf([shirt, shorts, boots, sneakers]).outfits).toBe(1)
    expect(versatilityOf(clashing()).outfits).toBe(0)
  })

  test("more outfits, more of the closet in one: a higher score", () => {
    const small = versatilityOf(cohesive().filter((p) => p.category !== "OUTERWEAR")).score!
    const bigger = versatilityOf([
      ...cohesive(),
      piece("SHIRTS", "BUTTON UP", { ...color("WHITE"), tags: ["minimalist"] }),
      piece("PANTS", "LONG PANTS", { ...color("GRAY"), tags: ["minimalist"] }),
      piece("SHOES", "SNEAKERS", { ...color("BLACK"), tags: ["minimalist"] }),
    ]).score!
    expect(bigger).toBeGreaterThan(small)
    expect(versatilityOf(clashing()).score!).toBeLessThan(small)
  })

  test("needs a shirt, pants and footwear", () => {
    const result = versatilityOf([piece("SHIRTS", "T-SHIRTS"), piece("PANTS", "LONG PANTS")])
    expect(result.score).toBeNull()
    expect(result.why).toMatch(/footwear/)
  })

  test("pieces that haven't been read are left out, not counted as clashing", () => {
    const unread = [piece("SHIRTS", "T-SHIRTS"), piece("PANTS", "LONG PANTS"), piece("SHOES", "SNEAKERS")]
    expect(versatilityOf(unread)).toMatchObject({ score: null, outfits: 0, why: expect.stringMatching(/^Analyze a shirt/) })
    // One of the three read isn't an outfit either.
    expect(versatilityOf([...unread, piece("SHIRTS", "T-SHIRTS", color("WHITE"))]).score).toBeNull()
    const closet = cohesive()
    const both = versatilityOf([...closet, ...unread])
    expect(both.score).toBe(versatilityOf(closet).score)
    expect(both.why).toBe("6 outfits go together, using 7 of 7 analyzed pieces.")
  })

  test("a big closet is judged from a sample, the same every time", () => {
    const big: RatingPiece[] = []
    for (let i = 0; i < 30; i++) big.push(piece("SHIRTS", "T-SHIRTS", { ...color(i % 2 ? "BLACK" : "RED") }))
    for (let i = 0; i < 30; i++) big.push(piece("PANTS", "LONG PANTS", { ...color(i % 2 ? "GRAY" : "GREEN") }))
    for (let i = 0; i < 30; i++) big.push(piece("SHOES", "SNEAKERS", { ...color("WHITE") }))
    expect(30 * 30 * 30).toBeGreaterThan(MOST_CHECKED)
    const first = versatilityOf(big)
    expect(first.estimated).toBe(true)
    expect(first.why).toMatch(/^About /)
    expect(versatilityOf(big)).toEqual(first)
    // Every black or red shirt with grey pants goes; red with green doesn't.
    expect(first.outfits).toBeGreaterThan(27000 * 0.4)
    expect(first.outfits).toBeLessThan(27000 * 0.9)
  })
})

describe("balance", () => {
  test("a closet covering every category in good proportion does well", () => {
    const closet = [
      ...cohesive(),
      piece("SHIRTS", "T-SHIRTS"),
      piece("SHOES", "BOOTS"),
    ]
    const result = balanceOf(closet)
    expect(result.score!).toBeGreaterThan(8)
    expect(result.why).toMatch(/Covers every category/)
  })

  test("says what's missing", () => {
    const result = balanceOf([piece("SHIRTS", "T-SHIRTS"), piece("PANTS", "SHORTS")])
    expect(result.why).toMatch(/^No outerwear, footwear and accessories yet\./)
    expect(result.score!).toBeLessThan(6)
  })

  test("says when one category is out of proportion", () => {
    const closet = [
      ...Array.from({ length: 12 }, () => piece("SHIRTS", "T-SHIRTS")),
      piece("PANTS", "LONG PANTS"),
      piece("SHOES", "BOOTS"),
      piece("OUTERWEAR", "COATS"),
      piece("ACCESSORIES", "HATS"),
    ]
    expect(balanceOf(closet).why).toMatch(/Heavy on shirts/)
  })

  test("needs something for warm and cold weather", () => {
    const winter = [piece("SHIRTS", "LONG SLEEVE"), piece("PANTS", "LONG PANTS"), piece("SHOES", "BOOTS"), piece("OUTERWEAR", "COATS")]
    expect(balanceOf(winter).why).toMatch(/warm weather/)
  })

  test("checks the saved outfits cover what you dress for", () => {
    const closet = cohesive()
    const outfits = [{ seasons: ["Summer"], occasions: ["Daily", "School"] }]
    const covered = balanceOf(closet, outfits, ["Daily", "School"])
    const short = balanceOf(closet, outfits, ["Daily", "Work", "Formal"])
    expect(covered.score!).toBeGreaterThan(short.score!)
    expect(short.why).toMatch(/No saved outfit for Work and Formal yet\./)
  })

  test("an empty closet isn't known", () => {
    expect(balanceOf([]).score).toBeNull()
  })
})

describe("piece quality and individuality", () => {
  test("piece quality is AI's alone", () => {
    expect(qualityOf(null).score).toBeNull()
    expect(qualityOf(review)).toEqual({ score: 7, why: review.quality!.why, ai: true })
  })

  test("individuality is estimated from the style tags until AI rates it", () => {
    const focused = individualityOf(cohesive())
    expect(focused.estimate).toBe(true)
    expect(focused.why).toBe("A clear thread of Minimalist and Classic runs through it.")
    const spread = individualityOf(clashing())
    expect(spread.score!).toBeLessThan(focused.score!)
    expect(individualityOf(cohesive(), review)).toEqual({ score: 6, why: review.individuality.why, ai: true })
  })

  test("needs a few tagged pieces to estimate", () => {
    expect(individualityOf([piece("SHIRTS", "T-SHIRTS", { tags: ["streetwear"] })]).score).toBeNull()
  })
})

describe("the overall rating", () => {
  const part = (score: number | null): Part => ({ score, why: "", ai: false })

  test("is the criteria's weighted average", () => {
    expect(CRITERIA.reduce((total, { weight }) => total + weight, 0)).toBe(100)
    expect(overallOf({ cohesion: part(8), versatility: part(6), quality: part(7), balance: part(9), individuality: part(5) })).toBe(
      Math.round((0.3 * 8 + 0.25 * 6 + 0.2 * 7 + 0.15 * 9 + 0.1 * 5) * 10) / 10
    )
  })

  test("the known parts share an unknown one's weight", () => {
    expect(overallOf({ cohesion: part(8), versatility: part(6), quality: part(null), balance: part(9), individuality: part(5) })).toBe(
      Math.round(((30 * 8 + 25 * 6 + 15 * 9 + 10 * 5) / 80) * 10) / 10
    )
    expect(overallOf({ cohesion: part(null), versatility: part(null), quality: part(null), balance: part(null), individuality: part(null) })).toBeNull()
  })

  test("there isn't one until half the weight is known", () => {
    // Cohesion and balance: 45.
    expect(overallOf({ cohesion: part(8), versatility: part(null), quality: part(null), balance: part(9), individuality: part(null) })).toBeNull()
    // And individuality: 55.
    expect(overallOf({ cohesion: part(8), versatility: part(null), quality: part(null), balance: part(9), individuality: part(5) })).toBe(7.7)
  })

  test("a closet AI hasn't read isn't rated, however big", () => {
    const three = [piece("SHIRTS", "T-SHIRTS"), piece("PANTS", "LONG PANTS"), piece("SHOES", "SNEAKERS")]
    const forty = Array.from({ length: 10 }, () => [
      piece("SHIRTS", "T-SHIRTS"),
      piece("PANTS", "LONG PANTS"),
      piece("SHOES", "SNEAKERS"),
      piece("OUTERWEAR", "COATS"),
    ]).flat()
    for (const closet of [three, forty]) {
      const rated = rateWardrobe(closet)
      expect(rated.overall).toBeNull()
      expect(rated.parts.balance.score).not.toBeNull()
      expect(basisOf(closet, rated.overall)).toEqual({ note: "Not enough to rate yet", early: false })
    }
  })

  test("says what it's from, and that it's early under ten pieces", () => {
    const closet = cohesive()
    const overall = rateWardrobe(closet).overall
    expect(overall).not.toBeNull()
    expect(basisOf(closet, overall)).toEqual({ note: "Early estimate from 8 pieces", early: true })
    const ten = [...closet, piece("SHOES", "BOOTS", color("BLACK")), piece("PANTS", "LONG PANTS", color("GRAY"))]
    expect(basisOf(ten, 8)).toEqual({ note: "Estimated from 10 pieces", early: false })
    // Unread ones aren't what it's from; one read without a colour is.
    expect(basisOf([...ten, piece("SHOES", "BOOTS")], 8).note).toBe("Estimated from 10 of 11 pieces")
    expect(basisOf([...ten, piece("ACCESSORIES", "FRAGRANCES", { analyzedAt: 1 })], 8).note).toBe("Estimated from 11 pieces")
    expect(basisOf(closet, overall, review)).toEqual({ note: "Early estimate from 8 rated pieces", early: true })
    expect(basisOf(ten, 8, { ...review, quality: { score: 7, rated: 10, why: "" } })).toEqual({ note: "Based on 10 rated pieces", early: false })
    expect(basisOf([], null)).toEqual({ note: "Add pieces to rate your wardrobe", early: false })
  })

  test("rateWardrobe puts it all together", () => {
    const rated = rateWardrobe(cohesive(), { review })
    expect(rated.parts.quality.score).toBe(7)
    expect(rated.outfits).toBe(6)
    expect(rated.overall).toBe(overallOf(rated.parts))
    expect(rateWardrobe([]).overall).toBeNull()
  })
})

describe("purchase cost", () => {
  test("reads what ITEM VALUE says", () => {
    expect(parseValue("$437")).toEqual({ amount: 437, symbol: "$" })
    expect(parseValue("1,200")).toEqual({ amount: 1200, symbol: null })
    expect(parseValue("€80.50")).toEqual({ amount: 80.5, symbol: "€" })
    expect(parseValue("$1.2k")).toEqual({ amount: 1200, symbol: "$" })
    expect(parseValue("about 60 £")).toEqual({ amount: 60, symbol: "£" })
    expect(parseValue("gift")).toBeNull()
    expect(parseValue(undefined)).toBeNull()
  })

  test("adds them up, in the symbol most use", () => {
    const cost = purchaseCost([
      piece("SHIRTS", "T-SHIRTS", { itemValue: "$40" }),
      piece("PANTS", "LONG PANTS", { itemValue: "120" }),
      piece("SHOES", "SNEAKERS", { itemValue: "$1,100" }),
      piece("SHOES", "BOOTS"),
    ])
    expect(cost).toEqual({ total: 1260, symbol: "$", counted: 3, of: 4 })
    expect(moneyText(cost.total, cost.symbol)).toBe("$1,260")
    expect(purchaseCost([]).symbol).toBe("$")
  })
})

describe("PRICES", () => {
  test("the pieces with a price, most expensive first", () => {
    const cheap = piece("SHIRTS", "T-SHIRTS", { itemValue: "$40" })
    const dear = piece("OUTERWEAR", "COATS", { itemValue: "$1,100" })
    const middle = piece("PANTS", "LONG PANTS", { itemValue: "€120" })
    const alsoMiddle = piece("SHOES", "SNEAKERS", { itemValue: "120" })
    const unpriced = piece("SHOES", "BOOTS", { itemValue: "gift" })
    expect(byPrice([cheap, alsoMiddle, unpriced, dear, middle])).toEqual([
      { piece: dear, amount: 1100, symbol: "$" },
      { piece: middle, amount: 120, symbol: "€" },
      { piece: alsoMiddle, amount: 120, symbol: null },
      { piece: cheap, amount: 40, symbol: "$" },
    ])
    expect(byPrice([])).toEqual([])
  })
})

describe("price by category", () => {
  test("each category's total, how many are priced, and their average", () => {
    const closet = [
      piece("SHIRTS", "T-SHIRTS", { itemValue: "$40" }),
      piece("SHIRTS", "BUTTON UP", { itemValue: "$80" }),
      piece("SHIRTS", "T-SHIRTS"),
      piece("SHOES", "BOOTS", { itemValue: "$1,100" }),
    ]
    expect(priceByCategory(closet, ["OUTERWEAR", "SHIRTS", "SHOES"])).toEqual([
      { category: "OUTERWEAR", total: 0, priced: 0, average: 0 },
      { category: "SHIRTS", total: 120, priced: 2, average: 60 },
      { category: "SHOES", total: 1100, priced: 1, average: 1100 },
    ])
  })
})

describe("ADD PRICES", () => {
  test("a bare number gets the closet's symbol; anything else stays as written", () => {
    expect(priceText("67", "$")).toBe("$67")
    expect(priceText(" 1200 ", "$")).toBe("$1,200")
    expect(priceText("1,200", "€")).toBe("€1,200")
    expect(priceText("49.5", "$")).toBe("$49.50")
    expect(priceText("£80", "$")).toBe("£80")
    expect(priceText("gift", "$")).toBe("gift")
    expect(priceText("  ", "$")).toBe("")
    expect(parseValue(priceText("1200", "$"))).toEqual({ amount: 1200, symbol: "$" })
    // With the sign that went in as it was typed.
    expect(priceText("$1200", "$")).toBe("$1,200")
    expect(priceText("$49.5", "$")).toBe("$49.50")
    expect(priceText("$49.", "$")).toBe("$49")
    expect(priceText("€1200", "$")).toBe("€1,200")
    expect(priceText("$1.2k", "$")).toBe("$1.2k")
  })

  test("the sign goes in with the first digit, and out with the last", () => {
    // Typed a key at a time, each onto what the box shows.
    const typing = (keys: string, symbol?: string) => [...keys].reduce((shown, key) => typedPrice(shown + key, symbol), "")
    expect(typing("6")).toBe("$6")
    expect(typing("67")).toBe("$67")
    expect(typing("49.50")).toBe("$49.50")
    expect(typing(".99")).toBe("$.99")
    expect(typing("120", "€")).toBe("€120")
    expect(typedPrice("$")).toBe("")
    expect(typedPrice("")).toBe("")
    // Your own sign, before or after; and words, are yours.
    expect(typing("$67")).toBe("$67")
    expect(typing("£80")).toBe("£80")
    expect(typing("80€")).toBe("80€")
    expect(typing("gift")).toBe("gift")
    // Pasted whole.
    expect(typedPrice(" 1,200")).toBe("$1,200")
  })
})

describe("wear", () => {
  const worn = [
    piece("SHIRTS", "T-SHIRTS", { timesWorn: 3 }),
    piece("SHIRTS", "T-SHIRTS", { timesWorn: 9 }),
    piece("PANTS", "LONG PANTS", { timesWorn: 0 }),
    piece("SHOES", "SNEAKERS", { timesWorn: 5 }),
    piece("SHOES", "BOOTS"),
  ]

  test("utilization is the share of pieces worn at all", () => {
    expect(utilization(worn)).toEqual({ worn: 3, of: 5, percent: 60 })
    expect(utilization([])).toEqual({ worn: 0, of: 0, percent: 0 })
  })

  test("most worn: by category or all, only pieces worn", () => {
    expect(mostWorn(worn, "ALL", 3).map((p) => p.timesWorn)).toEqual([9, 5, 3])
    expect(mostWorn(worn, "SHIRTS", 5).map((p) => p.timesWorn)).toEqual([9, 3])
    expect(mostWorn(worn, "PANTS", 5)).toEqual([])
  })

  test("least worn: fewest wears, longest in the closet first", () => {
    expect(leastWorn(worn, 3).map((p) => p._id)).toEqual([worn[2]._id, worn[4]._id, worn[0]._id])
  })

  test("breakdown counts each category, in order", () => {
    expect(breakdown(worn, ["OUTERWEAR", "SHIRTS", "PANTS", "SHOES"])).toEqual([
      { category: "OUTERWEAR", count: 0 },
      { category: "SHIRTS", count: 2 },
      { category: "PANTS", count: 1 },
      { category: "SHOES", count: 2 },
    ])
  })
})
