// RATE MY WARDROBE on the analytics page (convex/rateWardrobe.ts,
// convex/wardrobeReview.ts, convex/wardrobeSummary.ts): the closet in words,
// without brands or prices; AI's reply, checked; the rating saved, and
// marked out of date once the closet changes. And a piece's CONDITION, from
// its edit menu, and its PRICE from ADD PRICES (convex/items.ts).
import { convexTest } from "convex-test"
import { afterEach, describe, expect, test, vi } from "vitest"
import schema from "../convex/schema"
import { api } from "../convex/_generated/api"
import type { Id } from "../convex/_generated/dataModel"
import { readReview, wardrobeSummary, type SummaryPiece } from "../convex/wardrobeSummary"
import { yesToAi } from "./yesToAi"

const modules = import.meta.glob("../convex/**/*.*s")
type T = ReturnType<typeof convexTest>

const A = "A".repeat(25)
const B = "B".repeat(25)

const tee: SummaryPiece & Record<string, unknown> = {
  category: "SHIRTS",
  subcategory: "T-SHIRTS",
  code: "SH-01",
  name: "Heavyweight White Tee",
  brand: "Lady White Co",
  itemValue: "$95",
  colors: [{ name: "WHITE", hex: "#ffffff" }],
  material: "heavyweight cotton jersey",
  silhouette: "boxy",
  tags: ["minimalist"],
  condition: "GOOD",
  description: "A thick, boxy tee with a ribbed collar.",
}
const pants: SummaryPiece = { category: "PANTS", subcategory: "LONG PANTS", code: "PT-01", name: "Black Cargos", colors: [{ name: "BLACK", hex: "#000000" }] }
const shoes: SummaryPiece = { category: "SHOES", subcategory: "SNEAKERS", code: "SH-02", name: "Grey Runners", primaryColor: { name: "GRAY", hex: "#888888" } }
const scent: SummaryPiece = { category: "ACCESSORIES", subcategory: "FRAGRANCES", code: "AC-01", name: "Santal" }

describe("the closet in words", () => {
  test("a line a piece, with an id, its analysis and condition, and no brand or price", () => {
    const summary = wardrobeSummary([tee, pants, scent, shoes])
    expect(summary.ids).toEqual(["p1", "p2", "p3"])
    expect(summary.text.split("\n")).toEqual([
      "p1 | SHIRTS / T-SHIRTS | Heavyweight White Tee | colors: white | material: heavyweight cotton jersey | fit: boxy | styles: minimalist | condition: GOOD | about: A thick, boxy tee with a ribbed collar.",
      "p2 | PANTS / LONG PANTS | Black Cargos | colors: black",
      "p3 | SHOES / SNEAKERS | Grey Runners | colors: gray",
    ])
    expect(summary.text).not.toMatch(/Lady White|\$95|Santal/)
  })

  test("a long description is cut at a word", () => {
    const long = wardrobeSummary([{ ...pants, description: "word ".repeat(80) }]).text
    expect(long).toMatch(/about: (word ){40,}word…$/)
    expect(long.length).toBeLessThan(300)
  })

  test("the fingerprint changes with what's sent, and only that", () => {
    const base = wardrobeSummary([tee, pants, shoes]).fingerprint
    expect(wardrobeSummary([{ ...tee, timesWorn: 9, itemValue: "$120", favorite: true } as SummaryPiece, pants, shoes]).fingerprint).toBe(base)
    expect(wardrobeSummary([{ ...tee, condition: "WORN" }, pants, shoes]).fingerprint).not.toBe(base)
    expect(wardrobeSummary([tee, pants]).fingerprint).not.toBe(base)
  })
})

