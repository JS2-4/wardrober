// @vitest-environment node
// A piece's style tags (convex/pieceTags.ts): one to three of the outfits'
// list, from its analysis, or for pieces from before, all of a closet's at
// once in one text-only question. Claude, and the analysis's photo download,
// are answered by a fake fetch, as in pieceDetails.test.ts.
import { convexTest } from "convex-test"
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import schema from "../convex/schema"
import { api } from "../convex/_generated/api"
import { resolveStyleTags } from "../convex/pieceTags"
import { yesToAi } from "./yesToAi"

const modules = import.meta.glob("../convex/**/*.*s")

const A = "A".repeat(25)
const B = "B".repeat(25)

let answer: unknown = {}
let prompts: string[] = []

async function fakeFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const url = String(input instanceof Request ? input.url : input)
  if (!url.startsWith("https://api.anthropic.com/")) {
    return new Response(new Uint8Array(64).fill(7), { headers: { "content-type": "image/png" } })
  }
  const content = JSON.parse(String(init?.body)).messages[0].content
  prompts.push(typeof content === "string" ? content : content.find((part: { type: string }) => part.type === "text").text)
  return new Response(
    JSON.stringify({ content: [{ type: "text", text: JSON.stringify(answer) }], stop_reason: "end_turn" }),
    { status: 200, headers: { "content-type": "application/json" } }
  )
}

beforeEach(() => {
  process.env.ANTHROPIC_API_KEY = "test-key"
  answer = {}
  prompts = []
  vi.stubGlobal("fetch", fakeFetch)
})
afterEach(() => {
  delete process.env.ANTHROPIC_API_KEY
  vi.unstubAllGlobals()
})

const piece = (t: ReturnType<typeof convexTest>, owner: string, name: string, extra: Record<string, unknown> = {}) =>
  t.run((ctx) => ctx.db.insert("items", { owner, category: "PANTS", subcategory: "LONG PANTS", code: "PA-01", name, createdAt: 1, ...extra }))

const tagsOf = (t: ReturnType<typeof convexTest>, id: Awaited<ReturnType<typeof piece>>) =>
  t.run(async (ctx) => (await ctx.db.get(id))?.tags)

test("an answer's tags: only those on the list, as the list spells them, lowercase, three at most", () => {
  expect(resolveStyleTags(["workwear", " Smart Casual ", "Disco", "Workwear", "Vintage", "Retro"])).toEqual([
    "workwear",
    "smart casual",
    "vintage",
  ])
  expect(resolveStyleTags("Workwear")).toEqual([])
  expect(resolveStyleTags([4, null])).toEqual([])
})

describe("tagging a closet's untagged pieces", () => {
  test("all at once, in one question about what's known of each, and saved", async () => {
    const t = await yesToAi(convexTest(schema, modules))
    const carpenter = await piece(t, A, "Khaki Carpenter Pants", { material: "cotton duck canvas", colors: [{ hex: "#d2b48c", name: "TAN" }] })
    const cargos = await piece(t, A, "Grey Nylon Cargos", { silhouette: "baggy" })
    const tagged = await piece(t, A, "Black Slim Trousers", { tags: ["minimalist"] })
    const theirs = await piece(t, B, "Someone Else's Jeans")
    answer = { "1": ["Workwear", "Vintage", "Bogus"], "2": [] }

    expect(await t.action(api.pieceTags.tagPieces, { device: A })).toBe(2)
    expect(prompts).toHaveLength(1)
    expect(prompts[0]).toContain('1. PANTS / LONG PANTS · "Khaki Carpenter Pants" · colours: tan · material: cotton duck canvas')
    expect(prompts[0]).toContain('2. PANTS / LONG PANTS · "Grey Nylon Cargos" · silhouette: baggy')
    expect(prompts[0]).not.toContain("Black Slim Trousers")
    expect(prompts[0]).not.toContain("Someone Else's Jeans")
    expect(await tagsOf(t, carpenter)).toEqual(["workwear", "vintage"])
    // None given: saved as none, so it isn't asked about again.
    expect(await tagsOf(t, cargos)).toEqual([])
    expect(await tagsOf(t, tagged)).toEqual(["minimalist"])
    // Another closet's: untouched (no tags, which comes back as null).
    expect(await tagsOf(t, theirs)).toBeNull()

    // Nothing left to tag: no question, no AI used.
    expect(await t.action(api.pieceTags.tagPieces, { device: A })).toBe(0)
    expect(prompts).toHaveLength(1)
  })

  test("a visitor's device spends one of its day's Claude uses on it", async () => {
    const t = await yesToAi(convexTest(schema, modules))
    const visitor = "V".repeat(25)
    await piece(t, visitor, "Grey Nylon Cargos")
    answer = { "1": ["Utility"] }
    await t.action(api.pieceTags.tagPieces, { device: visitor })
    const used = await t.run((ctx) => ctx.db.query("aiUse").collect())
    expect(used.some((row) => row.owner === visitor && row.kind === "claude" && row.count === 1)).toBe(true)
  })
})

