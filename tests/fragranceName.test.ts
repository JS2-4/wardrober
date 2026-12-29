// @vitest-environment node
// A fragrance's name (identifyFragrance and analyzeItem in convex/analyze.ts):
// IS THIS ...? in the Add Item form names it from the bottle, and the name
// it's saved under, typed or confirmed, is what its notes and performance are
// looked up for. Claude and the photo download are answered by a fake fetch.
import { convexTest } from "convex-test"
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import schema from "../convex/schema"
import { api } from "../convex/_generated/api"
import { yesToAi } from "./yesToAi"

const modules = import.meta.glob("../convex/**/*.*s")

const A = "A".repeat(25)
const PHOTO = new Uint8Array([0xff, 0xd8, 0xff, 1, 2, 3]).buffer

// A valid fragrance reading, naming the bottle as `id`.
const reading = (id: string | null) => ({
  silhouette: "tall rectangular bottle",
  material: "glass",
  colors: ["BLACK"],
  colorShade: "DARK",
  name: "Black Glass Bottle",
  brandEvidence: "DIOR printed on the front",
  brand: "Dior",
  complementaryColors: ["WHITE", "GRAY", "CREAM", "NAVY", "OLIVE"].map((name) => ({ name, tier: "STRONG" })),
  fragranceIdEvidence: "SAUVAGE ELIXIR printed on the front",
  fragranceId: id,
  notesKnown: true,
  fragranceNotes: { top: ["grapefruit"], middle: ["lavender"], base: ["licorice"] },
  fragranceFamily: "aromatic fougère",
  fragranceCharacter: "A dense, spicy and sweet aromatic that reads dark and mature, with a long ambery drydown.",
  longevity: "10-12 HOURS",
  projection: "STRONG",
  projectionTime: "5-7 HOURS",
  seasonRanking: { Spring: "POSSIBLE", Summer: "NO", Fall: "IDEAL", Winter: "IDEAL" },
  whenToApply: {
    timeOfDay: ["Evening"],
    season: ["Fall", "Winter"],
    temperature: ["Cool"],
    setting: ["Date"],
    outfit: ["Dark / Edgy"],
  },
})

let requests: { prompt: string; webSearch: boolean }[] = []
let bottle: unknown = { evidence: "CREED AVENTUS on the label", fragrance: "Creed Aventus", versions: [], thisVersion: null }
let analysis = reading("Dior Sauvage Elixir")

const reply = (text: string) =>
  new Response(JSON.stringify({ content: [{ type: "text", text }], stop_reason: "end_turn" }), {
    status: 200,
    headers: { "content-type": "application/json" },
  })

async function fakeFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const url = String(input instanceof Request ? input.url : input)
  if (!url.startsWith("https://api.anthropic.com/")) {
    return new Response(new Uint8Array(64).fill(7), { headers: { "content-type": "image/png" } })
  }
  const body = JSON.parse(String(init?.body))
  const prompt: string = body.messages[0].content.find((part: { type: string }) => part.type === "text").text
  requests.push({ prompt, webSearch: Array.isArray(body.tools) })
  if (prompt.startsWith("This photo shows a fragrance bottle")) return reply(JSON.stringify(bottle))
  if (Array.isArray(body.tools)) return reply("Notes: grapefruit; lavender; licorice (Parfumo, 900 votes).")
  return reply(JSON.stringify(analysis))
}

beforeEach(() => {
  process.env.ANTHROPIC_API_KEY = "test-key"
  requests = []
  bottle = { evidence: "CREED AVENTUS on the label", fragrance: "Creed Aventus", versions: [], thisVersion: null }
  analysis = reading("Dior Sauvage Elixir")
  vi.stubGlobal("fetch", fakeFetch)
})
afterEach(() => {
  delete process.env.ANTHROPIC_API_KEY
  vi.unstubAllGlobals()
})

async function fragrance(t: ReturnType<typeof convexTest>, name?: string) {
  const front = await t.run((ctx) => ctx.storage.store(new Blob([new Uint8Array(100).fill(1)], { type: "image/png" })))
  return await t.run((ctx) =>
    ctx.db.insert("items", {
      owner: A,
      category: "ACCESSORIES",
      subcategory: "FRAGRANCES",
      code: "AC-01",
      name,
      frontImageId: front,
      createdAt: 1,
    })
  )
}