describe("checking the reply", () => {
  const ids = ["p1", "p2", "p3"]
  const good = {
    pieces: [
      { id: "p1", quality: 8 },
      { id: "p2", quality: 6 },
      { id: "p3", quality: null },
    ],
    qualityWhy: "Solid basics, with the tee the best made.",
    individuality: { score: 5.5, why: "Clean but without a signature yet." },
    materials: { score: 7, why: "Matte cottons and nylon sit well together." },
  }

  test("averages the pieces it could judge", () => {
    expect(readReview(good, ids)).toEqual({
      reading: {
        quality: { score: 7, rated: 2, why: good.qualityWhy },
        individuality: { score: 5.5, why: good.individuality.why },
        materials: { score: 7, why: good.materials.why },
      },
    })
  })

  test("no piece judged: no quality", () => {
    const none = { ...good, pieces: ids.map((id) => ({ id, quality: null })), qualityWhy: "" }
    expect(readReview(none, ids)).toEqual({ reading: { individuality: { score: 5.5, why: good.individuality.why }, materials: { score: 7, why: good.materials.why } } })
  })

  test("says what's wrong, to ask again", () => {
    const result = readReview({ pieces: [{ id: "p1", quality: 14 }], individuality: { score: 0, why: "" }, materials: { score: 7 } }, ids)
    expect("problems" in result && result.problems).toEqual([
      '"pieces" entry p1 needs "quality" as a number from 1 to 10, or null',
      '"pieces" must have an entry for every piece: missing p1, p2, p3',
      '"individuality.score" must be a number from 1 to 10',
      '"individuality.why" was missing or too short: say why the score is what it is',
      '"materials.why" was missing or too short: say why the score is what it is',
    ])
  })

  test("a piece left out of a big closet is as good as a null", () => {
    const many = Array.from({ length: 20 }, (_, i) => `p${i + 1}`)
    const reply = { ...good, pieces: many.slice(1).map((id) => ({ id, quality: 6 })) }
    expect(readReview(reply, many)).toMatchObject({ reading: { quality: { score: 6, rated: 19 } } })
  })
})

describe("RATE MY WARDROBE", () => {
  let requests: string[] = []
  let replies: unknown[] = []
  afterEach(() => {
    vi.unstubAllGlobals()
    requests = []
    replies = []
  })
  const reply = {
    pieces: [
      { id: "p1", quality: 8 },
      { id: "p2", quality: 6.5 },
      { id: "p3", quality: 7 },
    ],
    qualityWhy: "Well-made basics throughout.",
    individuality: { score: 6, why: "Coherent, if a little expected." },
    materials: { score: 8, why: "The cottons and nylons layer well." },
  }
  function answer() {
    process.env.ANTHROPIC_API_KEY = "test-key"
    vi.stubGlobal("fetch", async (_input: RequestInfo | URL, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body))
      requests.push(body.messages[0].content[0].text)
      const next = replies.length > 1 ? replies.shift() : (replies[0] ?? reply)
      if (next instanceof Response) return next
      return new Response(JSON.stringify({ content: [{ type: "text", text: typeof next === "string" ? next : JSON.stringify(next) }] }), {
        headers: { "content-type": "application/json" },
      })
    })
  }

  async function closet(t: T, owner = A): Promise<Id<"items">[]> {
    const ids: Id<"items">[] = []
    for (const [i, piece] of [tee, pants, shoes, scent].entries()) {
      ids.push(await t.run((ctx) => ctx.db.insert("items", { ...piece, owner, createdAt: i } as never)))
    }
    return ids
  }

  test("rates the closet from its words, and saves it", async () => {
    answer()
    const t = await yesToAi(convexTest(schema, modules))
    await closet(t)
    expect(await t.query(api.wardrobeReview.overview, { device: A })).toEqual({ review: null, outfits: [] })
    await t.action(api.rateWardrobe.rateWardrobe, { device: A })
    expect(requests).toHaveLength(1)
    expect(requests[0]).toContain("p1 | SHIRTS / T-SHIRTS | Heavyweight White Tee")
    expect(requests[0]).not.toContain("Lady White")
    const { review } = await t.query(api.wardrobeReview.overview, { device: A })
    expect(review).toMatchObject({
      pieces: 3,
      quality: { score: 7.2, rated: 3, why: reply.qualityWhy },
      individuality: reply.individuality,
      materials: reply.materials,
      stale: false,
    })
    // Rated again, it replaces the last.
    await t.action(api.rateWardrobe.rateWardrobe, { device: A })
    expect(await t.run((ctx) => ctx.db.query("wardrobeReviews").collect())).toHaveLength(1)
    // Only this closet sees it.
    expect((await t.query(api.wardrobeReview.overview, { device: B })).review).toBeNull()
  })

  test("is out of date once a piece changes, but not when one's worn", async () => {
    answer()
    const t = await yesToAi(convexTest(schema, modules))
    const [teeId] = await closet(t)
    await t.action(api.rateWardrobe.rateWardrobe, { device: A })
    await t.run((ctx) => ctx.db.patch(teeId, { timesWorn: 4, itemValue: "$80" }))
    expect((await t.query(api.wardrobeReview.overview, { device: A })).review?.stale).toBe(false)
    await t.run((ctx) => ctx.db.patch(teeId, { colors: [{ name: "CREAM", hex: "#eee" }] }))
    expect((await t.query(api.wardrobeReview.overview, { device: A })).review?.stale).toBe(true)
  })

  test("asks again when the reply doesn't check out", async () => {
    answer()
    replies = ["not json", { ...reply, materials: { score: 11, why: "Too good to be true here." } }, reply]
    const t = await yesToAi(convexTest(schema, modules))
    await closet(t)
    await t.action(api.rateWardrobe.rateWardrobe, { device: A })
    expect(requests).toHaveLength(3)
    expect(requests[2]).toMatch(/^IMPORTANT CORRECTION: .*"materials.score" must be a number from 1 to 10/)
  })

  test("says in words what went wrong", async () => {
    answer()
    replies = [new Response(JSON.stringify({ error: { message: "Your credit balance is too low to access the Anthropic API." } }), { status: 400 })]
    const t = await yesToAi(convexTest(schema, modules))
    await closet(t)
    await expect(t.action(api.rateWardrobe.rateWardrobe, { device: A })).rejects.toThrow("Anthropic credit has run out")
    expect((await t.query(api.wardrobeReview.overview, { device: A })).review).toBeNull()
  })

  test("needs a few pieces", async () => {
    answer()
    const t = await yesToAi(convexTest(schema, modules))
    await t.run((ctx) => ctx.db.insert("items", { ...pants, owner: A, createdAt: 1 } as never))
    await expect(t.action(api.rateWardrobe.rateWardrobe, { device: A })).rejects.toThrow("Add a few more pieces first")
    expect(requests).toHaveLength(0)
  })

  test("gives the saved outfits' seasons and occasions, for BALANCE", async () => {
    const t = await yesToAi(convexTest(schema, modules))
    const [shirtId, pantsId] = await closet(t)
    await t.run((ctx) =>
      ctx.db.insert("outfits", { owner: A, shirtId, pantsId, accessoryIds: [], createdAt: 1, seasons: ["Summer"], occasions: ["Daily"] } as never)
    )
    expect((await t.query(api.wardrobeReview.overview, { device: A })).outfits).toEqual([{ seasons: ["Summer"], occasions: ["Daily"] }])
  })
})