test("analysis asks for a piece's style tags and keeps them", async () => {
  const t = await yesToAi(convexTest(schema, modules))
  const front = await t.run((ctx) => ctx.storage.store(new Blob([new Uint8Array(100).fill(1)], { type: "image/png" })))
  const id = await piece(t, A, "Khaki Carpenter Pants", { frontImageId: front })
  answer = {
    silhouette: "relaxed, straight",
    material: "cotton canvas",
    colors: ["TAN"],
    colorShade: "LIGHT",
    styleTags: ["Workwear", "Not A Style"],
    beltLoops: true,
    description: "Relaxed carpenter pants in a heavy cotton canvas, with a hammer loop.",
    complementaryColors: ["WHITE", "GRAY", "CREAM", "NAVY", "OLIVE"].map((name) => ({ name, tier: "STRONG" })),
  }
  await t.action(api.analyze.analyzeItem, { device: A, id })
  expect(prompts[0]).toContain('"styleTags"')
  // Pants are asked about belt loops too, and the answer kept (never shown).
  expect(prompts[0]).toContain("also say whether the waistband has visible belt loops")
  expect(await t.run(async (ctx) => (await ctx.db.get(id))?.beltLoops)).toBe(true)
  expect(prompts[0]).toContain("Also tag this piece with the styles it belongs to")
  expect(await tagsOf(t, id)).toEqual(["workwear"])
})

test("a fragrance's style tags come from its scent, never its bottle", async () => {
  const t = await yesToAi(convexTest(schema, modules))
  const scented = await piece(t, A, "Cedar Eau de Parfum", {
    category: "ACCESSORIES",
    subcategory: "FRAGRANCES",
    colors: [{ hex: "#000000", name: "BLACK" }],
    whenToApply: { timeOfDay: ["Evening"], season: ["Fall"], temperature: ["Cool"], setting: ["Going Out"], outfit: ["Dark / Edgy", "Streetwear"] },
  })
  const unknown = await piece(t, A, "Unnamed Bottle", {
    category: "ACCESSORIES",
    subcategory: "FRAGRANCES",
    colors: [{ hex: "#ff0000", name: "RED" }],
    description: "A bright citrus scent with a clean musk drydown.",
    fragranceNotes: { top: ["Lemon"], middle: ["Neroli"], base: ["Musk"] },
  })
  answer = { "1": ["Sportswear", "Minimalist"] }
  expect(await t.action(api.pieceTags.tagPieces, { device: A })).toBe(2)
  // The one that says which outfits its scent suits: tagged from that, unasked.
  expect(await tagsOf(t, scented)).toEqual(["grunge", "avant-garde", "streetwear"])
  // The other asked about by its scent alone: its notes, not its bottle's colour.
  expect(prompts).toHaveLength(1)
  expect(prompts[0]).toContain('1. ACCESSORIES / FRAGRANCES · "Unnamed Bottle" · scent notes: lemon, neroli, musk · scent: A bright citrus scent with a clean musk drydown.')
  expect(prompts[0]).not.toContain("colours: red")
  expect(prompts[0]).not.toContain("Cedar Eau de Parfum")
  expect(prompts[0]).toContain("never by its bottle")
  expect(await tagsOf(t, unknown)).toEqual(["sportswear", "minimalist"])
})