describe("IS THIS ...?", () => {
  const identify = (t: ReturnType<typeof convexTest>) =>
    t.action(api.analyze.identifyFragrance, { device: A, image: PHOTO, contentType: "image/jpeg" })

  test("names the fragrance from its bottle: brand and name, with evidence", async () => {
    const t = await yesToAi(convexTest(schema, modules))
    expect(await identify(t)).toEqual({ name: "Creed Aventus", versions: [], likely: null })
    expect(requests[0].prompt).toContain("the brand plus the fragrance's own name")
    expect(requests[0].prompt).toContain("a brand on its own is not enough")
  })

  test("asks for the name the way the community writes it, short", async () => {
    const t = await yesToAi(convexTest(schema, modules))
    await identify(t)
    expect(requests[0].prompt).toContain('"YSL Y EDP", not "Yves Saint Laurent Y Eau de Parfum"')
    expect(requests[0].prompt).toContain('["EDT", "EDP", "Parfum", "Elixir"]')
    const id = await fragrance(t)
    await t.action(api.analyze.analyzeItem, { device: A, id })
    expect(requests.find((r) => r.prompt.startsWith("You are analyzing"))!.prompt).toContain('"YSL Y EDP", not')
  })

  test("lists the versions that share the bottle, as full names, and the one the label shows", async () => {
    const t = await yesToAi(convexTest(schema, modules))
    bottle = { fragrance: "Dior Sauvage", versions: ["Eau de Toilette", "Eau de Parfum", "Parfum", "Elixir", "Elixir"], thisVersion: "Elixir" }
    expect(await identify(t)).toEqual({
      name: "Dior Sauvage",
      versions: ["Dior Sauvage Eau de Toilette", "Dior Sauvage Eau de Parfum", "Dior Sauvage Parfum", "Dior Sauvage Elixir"],
      likely: "Dior Sauvage Elixir",
    })
    expect(requests[0].prompt).toContain("ONLY if you can actually read it on the label")
  })

  test("doesn't pick a version the label doesn't show, or one that isn't listed", async () => {
    const t = await yesToAi(convexTest(schema, modules))
    bottle = { fragrance: "Dior Sauvage", versions: ["Eau de Toilette", "Elixir"], thisVersion: null }
    expect((await identify(t))?.likely).toBeNull()
    bottle = { fragrance: "Dior Sauvage", versions: ["Eau de Toilette", "Elixir"], thisVersion: "Parfum" }
    expect((await identify(t))?.likely).toBeNull()
  })

  test("a fragrance with one version is just named", async () => {
    const t = await yesToAi(convexTest(schema, modules))
    bottle = { fragrance: "Creed Aventus", versions: ["Eau de Parfum"], thisVersion: "Eau de Parfum" }
    expect(await identify(t)).toEqual({ name: "Creed Aventus Eau de Parfum", versions: [], likely: null })
  })

  test("says nothing when the bottle doesn't name one", async () => {
    const t = await yesToAi(convexTest(schema, modules))
    bottle = { evidence: "no readable text", fragrance: null }
    expect(await identify(t)).toBeNull()
    bottle = "not JSON"
    expect(await identify(t)).toBeNull()
  })
})

describe("analyzing a named fragrance", () => {
  test("looks up the name it was saved under, and keeps that name", async () => {
    const t = await yesToAi(convexTest(schema, modules))
    const id = await fragrance(t, "Dior Sauvage")
    await t.action(api.analyze.analyzeItem, { device: A, id })

    const research = requests.find((r) => r.webSearch)!
    expect(research.prompt).toContain('The owner says the fragrance in this photo is "Dior Sauvage"')
    expect(research.prompt).not.toContain("First identify it from the bottle")
    const reading = requests.find((r) => r.prompt.startsWith("You are analyzing"))!
    expect(reading.prompt).toContain('THE OWNER HAS NAMED THIS FRAGRANCE "Dior Sauvage"')
    const item = await t.query(api.items.getItem, { device: A, id })
    expect(item?.name).toBe("Dior Sauvage")
    expect(item?.fragranceNotes).toEqual({ top: ["grapefruit"], middle: ["lavender"], base: ["licorice"] })
  })

  test("one saved without a name is identified from the bottle, and named for the fragrance", async () => {
    const t = await yesToAi(convexTest(schema, modules))
    const id = await fragrance(t)
    await t.action(api.analyze.analyzeItem, { device: A, id })

    expect(requests.find((r) => r.webSearch)!.prompt).toContain("First identify it from the bottle")
    expect(requests.find((r) => r.prompt.startsWith("You are analyzing"))!.prompt).not.toContain("THE OWNER HAS NAMED")
    expect((await t.query(api.items.getItem, { device: A, id }))?.name).toBe("Dior Sauvage Elixir")
  })
})