describe("a piece's condition", () => {
  test("is set and cleared from the edit menu, and left alone by an older page", async () => {
    const t = await yesToAi(convexTest(schema, modules))
    const id = await t.run((ctx) => ctx.db.insert("items", { ...pants, owner: A, createdAt: 1 } as never))
    const edit = (condition?: "NEW" | "GOOD" | "WORN" | "") =>
      t.mutation(api.items.updateItem, { device: A, id, category: "PANTS", subcategory: "LONG PANTS", name: "Black Cargos", condition })
    const stored = async () => (await t.run((ctx) => ctx.db.get(id)))?.condition
    await edit("WORN")
    expect(await stored()).toBe("WORN")
    await edit()
    expect(await stored()).toBe("WORN")
    await edit("")
    expect(await stored()).toBeUndefined()
  })
})

describe("a piece's price", () => {
  test("ADD PRICES sets it on its own, and clears it", async () => {
    const t = await yesToAi(convexTest(schema, modules))
    const id = await t.run((ctx) => ctx.db.insert("items", { ...pants, owner: A, createdAt: 1, name: "Black Cargos" } as never))
    const stored = async () => await t.run((ctx) => ctx.db.get(id))
    await t.mutation(api.items.setPrice, { device: A, id, price: "  $67 " })
    expect(await stored()).toMatchObject({ itemValue: "$67", name: "Black Cargos", category: "PANTS" })
    await t.mutation(api.items.setPrice, { device: A, id, price: "" })
    expect((await stored())?.itemValue).toBeUndefined()
  })

  test("only on your own pieces, and not too long", async () => {
    const t = await yesToAi(convexTest(schema, modules))
    const id = await t.run((ctx) => ctx.db.insert("items", { ...pants, owner: A, createdAt: 1 } as never))
    await expect(t.mutation(api.items.setPrice, { device: B, id, price: "$5" })).rejects.toThrow("isn't in your closet")
    await expect(t.mutation(api.items.setPrice, { device: A, id, price: "$".repeat(21) })).rejects.toThrow("too long")
    expect((await t.run((ctx) => ctx.db.get(id)))?.itemValue).toBeUndefined()
  })
})
