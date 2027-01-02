// @vitest-environment node
// Outfits (convex/outfits.ts): saving one from the builder, what it needs,
// what goes where and how the two outerwear layers come back out; rating it
// on save (convex/analyzeOutfit.ts); and its picture, a mannequin wearing it
// (convex/look.ts).
import { readFileSync } from "node:fs"
import { convexTest } from "convex-test"
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import { leftOutText, pieceLabel, readName } from "../convex/analyzeOutfit"
import schema from "../convex/schema"
import { api, internal } from "../convex/_generated/api"
import type { Id } from "../convex/_generated/dataModel"
import { decodePng, encodePng } from "../convex/lookImages"
import { LOOK_SEED } from "../convex/look"
import { CLAUDE_CREDIT_USED } from "../convex/claudeFailure"
import { yesToAi } from "./yesToAi"

const modules = import.meta.glob("../convex/**/*.*s")
type T = ReturnType<typeof convexTest>

const A = "A".repeat(25)
const B = "B".repeat(25)

// Saving an outfit starts its rating and its picture. Fake timers keep both
// waiting until a test runs them (t.finishAllScheduledFunctions).
beforeEach(() => {
  vi.useFakeTimers()
  // Outfit pictures on the model are off for now (convex/outfits.ts
  // modelsOn); these run them as they'd be once they're back.
  process.env.OUTFIT_MODELS = "on"
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  delete process.env.ANTHROPIC_API_KEY
  delete process.env.CLOUDFLARE_ACCOUNT_ID
  delete process.env.CLOUDFLARE_API_TOKEN
  delete process.env.OUTFIT_MODELS
})
const runScheduled = (t: T) => t.finishAllScheduledFunctions(vi.runAllTimers)
// The real one, from before any test has one of its own: an answer that's read
// takes its time, and longer on a busy computer.
const soon = globalThis.setTimeout

const photo = (n: number) => new Blob([new Uint8Array(500).fill(n)], { type: "image/png" })
// Real cut-outs, as a browser's canvas writes them, for the pictures.
const cutoutPhoto = (name: string) => new Blob([readFileSync(`tests/fixtures/${name}.png`)], { type: "image/png" })

async function closet(t: T, device = A, real = false) {
  const add = async (category: string, subcategory: string, code: string, n: number, fixture: string) =>
    t.mutation(api.items.createItem, {
      device,
      category,
      subcategory,
      code,
      frontImageId: await t.run((ctx) => ctx.storage.store(real ? cutoutPhoto(fixture) : photo(n))),
    })
  return {
    shirt: await add("SHIRTS", "LONG SLEEVE", "SH-01", 1, "tee"),
    pants: await add("PANTS", "LONG PANTS", "PA-01", 2, "jeans"),
    shoes: await add("SHOES", "SNEAKERS", "SO-01", 3, "shoes"),
    hoodie: await add("OUTERWEAR", "HOODIES", "OU-01", 4, "tee"),
    jacket: await add("OUTERWEAR", "JACKETS", "OU-02", 5, "tee"),
    hat: await add("ACCESSORIES", "HATS", "AC-01", 6, "hat"),
    chain: await add("ACCESSORIES", "JEWELRY", "AC-02", 7, "chain"),
    bag: await add("ACCESSORIES", "BAGS", "AC-03", 8, "bag"),
  }
}

type Closet = Awaited<ReturnType<typeof closet>>
const basics = (c: Closet) => ({ shirtId: c.shirt, pantsId: c.pants, shoesId: c.shoes })

const fileExists = (t: T, id: Id<"_storage">) => t.run(async (ctx) => (await ctx.db.system.get("_storage", id)) !== null)

describe("saving an outfit", () => {
  test("takes any pieces, without a shirt, pants or footwear too, but not none", async () => {
    const t = await yesToAi(convexTest(schema, modules))
    const c = await closet(t)
    await expect(t.mutation(api.outfits.createOutfit, { device: A, accessoryIds: [] })).rejects.toThrow("Pick a piece first")
    for (const missing of ["shirtId", "pantsId", "shoesId"] as const) {
      const args = { device: A, ...basics(c), accessoryIds: [] as Id<"items">[] }
      delete args[missing]
      const id = await t.mutation(api.outfits.createOutfit, args)
      expect((await t.query(api.outfits.getOutfit, { device: A, id }))?.pieces).toHaveLength(2)
    }
    const layers = await t.mutation(api.outfits.createOutfit, { device: A, hoodieId: c.hoodie, jacketId: c.jacket, accessoryIds: [c.hat] })
    expect((await t.query(api.outfits.getOutfit, { device: A, id: layers }))?.pieces).toHaveLength(3)
    // It's worn like any other.
    await t.mutation(api.wears.logWearOn, { device: A, id: layers, day: "2026-01-02", tzOffset: 0 })
    expect((await t.run((ctx) => ctx.db.get(c.hat)))?.timesWorn).toBe(1)
  })

  test("a rating's told what was left out, so that it isn't held against it", () => {
    const of = (...slots: string[]) => leftOutText(slots.map((slot) => ({ slot })))
    expect(of("SHIRT", "PANTS", "FOOTWEAR", "ACCESSORY")).toBeNull()
    expect(of("SHIRT", "PANTS")).toContain("on purpose without footwear. Judge only the pieces there are")
    expect(of("OUTERWEAR 2", "FOOTWEAR")).toContain("without shirt or pants.")
    expect(of("ACCESSORY")).toContain("without shirt, pants or footwear.")
  })

  test("each piece has to be the kind its place in the outfit takes", async () => {
    const t = await yesToAi(convexTest(schema, modules))
    const c = await closet(t)
    const wrong = [
      { ...basics(c), shirtId: c.pants },
      { ...basics(c), shoesId: c.hat },
      { ...basics(c), hoodieId: c.shirt },
      { ...basics(c), jacketId: c.bag },
    ]
    for (const args of wrong) {
      await expect(t.mutation(api.outfits.createOutfit, { device: A, ...args, accessoryIds: [] })).rejects.toThrow(
        "doesn't go in that part of an outfit"
      )
    }
    await expect(
      t.mutation(api.outfits.createOutfit, { device: A, ...basics(c), accessoryIds: [c.jacket] })
    ).rejects.toThrow("doesn't go in that part of an outfit")
  })

  test("one piece can't be worn twice", async () => {
    const t = await yesToAi(convexTest(schema, modules))
    const c = await closet(t)
    await expect(
      t.mutation(api.outfits.createOutfit, { device: A, ...basics(c), hoodieId: c.jacket, jacketId: c.jacket, accessoryIds: [] })
    ).rejects.toThrow("same piece twice")
    await expect(
      t.mutation(api.outfits.createOutfit, { device: A, ...basics(c), accessoryIds: [c.hat, c.hat] })
    ).rejects.toThrow("same piece twice")
  })

  test("another closet's pieces are turned away", async () => {
    const t = await yesToAi(convexTest(schema, modules))
    const c = await closet(t)
    await expect(
      t.mutation(api.outfits.createOutfit, { device: B, ...basics(c), accessoryIds: [] })
    ).rejects.toThrow("isn't in this closet")
  })

  test("both outerwear layers and the accessories are kept, and listed in order", async () => {
    const t = await yesToAi(convexTest(schema, modules))
    const c = await closet(t)
    const id = await t.mutation(api.outfits.createOutfit, {
      device: A,
      ...basics(c),
      hoodieId: c.hoodie,
      jacketId: c.jacket,
      accessoryIds: [c.hat, c.chain, c.bag],
    })
    const outfit = await t.query(api.outfits.getOutfit, { device: A, id })
    expect(outfit).toMatchObject({ hoodieId: c.hoodie, jacketId: c.jacket })
    expect(outfit?.pieces.map((piece) => [piece.code, piece.slot])).toEqual([
      ["SH-01", "SHIRT"],
      ["PA-01", "PANTS"],
      ["SO-01", "FOOTWEAR"],
      ["OU-01", "OUTERWEAR 1"],
      ["OU-02", "OUTERWEAR 2"],
      ["AC-01", "ACCESSORY"],
      ["AC-02", "ACCESSORY"],
      ["AC-03", "ACCESSORY"],
    ])
    expect(outfit?.pieces.every((piece) => piece.frontImageUrl)).toBe(true)

    const [listed] = await t.query(api.outfits.getAllOutfits, { device: A })
    expect(listed.hoodieImageUrl).toBeTruthy()
    expect(listed.jacketImageUrl).toBeTruthy()
    expect(listed.hoodieImageUrl).not.toBe(listed.jacketImageUrl)
    expect(listed.accessoryImageUrls).toHaveLength(3)
  })

  test("a long sleeve under a T-shirt or button up: both kept, both worn, and AI told which is under", async () => {
    const t = await yesToAi(convexTest(schema, modules))
    const c = await closet(t)
    const tee = await t.mutation(api.items.createItem, {
      device: A, category: "SHIRTS", subcategory: "T-SHIRTS", code: "SH-02", frontImageId: await t.run((ctx) => ctx.storage.store(photo(9))),
    })
    const both = { ...basics(c), shirtId: tee, longSleeveId: c.shirt }
    const id = await t.mutation(api.outfits.createOutfit, { device: A, ...both, accessoryIds: [], wornOn: { day: new Date().toISOString().slice(0, 10), tzOffset: 0 } })
    const pieces = async () => (await t.query(api.outfits.getOutfit, { device: A, id }))!.pieces.map((piece) => [piece.code, piece.slot])
    expect(await pieces()).toEqual([["SH-02", "SHIRT"], ["SH-01", "LONG SLEEVE"], ["PA-01", "PANTS"], ["SO-01", "FOOTWEAR"]])
    for (const shirt of [tee, c.shirt]) expect((await t.run((ctx) => ctx.db.get(shirt)))?.timesWorn).toBe(1)

    const label = (slot: string, slots: string[]) => {
      const all = slots.map((each) => ({ slot: each, category: "SHIRTS", colors: [] }))
      return pieceLabel(all.find((piece) => piece.slot === slot)!, all)
    }
    expect(label("SHIRT", ["SHIRT", "LONG SLEEVE"])).toContain("worn over the long sleeve, the main upper-body garment")
    expect(label("SHIRT", ["SHIRT", "LONG SLEEVE", "OUTERWEAR 2"])).toContain("worn over the long sleeve and under the outerwear")
    expect(label("LONG SLEEVE", ["SHIRT", "LONG SLEEVE"])).toContain("worn under the shirt on purpose")
    expect(label("SHIRT", ["SHIRT"])).toContain("shirt, the main upper-body garment")

    // Not without a shirt over it, not anything but a shirt, and not the same one twice.
    const save = (more: object) => t.mutation(api.outfits.updateOutfit, { device: A, id, ...both, accessoryIds: [], ...more })
    await expect(save({ shirtId: undefined })).rejects.toThrow("Pick a shirt")
    await expect(save({ longSleeveId: c.hoodie })).rejects.toThrow("doesn't go in that part")
    await expect(save({ longSleeveId: tee })).rejects.toThrow("same piece twice")
    // Taken out again, it's as any other outfit is.
    await save({ longSleeveId: undefined })
    expect(await pieces()).toEqual([["SH-02", "SHIRT"], ["PA-01", "PANTS"], ["SO-01", "FOOTWEAR"]])
  })

  test("takes as many accessories as the builder's ACCESSORIES row picks, of every kind", async () => {
    const t = await yesToAi(convexTest(schema, modules))
    const c = await closet(t)
    const more = async (subcategory: string, code: string, n: number) =>
      t.mutation(api.items.createItem, {
        device: A,
        category: "ACCESSORIES",
        subcategory,
        code,
        frontImageId: await t.run((ctx) => ctx.storage.store(photo(n))),
      })
    const ring = await more("JEWELRY", "AC-04", 9)
    const belt = await more("BELTS", "AC-05", 10)
    const shades = await more("SUNGLASSES", "AC-06", 11)
    const scent = await more("FRAGRANCES", "AC-07", 12)
    const id = await t.mutation(api.outfits.createOutfit, {
      device: A,
      ...basics(c),
      accessoryIds: [c.hat, c.chain, ring, c.bag, belt, shades, scent],
    })
    const outfit = await t.query(api.outfits.getOutfit, { device: A, id })
    // The hat first, then the rest in the order they were picked.
    expect(outfit?.pieces.filter((piece) => piece.slot === "ACCESSORY").map((piece) => piece.code)).toEqual([
      "AC-01",
      "AC-02",
      "AC-04",
      "AC-03",
      "AC-05",
      "AC-06",
      "AC-07",
    ])
    expect((await t.query(api.outfits.getAllOutfits, { device: A }))[0].pieceCount).toBe(10)
  })

  test("an outfit from before the second layer still reads the same", async () => {
    const t = await yesToAi(convexTest(schema, modules))
    const c = await closet(t)
    const id = await t.run((ctx) =>
      ctx.db.insert("outfits", { owner: A, ...basics(c), jacketId: c.jacket, accessoryIds: [], createdAt: 1 })
    )
    const outfit = await t.query(api.outfits.getOutfit, { device: A, id })
    expect(outfit?.pieces.map((piece) => piece.slot)).toEqual(["SHIRT", "PANTS", "FOOTWEAR", "OUTERWEAR 2"])
    const [listed] = await t.query(api.outfits.getAllOutfits, { device: A })
    expect(listed.hoodieImageUrl).toBeNull()
    expect(listed.jacketImageUrl).toBeTruthy()
  })
})

describe("rating an outfit", () => {
  // Every request to Claude, and the replies to give, one per request (the
  // last one repeating).
  let requests: { model: string; temperature?: number; texts: string[]; images: number }[] = []
  let replies: unknown[] = []
  // And those for only its name, which goes by itself ahead of the rating.
  // Without an answer to give, it doesn't work out.
  let nameRequests: { max_tokens: number; thinking?: unknown; texts: string[]; images: number }[] = []
  let names: (string | Response)[] = []
  afterEach(() => {
    requests = []
    replies = []
    nameRequests = []
    names = []
  })

  // Weighted 25/20/20/15/10/5/5: (175 + 160 + 140 + 105 + 80 + 35 + 35) / 100
  // = 7.3 overall; COHESION (color, texture) 8, SILHOUETTE (silhouette,
  // footwear) 7, STYLE (aesthetic, balance, finishing) 7.
  const reply = {
    aesthetic: "Layered utility streetwear",
    roles: ["Grey long sleeve: base layer, showing at the neckline and hem"],
    criteria: {
      silhouette: { why: "The cropped hoodie over wide pants gives a clear shape.", score: 7 },
      color: { why: "The greys sit close together, with value doing the work.", score: 8 },
      aesthetic: { why: "It reads as considered streetwear rather than a default.", score: 7 },
      balance: { why: "The jacket leads and the rest supports it quietly.", score: 7 },
      texture: { why: "Fleece against denim gives the neutral palette depth.", score: 8 },
      footwear: { why: "The sneakers hold the wide hem without overpowering it.", score: 7 },
      finishing: { why: "Nothing is missing; accessories would only compete here.", score: 7 },
    },
    notes: {
      cohesion: "The greys sit close together, with texture doing the work.",
      silhouette: "The cropped hoodie over wide pants gives a clear shape.",
      style: "It reads as considered streetwear rather than a default.",
    },
    kind: "streetwear",
    strengths: ["Layering", "Tonal palette"],
    weaknesses: ["Flat colour"],
    suggestions: ["Add one contrasting piece, so the eye has somewhere to land."],
    whenToWear: "Cool weekends.",
    seasons: ["Fall", "winter", "Monsoon"],
    occasions: ["Daily", "School"],
    styles: ["Streetwear"],
    tags: ["streetwear", "Utility", "layered", "Minimalist", "Retro"],
    name: "Layered Grey",
    description: "A relaxed layered look.",
    vibe: "Someone easygoing who still thinks about what they put on.",
    vibes: ["Laid-back", "put-together", "low-key", "laid-back"],
  }

  function answer() {
    process.env.ANTHROPIC_API_KEY = "test-key"
    vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input instanceof Request ? input.url : input)
      if (!url.startsWith("https://api.anthropic.com/")) {
        return new Response(new Uint8Array(16).fill(1), { headers: { "content-type": "image/png" } })
      }
      const body = JSON.parse(String(init?.body))
      const content = body.messages[0].content as { type: string; text?: string }[]
      if (content.at(-1)?.text?.includes("Give it a name")) {
        nameRequests.push({
          max_tokens: body.max_tokens,
          thinking: body.thinking,
          texts: content.filter((part) => part.type === "text").map((part) => part.text!),
          images: content.filter((part) => part.type === "image").length,
        })
        const name = names.shift() ?? new Response("{}", { status: 500 })
        return name instanceof Response ? name : new Response(JSON.stringify({ content: [{ type: "text", text: name }] }))
      }
      requests.push({
        model: body.model,
        temperature: body.temperature,
        texts: content.filter((part) => part.type === "text").map((part) => part.text!),
        images: content.filter((part) => part.type === "image").length,
      })
      const next = replies.length > 1 ? replies.shift() : (replies[0] ?? reply)
      if (next instanceof Response) return next
      return new Response(
        JSON.stringify({ content: [{ type: "text", text: typeof next === "string" ? next : JSON.stringify(next) }] }),
        { headers: { "content-type": "application/json" } }
      )
    })
  }

  // Saved, and so rated, straight away.
  async function layeredOutfit(t: T) {
    const c = await closet(t)
    const id = await t.mutation(api.outfits.createOutfit, {
      device: A,
      ...basics(c),
      hoodieId: c.hoodie,
      jacketId: c.jacket,
      accessoryIds: [],
    })
    await runScheduled(t)
    return id
  }

  test("happens as soon as it's saved, and its page says ANALYZING until it's done", async () => {
    answer()
    const t = await yesToAi(convexTest(schema, modules))
    const c = await closet(t)
    const id = await t.mutation(api.outfits.createOutfit, { device: A, ...basics(c), accessoryIds: [] })
    const saved = await t.query(api.outfits.getOutfit, { device: A, id })
    expect(saved).toMatchObject({ analyzing: true })
    expect(saved?.rating).toBeUndefined()
    expect(requests).toHaveLength(0)

    await runScheduled(t)
    expect(requests).toHaveLength(1)
    const rated = await t.query(api.outfits.getOutfit, { device: A, id })
    expect(rated).toMatchObject({ analyzing: false, rating: 7.3, name: "Layered Grey" })
    expect(rated?.analysisError).toBeUndefined()
  })

  test("the outfits list says it's being named until its analysis names it", async () => {
    answer()
    const t = await yesToAi(convexTest(schema, modules))
    const c = await closet(t)
    await t.mutation(api.outfits.createOutfit, { device: A, ...basics(c), accessoryIds: [] })
    const [saved] = await t.query(api.outfits.getAllOutfits, { device: A })
    expect(saved).toMatchObject({ naming: true })
    expect(saved.name).toBeUndefined()

    await runScheduled(t)
    const [named] = await t.query(api.outfits.getAllOutfits, { device: A })
    expect(named).toMatchObject({ naming: false, name: "Layered Grey" })
  })

  // Its state as its rating's asked for, by when it's been named.
  async function asItsRated(t: T, id: Id<"outfits">) {
    const fetching = globalThis.fetch
    let seen: { page: unknown; card: unknown } | null = null
    vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
      if (String(init?.body ?? "").includes("OUTFIT RATING") && !seen) {
        for (let i = 0; i < 400 && !(await t.query(api.outfits.getOutfit, { device: A, id }))?.namedEarly; i++) await new Promise((next) => soon(next, 1))
        const page = await t.query(api.outfits.getOutfit, { device: A, id })
        seen = { page, card: (await t.query(api.outfits.getAllOutfits, { device: A })).find((one) => one._id === id) }
      }
      return await fetching(input, init)
    })
    await runScheduled(t)
    return seen!
  }

  test("its name's there ahead of the rest, and stays when the rating has another", async () => {
    answer()
    names = ["\u201cSlow Grey Sunday\u201d\n"]
    const t = await yesToAi(convexTest(schema, modules))
    const c = await closet(t)
    const id = await t.mutation(api.outfits.createOutfit, { device: A, ...basics(c), accessoryIds: [] })
    const { page, card } = await asItsRated(t, id)
    expect(page).toMatchObject({ analyzing: true, namedEarly: true, name: "Slow Grey Sunday" })
    expect(card).toMatchObject({ analyzing: true, naming: false, name: "Slow Grey Sunday" })
    const rated = await t.query(api.outfits.getOutfit, { device: A, id })
    expect(rated).toMatchObject({ analyzing: false, rating: 7.3, name: "Slow Grey Sunday", description: "A relaxed layered look." })
    expect(rated?.namedEarly).toBeUndefined()
    expect([requests.length, nameRequests.length]).toEqual([1, 1])
  })

  test("asked for with little to go by: small photos, if any, and no thinking first", async () => {
    answer()
    names = ["Slow Grey Sunday"]
    const t = await yesToAi(convexTest(schema, modules))
    await layeredOutfit(t)
    expect(nameRequests[0]).toMatchObject({ max_tokens: 200, thinking: { type: "between_tools" }, images: 0 })
    expect(nameRequests[0].texts[0]).toBe("One piece is the shirt, the base layer worn under the outerwear: long sleeve.")
  })

  test("a model that won't be told how to think is asked without", async () => {
    answer()
    names = [new Response("{}", { status: 400 }), "Slow Grey Sunday"]
    const t = await yesToAi(convexTest(schema, modules))
    const id = await layeredOutfit(t)
    expect(nameRequests.map(({ thinking }) => thinking)).toEqual([{ type: "between_tools" }, undefined])
    expect((await t.query(api.outfits.getOutfit, { device: A, id }))?.name).toBe("Slow Grey Sunday")
  })

  test("changed pieces are named afresh, and a name that comes to nothing waits for the rating's", async () => {
    answer()
    names = ["Slow Grey Sunday"]
    const t = await yesToAi(convexTest(schema, modules))
    const c = await closet(t)
    const id = await t.mutation(api.outfits.createOutfit, { device: A, ...basics(c), accessoryIds: [] })
    await runScheduled(t)
    names = ["Here are a few ideas for what you could call this outfit:\n1. Slow Sunday"]
    await t.mutation(api.outfits.updateOutfit, { device: A, id, ...basics(c), hoodieId: c.hoodie, accessoryIds: [] })
    const [card] = await t.query(api.outfits.getAllOutfits, { device: A })
    expect(card).toMatchObject({ naming: true })
    await runScheduled(t)
    expect(await t.query(api.outfits.getOutfit, { device: A, id })).toMatchObject({ name: "Layered Grey", analyzing: false })
  })

  test("only a name is taken for one", () => {
    expect(readName("  **Slow Grey Sunday.**\n")).toBe("Slow Grey Sunday")
    expect(readName("Dad's Day Off")).toBe("Dad's Day Off")
    expect(readName("")).toBeNull()
    expect(readName("I can't name this outfit without seeing the pieces")).toBeNull()
  })

  test("one whose analysis couldn't name it isn't still being named", async () => {
    answer()
    replies = [new Response(JSON.stringify({ type: "error", error: { type: "invalid_request_error", message: "Your credit balance is too low." } }), { status: 400 })]
    const t = await yesToAi(convexTest(schema, modules))
    const c = await closet(t)
    await t.mutation(api.outfits.createOutfit, { device: A, ...basics(c), accessoryIds: [] })
    await runScheduled(t)
    const [failed] = await t.query(api.outfits.getAllOutfits, { device: A })
    expect(failed).toMatchObject({ naming: false })
    expect(failed.name).toBeUndefined()
  })

  test("says what layer each piece is: the shirt the base, one outerwear over the other", async () => {
    answer()
    const t = await yesToAi(convexTest(schema, modules))
    await layeredOutfit(t)
    const labels = requests[0].texts.filter((text) => text.startsWith("The image above"))
    expect(labels).toEqual([
      "The image above is the shirt, the base layer worn under the outerwear: long sleeve.",
      "The image above is the pants: long pants.",
      "The image above is the footwear: sneakers.",
      "The image above is the intermediate layer, worn over the shirt and under the outer layer: hoodies.",
      "The image above is the outermost layer: jackets.",
    ])
  })

  test("on seven weighted criteria, with Sonnet, the overall and the three shown worked out from them", async () => {
    answer()
    const t = await yesToAi(convexTest(schema, modules))
    const id = await layeredOutfit(t)
    expect(requests).toHaveLength(1)
    expect(requests[0].model).toBe("claude-sonnet-5-5")
    // No `temperature`: this model refuses it (HTTP 400).
    expect(requests[0].temperature).toBeUndefined()
    const guide = requests[0].texts.at(-1)!
    expect(guide).toContain("Evaluate garments according to what they contribute to the complete styled outfit, not simply what they are as individual pieces.")
    for (const line of [
      "- silhouette: SILHOUETTE AND PROPORTIONS (25% of the overall)",
      "- color: COLOR COORDINATION (20%)",
      "- aesthetic: OVERALL AESTHETIC COHESION (20%)",
      "- balance: VISUAL BALANCE AND HIERARCHY (15%)",
      "- texture: TEXTURE AND MATERIAL COORDINATION (10%)",
      "- footwear: FOOTWEAR INTEGRATION (5%)",
      "- finishing: ACCESSORIES AND FINISHING DETAILS (5%)",
    ]) {
      expect(guide).toContain(line)
    }
    expect(guide).toContain("A simple, familiar, well-executed outfit can score above 9.")
    expect(guide).toContain("An outfit with no accessories is not penalized")
    expect(guide).toContain("deduct far less for a potential problem")
    expect(await t.query(api.outfits.getOutfit, { device: A, id })).toMatchObject({
      name: "Layered Grey",
      kind: "streetwear",
      rating: 7.3,
      scores: { cohesion: 8, silhouette: 7, style: 7 },
      criteria: { silhouette: 7, color: 8, aesthetic: 7, balance: 7, texture: 8, footwear: 7, finishing: 7 },
      scoreNotes: {
        cohesion: "The greys sit close together, with texture doing the work.",
        silhouette: "The cropped hoodie over wide pants gives a clear shape.",
        style: "It reads as considered streetwear rather than a default.",
      },
      suggestions: ["Add one contrasting piece, so the eye has somewhere to land."],
    })
  })

  test("a reply that doesn't check out is asked again, saying what was wrong", async () => {
    answer()
    replies = [
      { ...reply, criteria: { ...reply.criteria, silhouette: { why: "Fine.", score: 11 } }, notes: { ...reply.notes, style: "" }, kind: "cool" },
      "not json at all",
      { ...reply, criteria: { ...reply.criteria, aesthetic: { why: "A clear, deliberate point of view.", score: 9 } } },
    ]
    const t = await yesToAi(convexTest(schema, modules))
    const id = await layeredOutfit(t)
    expect(requests).toHaveLength(3)
    const second = requests[1].texts.at(-1)!
    expect(second).toContain("IMPORTANT CORRECTION")
    expect(second).toContain(`"criteria.silhouette.score" must be a number from 1 to 10`)
    expect(second).toContain(`"criteria.silhouette.why" was missing or too short`)
    expect(second).toContain(`"notes.style" was missing or too short`)
    expect(second).toContain(`"kind" must be exactly one of`)
    expect(requests[2].texts.at(-1)!).toContain("the reply wasn't valid JSON")
    // Aesthetic 9: 7.3 + 0.2 × 2 overall; STYLE (9 × 20 + 7 × 15 + 7 × 5) / 40
    expect(await t.query(api.outfits.getOutfit, { device: A, id })).toMatchObject({ rating: 7.7, scores: { style: 8 } })
  })

  test("scores in tenths, and the three shown to one decimal place", async () => {
    answer()
    replies = [{ ...reply, criteria: { ...reply.criteria, silhouette: { ...reply.criteria.silhouette, score: 8.46 }, footwear: { ...reply.criteria.footwear, score: "9" } } }]
    const t = await yesToAi(convexTest(schema, modules))
    const id = await layeredOutfit(t)
    const outfit = await t.query(api.outfits.getOutfit, { device: A, id })
    // 8.5 and 9: SILHOUETTE (8.5 × 25 + 9 × 5) / 30 = 8.58…
    expect(outfit?.criteria).toMatchObject({ silhouette: 8.5, footwear: 9 })
    expect(outfit?.scores?.silhouette).toBe(8.6)
    // (212.5 + 160 + 140 + 105 + 80 + 45 + 35) / 100 = 7.775
    expect(outfit?.rating).toBe(7.8)
  })

  test("no weaknesses of significance is an answer", async () => {
    answer()
    replies = [{ ...reply, weaknesses: [] }]
    const t = await yesToAi(convexTest(schema, modules))
    const id = await layeredOutfit(t)
    expect(requests).toHaveLength(1)
    expect((await t.query(api.outfits.getOutfit, { device: A, id }))?.weaknesses).toEqual(["No significant weaknesses."])
  })

  test("a fragrance is its scent, in words, not its bottle; and its note never touches the rating", async () => {
    answer()
    const t = await yesToAi(convexTest(schema, modules))
    const c = await closet(t)
    const perfume = await t.mutation(api.items.createItem, {
      device: A,
      category: "ACCESSORIES",
      subcategory: "FRAGRANCES",
      code: "AC-09",
      frontImageId: await t.run((ctx) => ctx.storage.store(new Blob([new Uint8Array(16).fill(9)], { type: "image/png" }))),
    })
    await t.run((ctx) =>
      ctx.db.patch(perfume, {
        name: "Cedar Eau de Parfum",
        description: "A dry, woody scent with a soft smoky edge.",
        fragranceNotes: { top: ["Bergamot"], middle: ["Cedar"], base: ["Vetiver", "Smoke"] },
        whenToApply: { timeOfDay: ["Evening"], season: ["Fall", "Winter"], temperature: ["Cool"], setting: ["Going Out"], outfit: ["Streetwear", "Dark / Edgy"] },
      })
    )
    replies = [{ ...reply, whenToWear: "Cool evenings out, where its dry cedar and smoke suit the dark layers." }]
    const id = await t.mutation(api.outfits.createOutfit, { device: A, ...basics(c), accessoryIds: [perfume] })
    await runScheduled(t)
    // The bottle isn't sent: three photos, for the shirt, pants and shoes.
    expect(requests[0].images).toBe(3)
    const scent = requests[0].texts.find((text) => text.startsWith("The outfit also has a fragrance"))!
    expect(scent).toContain('"Cedar Eau de Parfum"')
    expect(scent).toContain("only its scent matters, never its bottle")
    // Weighed into when to wear it, not given a note of its own.
    expect(scent).toContain('weigh it into "whenToWear"')
    expect(scent).toContain("Its scent: A dry, woody scent with a soft smoky edge.")
    expect(scent).toContain("Notes: top Bergamot; heart Cedar; base Vetiver, Smoke.")
    expect(scent).toContain("Best worn: evening; fall, winter; cool; going out; streetwear, dark / edgy.")
    expect(requests).toHaveLength(1)
    const outfit = await t.query(api.outfits.getOutfit, { device: A, id })
    expect(outfit).toMatchObject({ rating: 7.3, whenToWear: "Cool evenings out, where its dry cedar and smoke suit the dark layers." })
    expect(outfit?.fragranceNote).toBeUndefined()
  })

  test("a fragrance note from an older rating goes when it's rated again", async () => {
    answer()
    const t = await yesToAi(convexTest(schema, modules))
    const id = await layeredOutfit(t)
    await t.run((ctx) => ctx.db.patch(id, { fragranceNote: "Its cedar suits the layers." }))
    await t.mutation(api.outfits.requestAnalysis, { device: A, id })
    await runScheduled(t)
    expect((await t.query(api.outfits.getOutfit, { device: A, id }))?.fragranceNote).toBeUndefined()
  })

  test("says what impression it gives of whoever wears it, in a sentence and a few words", async () => {
    answer()
    const t = await yesToAi(convexTest(schema, modules))
    const id = await layeredOutfit(t)
    const outfit = await t.query(api.outfits.getOutfit, { device: A, id })
    // In lowercase, each once.
    expect(outfit).toMatchObject({
      vibe: "Someone easygoing who still thinks about what they put on.",
      vibes: ["laid-back", "put-together", "low-key"],
    })
  })

  test("a reply without the impression it gives is asked again", async () => {
    answer()
    const { vibe: _vibe, ...noVibe } = reply
    void _vibe
    replies = [noVibe, reply]
    const t = await yesToAi(convexTest(schema, modules))
    await layeredOutfit(t)
    expect(requests).toHaveLength(2)
    expect(requests[1].texts.at(-1)).toContain(`"vibe" was missing`)
  })

  test("gives up after three replies that don't check out, saving nothing but why", async () => {
    answer()
    replies = [{ ...reply, criteria: { ...reply.criteria, color: { why: "Good colours throughout the look.", score: 0 } } }]
    const t = await yesToAi(convexTest(schema, modules))
    const id = await layeredOutfit(t)
    expect(requests).toHaveLength(3)
    const outfit = await t.query(api.outfits.getOutfit, { device: A, id })
    expect(outfit?.rating).toBeUndefined()
    expect(outfit?.analyzedAt).toBeUndefined()
    expect(outfit?.analyzing).toBe(false)
    expect(outfit?.analysisError).toContain("Couldn't rate this outfit after 3 tries")
  })

  test("a rating that couldn't happen says why, and asking again clears it", async () => {
    // No API key yet.
    const t = await yesToAi(convexTest(schema, modules))
    const id = await layeredOutfit(t)
    expect((await t.query(api.outfits.getOutfit, { device: A, id }))?.analysisError).toContain("ANTHROPIC_API_KEY is not set")

    answer()
    await t.mutation(api.outfits.requestAnalysis, { device: A, id })
    const asking = await t.query(api.outfits.getOutfit, { device: A, id })
    expect(asking).toMatchObject({ analyzing: true })
    expect(asking?.analysisError).toBeUndefined()
    await runScheduled(t)
    const outfit = await t.query(api.outfits.getOutfit, { device: A, id })
    expect(outfit).toMatchObject({ analyzing: false, rating: 7.3 })
    expect(outfit?.analysisError).toBeUndefined()
  })

  test("an API error is shown in words, saying what to do", async () => {
    answer()
    replies = [new Response(JSON.stringify({ type: "error", error: { type: "invalid_request_error", message: "Your credit balance is too low." } }), { status: 400 })]
    const t = await yesToAi(convexTest(schema, modules))
    const id = await layeredOutfit(t)
    expect((await t.query(api.outfits.getOutfit, { device: A, id }))?.analysisError).toBe(CLAUDE_CREDIT_USED)
  })

  test("rating an outfit from before the three scores again clears what that left", async () => {
    answer()
    const t = await yesToAi(convexTest(schema, modules))
    const id = await layeredOutfit(t)
    await t.run((ctx) =>
      ctx.db.patch(id, {
        rating: 6,
        scores: undefined,
        ratingBreakdown: { silhouette: 6, color: 6, proportion: 6, cohesion: 6, footwearAccessories: 6 },
        biggestStrength: "Old.",
        biggestWeakness: "Old.",
        highestImpactImprovement: "Old.",
        analyzedAt: 1,
      })
    )
    await t.mutation(api.outfits.requestAnalysis, { device: A, id })
    await runScheduled(t)
    const outfit = await t.query(api.outfits.getOutfit, { device: A, id })
    expect(outfit).toMatchObject({ rating: 7.3, scores: { cohesion: 8, silhouette: 7, style: 7 } })
    expect(outfit?.ratingBreakdown).toBeUndefined()
    expect(outfit?.biggestStrength).toBeUndefined()
    expect(outfit?.highestImpactImprovement).toBeUndefined()
  })

  test("isn't asked for twice at once", async () => {
    answer()
    const t = await yesToAi(convexTest(schema, modules))
    const c = await closet(t)
    const id = await t.mutation(api.outfits.createOutfit, { device: A, ...basics(c), accessoryIds: [] })
    const job = (await t.query(api.outfits.getOutfit, { device: A, id }))?.analysisJob
    await t.mutation(api.outfits.requestAnalysis, { device: A, id })
    expect((await t.query(api.outfits.getOutfit, { device: A, id }))?.analysisJob).toBe(job)
    await runScheduled(t)
    expect(requests).toHaveLength(1)
  })

  test("not someone else's outfit", async () => {
    answer()
    const t = await yesToAi(convexTest(schema, modules))
    const id = await layeredOutfit(t)
    await expect(t.mutation(api.outfits.requestAnalysis, { device: B, id })).rejects.toThrow("Outfit not found")
    await runScheduled(t)
    expect(requests).toHaveLength(1)
  })

  test("an outfit deleted before it's rated is left alone", async () => {
    answer()
    const t = await yesToAi(convexTest(schema, modules))
    const c = await closet(t)
    const id = await t.mutation(api.outfits.createOutfit, { device: A, ...basics(c), accessoryIds: [] })
    await t.mutation(api.outfits.deleteOutfit, { device: A, id })
    await runScheduled(t)
    expect(requests).toHaveLength(0)
    // And if it goes while the rating is under way, the rating has nowhere to land.
    await t.action(internal.analyzeOutfit.analyzeOutfit, { id })
    expect(requests).toHaveLength(0)
    // In RECENTLY DELETED as it was, or gone from there altogether.
    const kept = await t.run((ctx) => ctx.db.get(id))
    expect([kept?.rating, kept?.analysisError]).toEqual([undefined, undefined])
    await t.mutation(api.deleted.empty, { device: A })
    await t.action(internal.analyzeOutfit.analyzeOutfit, { id })
    expect(await t.run((ctx) => ctx.db.get(id))).toBeNull()
  })

  test("gives its season, occasion, style and up to three tags from the app's lists", async () => {
    answer()
    const t = await yesToAi(convexTest(schema, modules))
    const id = await layeredOutfit(t)
    const guide = requests[0].texts.at(-1)!
    expect(guide).toContain('"seasons": ["the seasons it suits best, from: Spring, Summer, Fall, Winter"]')
    expect(guide).toContain('"tags": ["the tags someone would file it under, from: Minimalist, Streetwear, Utility, Techwear,')
    expect(guide).toContain('"tags" has 1-3 from its list')
    // Spelled as in its list ("winter" is Winter), and what isn't on it left
    // out; tags kept lowercase, and no more than three.
    expect(await t.query(api.outfits.getOutfit, { device: A, id })).toMatchObject({
      seasons: ["Fall", "Winter"],
      occasions: ["Daily", "School"],
      styles: ["Streetwear"],
      tags: ["streetwear", "utility", "minimalist"],
    })
  })

  test("asks again without a season, occasion, style or tags", async () => {
    answer()
    replies = [{ ...reply, seasons: ["Monsoon"], tags: [] }, reply]
    const t = await yesToAi(convexTest(schema, modules))
    await layeredOutfit(t)
    expect(requests).toHaveLength(2)
    expect(requests[1].texts.at(-1)).toContain('"seasons" must have at least one of')
    expect(requests[1].texts.at(-1)).toContain('"tags" must have at least one of: Minimalist, Streetwear')
  })

  test("tags changed on its page are kept, through a new rating", async () => {
    answer()
    const t = await yesToAi(convexTest(schema, modules))
    const id = await layeredOutfit(t)
    await t.mutation(api.outfits.setTags, { device: A, id, tags: ["  Date   Night ", "date night", "layered", ""] })
    expect((await t.query(api.outfits.getOutfit, { device: A, id }))?.tags).toEqual(["date night", "layered"])
    replies = [{ ...reply, tags: ["Retro", "Luxury"] }]
    await t.mutation(api.outfits.requestAnalysis, { device: A, id })
    await runScheduled(t)
    expect((await t.query(api.outfits.getOutfit, { device: A, id }))?.tags).toEqual(["date night", "layered"])
    await expect(t.mutation(api.outfits.setTags, { device: B, id, tags: ["mine"] })).rejects.toThrow("Outfit not found")
  })

  test("the pencil changes its pieces: the same outfit, rated and pictured again", async () => {
    answer()
    const t = await yesToAi(convexTest(schema, modules))
    const c = await closet(t)
    const id = await t.mutation(api.outfits.createOutfit, { device: A, ...basics(c), accessoryIds: [] })
    await runScheduled(t)
    await t.mutation(api.outfits.toggleFavorite, { device: A, id })
    await t.mutation(api.outfits.updateOutfit, { device: A, id, ...basics(c), jacketId: c.jacket, accessoryIds: [c.hat] })
    const updated = await t.query(api.outfits.getOutfit, { device: A, id })
    expect(updated?.pieces.map((piece) => piece.code)).toEqual(["SH-01", "PA-01", "SO-01", "OU-02", "AC-01"])
    expect(updated).toMatchObject({ analyzing: true, favorite: true })
    expect(updated?.lookJob).toBeDefined()
    await runScheduled(t)
    expect(requests).toHaveLength(2)
    // The same rules as saving one.
    await expect(t.mutation(api.outfits.updateOutfit, { device: A, id, shirtId: undefined, accessoryIds: [] })).rejects.toThrow("Pick a piece first")
    await expect(t.mutation(api.outfits.updateOutfit, { device: A, id, ...basics(c), accessoryIds: [c.shirt] })).rejects.toThrow("doesn't go in that part")
    await expect(t.mutation(api.outfits.updateOutfit, { device: B, id, ...basics(c), accessoryIds: [] })).rejects.toThrow("Outfit not found")
  })

  // What the outfits page and an outfit's own say of one.
  const shown = async (t: T, id: Id<"outfits">) => {
    const outfit = (await t.query(api.outfits.getOutfit, { device: A, id }))!
    const card = (await t.query(api.outfits.getAllOutfits, { device: A })).find(({ _id }) => _id === id)!
    return { analyzing: outfit.analyzing, due: outfit.due, naming: card.naming }
  }
  const done = { analyzing: false, due: false, naming: false }

  test("changing its pieces rates it again by itself, once, and saving it as it was doesn't", async () => {
    answer()
    const t = await yesToAi(convexTest(schema, modules))
    const c = await closet(t)
    const id = await t.mutation(api.outfits.createOutfit, { device: A, ...basics(c), accessoryIds: [c.hat, c.bag] })
    expect(await shown(t, id)).toEqual({ analyzing: true, due: false, naming: true })
    await runScheduled(t)
    expect(await shown(t, id)).toEqual(done)
    // The same pieces, in another order.
    await t.mutation(api.outfits.updateOutfit, { device: A, id, ...basics(c), accessoryIds: [c.bag, c.hat] })
    expect(await shown(t, id)).toEqual(done)
    // One taken out, one put in, one swapped: named again too, as a new one is.
    for (const pieces of [{ accessoryIds: [c.hat] }, { hoodieId: c.hoodie, accessoryIds: [c.hat] }, { jacketId: c.jacket, accessoryIds: [c.hat] }]) {
      await t.mutation(api.outfits.updateOutfit, { device: A, id, ...basics(c), ...pieces })
      expect(await shown(t, id)).toEqual({ analyzing: true, due: false, naming: true })
      await runScheduled(t)
      expect(await shown(t, id)).toEqual(done)
    }
    expect(requests).toHaveLength(4)
  })

  test("a rating of what it was made of before isn't kept", async () => {
    answer()
    const t = await yesToAi(convexTest(schema, modules))
    const c = await closet(t)
    const id = await t.mutation(api.outfits.createOutfit, { device: A, ...basics(c), accessoryIds: [] })
    await runScheduled(t)
    const { of } = (await t.query(internal.outfits.forAI, { id }))!
    const { rating, name, description, kind, scores, scoreNotes, criteria, criteriaNotes, strengths, weaknesses, suggestions, whenToWear, seasons, occasions, styles, tags, vibe, vibes } =
      (await t.run((ctx) => ctx.db.get(id)))!
    const save = (more: object) =>
      t.mutation(internal.outfits.saveOutfitAnalysis, { id, rating, name, description, kind, scores, scoreNotes, criteria, criteriaNotes, strengths, weaknesses, suggestions, whenToWear, seasons, occasions, styles, tags, vibe, vibes, ...more } as never)
    await t.run((ctx) => ctx.db.patch(id, { hoodieId: c.hoodie }))
    await save({ of, rating: 1 })
    expect((await t.run((ctx) => ctx.db.get(id)))?.rating).toBe(rating)
    await save({ of: (await t.query(internal.outfits.forAI, { id }))!.of, rating: 9 })
    expect((await t.run((ctx) => ctx.db.get(id)))?.rating).toBe(9)
  })

  test("a piece deleted from the closet leaves its outfits to be rated again as they're opened, and no others", async () => {
    answer()
    const t = await yesToAi(convexTest(schema, modules))
    const c = await closet(t)
    const make = (more: object) => t.mutation(api.outfits.createOutfit, { device: A, ...basics(c), accessoryIds: [], ...more })
    const [withHoodie, without] = [await make({ hoodieId: c.hoodie }), await make({})]
    await runScheduled(t)
    expect(requests).toHaveLength(2)
    await t.mutation(api.items.deleteItem, { device: A, id: c.hoodie })
    // Nothing's asked of AI for it till then.
    await runScheduled(t)
    expect(requests).toHaveLength(2)
    expect(await shown(t, withHoodie)).toEqual({ ...done, due: true })
    expect(await shown(t, without)).toEqual(done)
    await t.mutation(api.outfits.requestAnalysis, { device: A, id: withHoodie })
    expect(await shown(t, withHoodie)).toEqual({ analyzing: true, due: false, naming: true })
    await runScheduled(t)
    expect(await shown(t, withHoodie)).toEqual(done)
    expect(requests).toHaveLength(3)
  })

  test("one rated before everything its page shows is due; one that went wrong isn't, nor a demo's", async () => {
    answer()
    const t = await yesToAi(convexTest(schema, modules))
    const id = await layeredOutfit(t)
    const patch = (fields: object) => t.run((ctx) => ctx.db.patch(id, fields))
    await patch({ vibe: undefined })
    expect((await shown(t, id)).due).toBe(true)
    await patch({ analysisError: "Out of AI for today" })
    expect((await shown(t, id)).due).toBe(false)
    await patch({ analysisError: undefined })
    const shirt = (await t.run((ctx) => ctx.db.get(id)))!.shirtId!
    await t.run((ctx) => ctx.db.patch(shirt, { example: true }))
    expect((await shown(t, id)).due).toBe(false)
    // But for a piece taken out of it.
    await patch({ needsAnalysis: true })
    expect((await shown(t, id)).due).toBe(true)
  })
})

describe("an outfit's picture", () => {
  // What was sent to Cloudflare, request by request.
  type Sent = { url: string; fields: Record<string, string>; images: { name: string; width: number; height: number; ink: number }[] }
  let sent: Sent[] = []
  beforeEach(() => {
    // The rating that saving also starts fails without an API key here, and
    // says so; that's for the tests above.
    vi.spyOn(console, "error").mockImplementation(() => {})
  })
  afterEach(() => {
    sent = []
    vi.restoreAllMocks()
  })

  // Reads the multipart body back into fields and pictures.
  function readForm(body: Uint8Array, contentType: string) {
    const boundary = contentType.split("boundary=")[1]
    const text = Buffer.from(body).toString("latin1")
    const fields: Record<string, string> = {}
    const images: Sent["images"] = []
    for (const part of text.split(`--${boundary}`).slice(1, -1)) {
      const at = part.indexOf("\r\n\r\n")
      const head = part.slice(0, at)
      const content = part.slice(at + 4, -2)
      const name = /name="([^"]+)"/.exec(head)![1]
      if (head.includes("filename=")) {
        const picture = decodePng(new Uint8Array(Buffer.from(content, "latin1")))
        let ink = 0
        for (let i = 0; i < picture.data.length; i += 4) ink += picture.data[i]
        images.push({ name, width: picture.width, height: picture.height, ink })
      } else {
        fields[name] = content
      }
    }
    return { fields, images }
  }

  const madePicture = new Uint8Array(encodePng({ width: 3, height: 4, data: new Uint8Array(36).fill(200) }))
  const ok = () => new Response(JSON.stringify({ success: true, result: { image: Buffer.from(madePicture).toString("base64") } }))

  // Cloudflare set up, answering with `replies` in turn (the last repeating).
  function cloudflare(...replies: (() => Response)[]) {
    process.env.CLOUDFLARE_ACCOUNT_ID = "account"
    process.env.CLOUDFLARE_API_TOKEN = "token"
    vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input instanceof Request ? input.url : input)
      if (!url.startsWith("https://api.cloudflare.com/")) throw new Error(`Nothing else should be asked: ${url}`)
      const headers = init?.headers as Record<string, string>
      sent.push({ url, ...readForm(init?.body as Uint8Array, headers["Content-Type"]) })
      expect(headers.Authorization).toBe("Bearer token")
      return (replies.length > 1 ? replies.shift()! : (replies[0] ?? ok))()
    })
  }

  // The picture an outfit has, from storage, as bytes.
  const storedPicture = (t: T, id: Id<"_storage">) =>
    t.run(async (ctx) => Array.from(new Uint8Array(await (await ctx.storage.get(id))!.arrayBuffer())))

  test("is made when the outfit is saved: the drawing, then the pieces in three pictures, each under 512px", async () => {
    cloudflare()
    const t = await yesToAi(convexTest(schema, modules))
    const c = await closet(t, A, true)
    const id = await t.mutation(api.outfits.createOutfit, {
      device: A,
      ...basics(c),
      hoodieId: c.hoodie,
      jacketId: c.jacket,
      accessoryIds: [c.hat, c.chain, c.bag],
    })
    // Being made: the outfits page shows the pieces for now, and says so.
    const [making] = await t.query(api.outfits.getAllOutfits, { device: A })
    expect(making).toMatchObject({ lookMaking: true, lookImageUrl: null })

    await runScheduled(t)
    expect(sent).toHaveLength(1)
    const [request] = sent
    expect(request.url).toBe("https://api.cloudflare.com/client/v4/accounts/account/ai/run/@cf/black-forest-labs/flux-2-klein-9b")
    expect(request.fields).toMatchObject({ width: "704", height: "1408" })
    expect(request.images.map((image) => image.name)).toEqual(["input_image_0", "input_image_1", "input_image_2", "input_image_3"])
    // The builder's drawing, the picture's shape, and no other figure.
    expect(request.images[0]).toMatchObject({ width: 255, height: 510 })
    // Every outfit's from the same seed.
    expect(request.fields.seed).toBe(String(LOOK_SEED))
    for (const image of request.images) {
      expect(image.width).toBeLessThan(512)
      expect(image.height).toBeLessThan(512)
    }

    const prompt = request.fields.prompt
    expect(prompt).toContain(
      "Image 1 is a line drawing of a standing figure: thin, even white lines with a soft glow, on black, with nothing filled in. Image 2 shows the long-sleeve top"
    )
    expect(prompt).toMatch(/Image 2 shows the long-sleeve top \([a-z ]+\), the hoodie \([a-z ]+\) and the jacket \([a-z ]+\)\./)
    expect(prompt).toMatch(/Image 3 shows the trousers \([a-z ]+\) and the sneakers \([a-z ]+\)\./)
    expect(prompt).toMatch(/Image 4 shows the hat \([a-z ]+\), the jewellery \([a-z ]+\) and the bag \([a-z ]+\)\./)
    // A line drawing like the builder's own, not a shaded illustration.
    expect(prompt).toContain(
      "Redraw image 1 as the same line drawing, in exactly the same style: clean outlines only, in thin, even, softly glowing white lines as fine as image 1's, on a pure black background."
    )
    expect(prompt).toContain("No shading, no fills, no grey tones, no hatching and no texture: inside the lines everything stays black, as in image 1.")
    expect(prompt).toContain("at the same size and in the same place in the picture.")
    // Its arms counted, and its head as the drawing has it.
    expect(prompt).toContain(
      "It has two arms and two legs, no more: the hand on the left of the picture is raised to the chest, and the other is in the trouser pocket on the right of the picture."
    )
    expect(prompt).toContain("Its head stays exactly as image 1 draws it: an empty outline, black inside, with no face, ears or hair.")
    expect(prompt).toContain(
      "Dress it in the long-sleeve top from image 2, as the inner layer; the hoodie from image 2, over the long-sleeve top and under the jacket; the jacket from image 2, as the outer layer, over everything else; the trousers from image 3; the sneakers from image 3, on its feet; the hat from image 4, on its head; the jewellery from image 4, around its neck; the bag from image 4, over its shoulder."
    )
    expect(prompt).toContain(
      "Draw every piece as outlines in the same white lines, with the shape, cut, fit, length, seams, pockets, folds, stripes, graphics and logos it has in its photo, the way image 1 draws its clothes."
    )
    expect(prompt).toContain("Nothing else in the picture: no colour, no captions, labels or watermarks.")
    // No second figure to take anything from, and nothing to shade with.
    for (const word of ["example", "style of", "illustration", "shaded", "charcoal", "lighter greys", "rim light", "realistic", "dim light"]) {
      expect(prompt).not.toContain(word)
    }
    expect(prompt).toContain("Replace the clothes drawn in image 1: the figure wears the pieces listed and nothing else.")

    // Done: the outfits page shows it, and the outfit's page too.
    const [listed] = await t.query(api.outfits.getAllOutfits, { device: A })
    expect(listed).toMatchObject({ lookMaking: false, lookVersion: 12, lookOutdated: false })
    expect(listed.lookImageUrl).toBeTruthy()
    const outfit = await t.query(api.outfits.getOutfit, { device: A, id })
    expect(outfit?.lookImageUrl).toBe(listed.lookImageUrl)
    expect(outfit?.lookError).toBeUndefined()
    expect(await storedPicture(t, outfit!.lookImageId!)).toEqual(Array.from(madePicture))
  })

  test("a basic outfit: its clothes in one picture, its footwear in another, bare-headed and with no bag", async () => {
    cloudflare()
    const t = await yesToAi(convexTest(schema, modules))
    const c = await closet(t, A, true)
    await t.mutation(api.outfits.createOutfit, { device: A, ...basics(c), accessoryIds: [] })
    await runScheduled(t)
    const { fields, images } = sent[0]
    expect(images).toHaveLength(3)
    expect(fields.prompt).toMatch(/Image 2 shows the long-sleeve top\. Image 3 shows the trousers \([a-z ]+\) and the sneakers \([a-z ]+\)\./)
    expect(fields.prompt).toContain("Dress it in the long-sleeve top from image 2; the trousers from image 3; the sneakers from image 3, on its feet.")
    expect(fields.prompt).toContain(
      "the figure wears the pieces listed and nothing else, with no hoodie or jacket over the long-sleeve top, its head is bare, and it carries no bag, its raised hand holding nothing."
    )
  })

  test("names each piece's fabric and cut (not its colours: it's a line drawing), and rules out the drawing's layers the outfit hasn't got", async () => {
    cloudflare()
    const t = await yesToAi(convexTest(schema, modules))
    const c = await closet(t, A, true)
    const vest = await t.mutation(api.items.createItem, {
      device: A,
      category: "OUTERWEAR",
      subcategory: "VESTS",
      code: "OU-03",
      frontImageId: await t.run((ctx) => ctx.storage.store(cutoutPhoto("tee"))),
    })
    // What analysis found, as it saves it; the trousers from before there
    // were several colours.
    await t.run(async (ctx) => {
      await ctx.db.patch(vest, { colors: [{ hex: "#111111", name: "Black" }], material: "Nylon", silhouette: "Boxy, cropped" })
      await ctx.db.patch(c.shirt, {
        colors: [
          { hex: "#ffffff", name: "White" },
          { hex: "#111111", name: "Black" },
          { hex: "#ff0000", name: "Red" },
        ],
        material: "Cotton jersey",
      })
      await ctx.db.patch(c.pants, { primaryColor: { hex: "#556b2f", name: "Olive" }, silhouette: "Wide-leg, mid-rise" })
    })
    const promptFor = async (layers: { hoodieId?: Id<"items">; jacketId?: Id<"items"> }) => {
      sent.length = 0
      await t.mutation(api.outfits.createOutfit, { device: A, ...basics(c), ...layers, accessoryIds: [] })
      await runScheduled(t)
      expect(sent).toHaveLength(1)
      return sent[0].fields.prompt
    }

    // A vest over the shirt: no hoodie under it, though the drawing has one.
    const vestOnly = await promptFor({ jacketId: vest })
    expect(vestOnly).toContain(
      "Dress it in the long-sleeve top (cotton jersey) from image 2, as the inner layer; the vest (sleeveless, nylon, boxy, cropped) from image 2, as the outer layer, over everything else; the trousers (wide-leg, mid-rise) from image 3; the sneakers from image 3, on its feet."
    )
    expect(vestOnly).toContain("the figure wears the pieces listed and nothing else, with no hoodie under the vest, its head is bare,")
    // Just a hoodie: no jacket over it.
    expect(await promptFor({ hoodieId: c.hoodie })).toContain("nothing else, with no jacket over the hoodie, its head is bare,")
    // A hoodie and a vest: both the drawing's layers, so nothing to rule out.
    expect(await promptFor({ hoodieId: c.hoodie, jacketId: vest })).toContain("nothing else, its head is bare,")
    // Two layers and neither a hoodie: the drawing's hood goes.
    expect(await promptFor({ hoodieId: c.jacket, jacketId: vest })).toContain("nothing else, with no hood, its head is bare,")
  })

  test("what couldn't be made says why, and an older picture stays", async () => {
    cloudflare(() => new Response(JSON.stringify({ success: false, errors: [{ message: "Daily neuron allocation exceeded" }] }), { status: 429 }))
    const t = await yesToAi(convexTest(schema, modules))
    const c = await closet(t, A, true)
    const id = await t.mutation(api.outfits.createOutfit, { device: A, ...basics(c), accessoryIds: [] })
    const older = await t.run((ctx) => ctx.storage.store(new Blob([madePicture], { type: "image/png" })))
    await t.run((ctx) => ctx.db.patch(id, { lookImageId: older }))
    await runScheduled(t)
    // Not tried again: it's a wait, not a fault.
    expect(sent).toHaveLength(1)
    const outfit = await t.query(api.outfits.getOutfit, { device: A, id })
    expect(outfit).toMatchObject({ lookMaking: false, lookImageId: older })
    expect(outfit?.lookError).toBe("Today's free Cloudflare allowance is used up — it resets at midnight UTC.")
  })

  test("one turned away for the day's allowance is asked for again after midnight UTC, and not before", async () => {
    const usedUp = () =>
      new Response(JSON.stringify({ success: false, errors: [{ message: "Daily neuron allocation exceeded" }] }), { status: 429 })
    // Turned away, then made, then a REGENERATE turned away.
    cloudflare(usedUp, ok, usedUp)
    vi.setSystemTime(new Date("2026-12-09T15:00:00Z"))
    const t = await yesToAi(convexTest(schema, modules))
    const c = await closet(t, A, true)
    const id = await t.mutation(api.outfits.createOutfit, { device: A, ...basics(c), accessoryIds: [] })
    await runScheduled(t)
    const failed = await t.query(api.outfits.getOutfit, { device: A, id })
    expect(failed).toMatchObject({ lookError: "Today's free Cloudflare allowance is used up — it resets at midnight UTC.", lookImageUrl: null })
    // When it was turned away (the fake clock moves on a little as the job runs).
    expect(failed?.lookFailedAt).toBeGreaterThanOrEqual(Date.parse("2026-12-09T15:00:00Z"))
    expect(failed?.lookFailedAt).toBeLessThan(Date.parse("2026-12-09T15:01:00Z"))

    // Still the same day in UTC: it would only be turned away again.
    vi.setSystemTime(new Date("2026-12-09T23:59:00Z"))
    expect(await t.mutation(api.outfits.makeMissingLooks, { device: A })).toBe(0)
    // A new day, a new allowance: asked for again, and made.
    vi.setSystemTime(new Date("2026-12-10T00:01:00Z"))
    expect(await t.mutation(api.outfits.makeMissingLooks, { device: A })).toBe(1)
    await runScheduled(t)
    const made = await t.query(api.outfits.getOutfit, { device: A, id })
    expect(made?.lookImageUrl).toBeTruthy()
    expect(made?.lookError).toBeUndefined()
    expect(made?.lookFailedAt).toBeUndefined()
    expect(sent).toHaveLength(2)

    // A different picture asked for and turned away: the one it has is the
    // latest kind, so nothing's asked for by itself the next day.
    await t.mutation(api.outfits.requestLook, { device: A, id })
    await runScheduled(t)
    expect((await t.query(api.outfits.getOutfit, { device: A, id }))?.lookError).toContain("allowance is used up")
    vi.setSystemTime(new Date("2026-12-11T09:00:00Z"))
    expect(await t.mutation(api.outfits.makeMissingLooks, { device: A })).toBe(0)
    expect(sent).toHaveLength(3)
  })

  test("trouble on Cloudflare's side is tried once more", async () => {
    cloudflare(() => new Response("upstream timeout", { status: 502 }), ok)
    const t = await yesToAi(convexTest(schema, modules))
    const c = await closet(t, A, true)
    const id = await t.mutation(api.outfits.createOutfit, { device: A, ...basics(c), accessoryIds: [] })
    await runScheduled(t)
    expect(sent).toHaveLength(2)
    expect((await t.query(api.outfits.getOutfit, { device: A, id }))?.lookImageUrl).toBeTruthy()
  })

  test("not set up says what to run", async () => {
    const t = await yesToAi(convexTest(schema, modules))
    const c = await closet(t, A, true)
    const id = await t.mutation(api.outfits.createOutfit, { device: A, ...basics(c), accessoryIds: [] })
    await runScheduled(t)
    expect((await t.query(api.outfits.getOutfit, { device: A, id }))?.lookError).toContain("npx convex env set CLOUDFLARE_API_TOKEN")
  })

  test("what failed only because Cloudflare wasn't set up is made once it is", async () => {
    const t = await yesToAi(convexTest(schema, modules))
    const c = await closet(t, A, true)
    const id = await t.mutation(api.outfits.createOutfit, { device: A, ...basics(c), accessoryIds: [] })
    const older = await t.run((ctx) => ctx.db.insert("outfits", { owner: A, ...basics(c), accessoryIds: [], createdAt: 1 }))
    await runScheduled(t)
    expect((await t.query(api.outfits.getOutfit, { device: A, id }))?.lookError).toContain("aren't set up yet")
    // Still not set up: nothing's asked, not even for the older outfit.
    expect(await t.mutation(api.outfits.makeMissingLooks, { device: A })).toBe(0)
    expect((await t.query(api.outfits.getOutfit, { device: A, id: older }))?.lookJob).toBeUndefined()

    // Set up: both are made, the next time the outfits page opens...
    cloudflare()
    expect(await t.mutation(api.outfits.makeMissingLooks, { device: A })).toBe(2)
    expect((await t.query(api.outfits.getOutfit, { device: A, id }))?.lookError).toBeUndefined()
    await runScheduled(t)
    expect(sent).toHaveLength(2)
    for (const outfit of [id, older]) {
      expect((await t.query(api.outfits.getOutfit, { device: A, id: outfit }))?.lookImageUrl).toBeTruthy()
    }
    // ...and only then.
    expect(await t.mutation(api.outfits.makeMissingLooks, { device: A })).toBe(0)
  })

  test("pieces without a photo that can be read are left out; with none at all, it says so", async () => {
    cloudflare()
    const t = await yesToAi(convexTest(schema, modules))
    // Not PNGs, so nothing to show.
    const c = await closet(t, A, false)
    const id = await t.mutation(api.outfits.createOutfit, { device: A, ...basics(c), accessoryIds: [] })
    await runScheduled(t)
    expect(sent).toHaveLength(0)
    expect((await t.query(api.outfits.getOutfit, { device: A, id }))?.lookError).toBe(
      "None of this outfit's pieces has a photo to make its picture from"
    )
  })

  test("making it again keeps the old one up until the new one's made, then deletes it", async () => {
    cloudflare()
    const t = await yesToAi(convexTest(schema, modules))
    const c = await closet(t, A, true)
    const id = await t.mutation(api.outfits.createOutfit, { device: A, ...basics(c), accessoryIds: [] })
    await runScheduled(t)
    const first = (await t.query(api.outfits.getOutfit, { device: A, id }))!.lookImageId!

    await t.mutation(api.outfits.requestLook, { device: A, id })
    expect(await t.query(api.outfits.getOutfit, { device: A, id })).toMatchObject({ lookMaking: true, lookImageId: first })
    // Asking again while it's being made doesn't ask twice.
    await t.mutation(api.outfits.requestLook, { device: A, id })
    await runScheduled(t)
    expect(sent).toHaveLength(2)
    const second = (await t.query(api.outfits.getOutfit, { device: A, id }))!.lookImageId!
    expect(second).not.toBe(first)
    expect(await fileExists(t, first)).toBe(false)
    expect(await fileExists(t, second)).toBe(true)
  })

  test("made from the same seed every time, but asked again for a picture that's the latest kind, from another", async () => {
    cloudflare()
    const t = await yesToAi(convexTest(schema, modules))
    const c = await closet(t, A, true)
    const id = await t.mutation(api.outfits.createOutfit, { device: A, ...basics(c), accessoryIds: [] })
    await runScheduled(t)
    // An outdated one, made again by the outfits page, and by hand.
    const older = await t.run(async (ctx) => {
      const picture = await ctx.storage.store(new Blob([madePicture], { type: "image/png" }))
      return await ctx.db.insert("outfits", { owner: A, ...basics(c), accessoryIds: [], createdAt: 1, lookImageId: picture, lookVersion: 8 })
    })
    expect(await t.mutation(api.outfits.makeMissingLooks, { device: A })).toBe(1)
    await runScheduled(t)
    const outdated = await t.run(async (ctx) => {
      const picture = await ctx.storage.store(new Blob([madePicture], { type: "image/png" }))
      return await ctx.db.insert("outfits", { owner: A, ...basics(c), accessoryIds: [], createdAt: 2, lookImageId: picture, lookVersion: 8 })
    })
    await t.mutation(api.outfits.requestLook, { device: A, id: outdated })
    await runScheduled(t)
    expect(sent.map((request) => request.fields.seed)).toEqual([String(LOOK_SEED), String(LOOK_SEED), String(LOOK_SEED)])
    // REGENERATE on pictures that are the latest kind: a different one each time.
    await t.mutation(api.outfits.requestLook, { device: A, id })
    await runScheduled(t)
    await t.mutation(api.outfits.requestLook, { device: A, id: older })
    await runScheduled(t)
    const rerolls = sent.slice(3).map((request) => request.fields.seed)
    expect(rerolls).toHaveLength(2)
    for (const seed of rerolls) {
      expect(seed).toMatch(/^\d+$/)
      expect(seed).not.toBe(String(LOOK_SEED))
    }
    expect(rerolls[0]).not.toBe(rerolls[1])
  })

  test("the drawing it's posed on has a hat, bag or chain only when the outfit does", async () => {
    cloudflare()
    const t = await yesToAi(convexTest(schema, modules))
    const c = await closet(t, A, true)
    await t.mutation(api.outfits.createOutfit, { device: A, ...basics(c), accessoryIds: [] })
    await t.mutation(api.outfits.createOutfit, { device: A, ...basics(c), accessoryIds: [c.hat, c.chain, c.bag] })
    await t.mutation(api.outfits.createOutfit, { device: A, ...basics(c), accessoryIds: [c.hat] })
    await runScheduled(t)
    const [bare, all, hatOnly] = sent.map((request) => request.images[0].ink)
    expect(new Set([bare, all, hatOnly]).size).toBe(3)
    // More drawn, more white: the bare drawing has least, the full one most.
    expect(bare).toBeLessThan(hatOnly)
    expect(hatOnly).toBeLessThan(all)
  })

  test("pictures of every kind since the mannequin are made again too, a free day's worth a visit", async () => {
    cloudflare()
    const t = await yesToAi(convexTest(schema, modules))
    const c = await closet(t, A, true)
    await t.run(async (ctx) => {
      for (const lookVersion of [2, 3, 4, 5, 6, 7, 8, 9, 10, 11]) {
        const picture = await ctx.storage.store(new Blob([madePicture], { type: "image/png" }))
        await ctx.db.insert("outfits", { owner: A, ...basics(c), accessoryIds: [], createdAt: lookVersion, lookImageId: picture, lookVersion })
      }
    })
    expect((await t.query(api.outfits.getAllOutfits, { device: A })).map((outfit) => outfit.lookOutdated)).toEqual(Array(10).fill(true))
    // About six pictures is the day's free allowance on the 9B.
    expect(await t.mutation(api.outfits.makeMissingLooks, { device: A })).toBe(6)
    await runScheduled(t)
    expect(await t.mutation(api.outfits.makeMissingLooks, { device: A })).toBe(4)
    await runScheduled(t)
    expect(sent).toHaveLength(10)
    expect((await t.query(api.outfits.getAllOutfits, { device: A })).every((outfit) => !outfit.lookOutdated)).toBe(true)
  })

  test("a picture of an older kind is made again, once, and stays up until then", async () => {
    cloudflare()
    const t = await yesToAi(convexTest(schema, modules))
    const c = await closet(t, A, true)
    const old = await t.run(async (ctx) => {
      const picture = await ctx.storage.store(new Blob([madePicture], { type: "image/png" }))
      return await ctx.db.insert("outfits", { owner: A, ...basics(c), accessoryIds: [], createdAt: 1, lookImageId: picture })
    })
    const before = await t.query(api.outfits.getOutfit, { device: A, id: old })
    expect(before).toMatchObject({ lookOutdated: true, lookMaking: false })
    expect(await t.mutation(api.outfits.makeMissingLooks, { device: A })).toBe(1)
    // Being made: the old one's still up, and nothing's asked again.
    expect(await t.query(api.outfits.getOutfit, { device: A, id: old })).toMatchObject({ lookImageId: before!.lookImageId, lookMaking: true })
    expect(await t.mutation(api.outfits.makeMissingLooks, { device: A })).toBe(0)
    await runScheduled(t)
    const after = await t.query(api.outfits.getOutfit, { device: A, id: old })
    expect(after).toMatchObject({ lookOutdated: false, lookVersion: 12, lookMaking: false })
    expect(after?.lookImageId).not.toBe(before!.lookImageId)
    expect(await fileExists(t, before!.lookImageId!)).toBe(false)
    expect(await t.mutation(api.outfits.makeMissingLooks, { device: A })).toBe(0)
    expect(sent).toHaveLength(1)
  })

  test("only for its own device", async () => {
    cloudflare()
    const t = await yesToAi(convexTest(schema, modules))
    const c = await closet(t, A, true)
    const id = await t.mutation(api.outfits.createOutfit, { device: A, ...basics(c), accessoryIds: [] })
    await runScheduled(t)
    await expect(t.mutation(api.outfits.requestLook, { device: B, id })).rejects.toThrow("Outfit not found")
    expect(await t.mutation(api.outfits.makeMissingLooks, { device: B })).toBe(0)
    await runScheduled(t)
    expect(sent).toHaveLength(1)
  })

  test("outfits from before there were pictures each get one, once", async () => {
    cloudflare()
    const t = await yesToAi(convexTest(schema, modules))
    const c = await closet(t, A, true)
    // Two older outfits, and one that already has its picture.
    const [older, oldest, pictured] = await t.run(async (ctx) => {
      const picture = await ctx.storage.store(new Blob([madePicture], { type: "image/png" }))
      return [
        await ctx.db.insert("outfits", { owner: A, ...basics(c), accessoryIds: [], createdAt: 2 }),
        await ctx.db.insert("outfits", { owner: A, ...basics(c), jacketId: c.jacket, accessoryIds: [c.hat], createdAt: 1 }),
        await ctx.db.insert("outfits", { owner: A, ...basics(c), accessoryIds: [], createdAt: 3, lookImageId: picture, lookVersion: 12 }),
      ]
    })
    expect(await t.mutation(api.outfits.makeMissingLooks, { device: A })).toBe(2)
    // Asked for already, so not again.
    expect(await t.mutation(api.outfits.makeMissingLooks, { device: A })).toBe(0)
    // A few seconds apart, rather than all at once.
    const times = await t.run(async (ctx) =>
      (await ctx.db.system.query("_scheduled_functions").collect()).map((job) => job.scheduledTime).sort()
    )
    expect(times[1] - times[0]).toBe(6000)

    await runScheduled(t)
    expect(sent).toHaveLength(2)
    for (const id of [older, oldest, pictured]) {
      expect((await t.query(api.outfits.getOutfit, { device: A, id }))?.lookImageUrl).toBeTruthy()
    }
    // One that failed isn't tried again by itself.
    await t.run((ctx) => ctx.db.patch(older, { lookImageId: undefined, lookError: "No." }))
    expect(await t.mutation(api.outfits.makeMissingLooks, { device: A })).toBe(0)
  })

  test("deleting an outfit deletes its picture and calls off what's still to come", async () => {
    cloudflare()
    const t = await yesToAi(convexTest(schema, modules))
    const c = await closet(t, A, true)
    const id = await t.mutation(api.outfits.createOutfit, { device: A, ...basics(c), accessoryIds: [] })
    await runScheduled(t)
    const picture = (await t.query(api.outfits.getOutfit, { device: A, id }))!.lookImageId!

    await t.mutation(api.outfits.requestLook, { device: A, id })
    await t.mutation(api.outfits.deleteOutfit, { device: A, id })
    // Once it's gone from RECENTLY DELETED (tests/deleted.test.ts).
    expect(await fileExists(t, picture)).toBe(true)
    await t.mutation(api.deleted.empty, { device: A })
    expect(await fileExists(t, picture)).toBe(false)
    const states = await t.run(async (ctx) =>
      (await ctx.db.system.query("_scheduled_functions").collect()).map((job) => job.state.kind)
    )
    expect(states).toContain("canceled")
    await runScheduled(t)
    expect(sent).toHaveLength(1)
    // The pieces stay.
    expect(await t.query(api.items.getItem, { device: A, id: c.shirt })).not.toBeNull()
  })

  test("a picture finished after its outfit was deleted is thrown away", async () => {
    const t = await yesToAi(convexTest(schema, modules))
    const c = await closet(t, A, true)
    const id = await t.mutation(api.outfits.createOutfit, { device: A, ...basics(c), accessoryIds: [] })
    await t.mutation(api.outfits.deleteOutfit, { device: A, id })
    await t.mutation(api.deleted.empty, { device: A })
    const late = await t.run((ctx) => ctx.storage.store(new Blob([madePicture], { type: "image/png" })))
    await t.mutation(internal.outfits.saveLook, { id, storageId: late })
    expect(await fileExists(t, late)).toBe(false)
  })

  test("a fragrance in an outfit isn't drawn", async () => {
    cloudflare()
    const t = await yesToAi(convexTest(schema, modules))
    const c = await closet(t, A, true)
    const perfume = await t.mutation(api.items.createItem, {
      device: A,
      category: "ACCESSORIES",
      subcategory: "FRAGRANCES",
      code: "AC-09",
      frontImageId: await t.run((ctx) => ctx.storage.store(cutoutPhoto("chain"))),
    })
    await t.run((ctx) => ctx.db.insert("outfits", { owner: A, ...basics(c), accessoryIds: [perfume], createdAt: 1 }))
    await t.mutation(api.outfits.makeMissingLooks, { device: A })
    await runScheduled(t)
    expect(sent[0].fields.prompt).not.toContain("fragrance")
    // The drawing, the top half, and the pants and footwear: no picture of accessories for it.
    expect(sent[0].images).toHaveLength(3)
  })
})

describe("favourites and wear", () => {
  const DAY = 24 * 60 * 60 * 1000

  test("the bookmark puts an outfit in FAVORITES, and takes it out again", async () => {
    const t = await yesToAi(convexTest(schema, modules))
    const c = await closet(t)
    const id = await t.mutation(api.outfits.createOutfit, { device: A, ...basics(c), accessoryIds: [c.hat] })
    const listed = async () => (await t.query(api.outfits.getAllOutfits, { device: A }))[0]
    expect((await listed()).favorite).toBeUndefined()
    await t.mutation(api.outfits.toggleFavorite, { device: A, id })
    expect((await listed()).favorite).toBe(true)
    await t.mutation(api.outfits.toggleFavorite, { device: A, id })
    expect((await listed()).favorite).toBe(false)
    await expect(t.mutation(api.outfits.toggleFavorite, { device: B, id })).rejects.toThrow("Outfit not found")
  })

  test("the outfits page counts each outfit's pieces still in the closet", async () => {
    const t = await yesToAi(convexTest(schema, modules))
    const c = await closet(t)
    await t.mutation(api.outfits.createOutfit, { device: A, ...basics(c), hoodieId: c.hoodie, accessoryIds: [c.hat, c.bag] })
    expect((await t.query(api.outfits.getAllOutfits, { device: A }))[0].pieceCount).toBe(6)
    await t.mutation(api.items.deleteItem, { device: A, id: c.hat })
    expect((await t.query(api.outfits.getAllOutfits, { device: A }))[0].pieceCount).toBe(5)
  })

  test("WORE IT TODAY counts once a day, for the outfit and each of its pieces, and can be taken back", async () => {
    const t = await yesToAi(convexTest(schema, modules))
    const c = await closet(t)
    const id = await t.mutation(api.outfits.createOutfit, { device: A, ...basics(c), accessoryIds: [c.hat] })
    const today = Date.now() - 3 * 60 * 60 * 1000
    const worn = async () => {
      const outfit = (await t.query(api.outfits.getOutfit, { device: A, id }))!
      const pieces = await Promise.all([c.shirt, c.hat, c.hoodie].map(async (item) => (await t.query(api.items.getItem, { device: A, id: item }))?.timesWorn))
      return { times: outfit.timesWorn ?? 0, last: outfit.lastWornAt, pieces }
    }

    await t.mutation(api.outfits.setWornToday, { device: A, id, today, worn: true })
    const first = await worn()
    expect(first.times).toBe(1)
    expect(first.last).toBeGreaterThanOrEqual(today)
    // Its pieces each count a wear; a piece not in it doesn't.
    expect(first.pieces).toEqual([1, 1, 0])
    // Pressed again the same day: still once.
    await t.mutation(api.outfits.setWornToday, { device: A, id, today, worn: true })
    expect(await worn()).toEqual(first)

    // Taken back: as it was.
    await t.mutation(api.outfits.setWornToday, { device: A, id, today, worn: false })
    expect(await worn()).toEqual({ times: 0, last: undefined, pieces: [0, 0, 0] })

    // Worn yesterday and today: twice, last today.
    await t.run((ctx) => ctx.db.patch(id, { lastWornAt: today - DAY, timesWorn: 1 }))
    await t.mutation(api.outfits.setWornToday, { device: A, id, today, worn: true })
    const twice = await worn()
    expect(twice.times).toBe(2)
    expect(twice.last).toBeGreaterThanOrEqual(today)
    // Taking today back leaves yesterday's.
    await t.mutation(api.outfits.setWornToday, { device: A, id, today, worn: false })
    expect(await worn()).toMatchObject({ times: 1, last: today - DAY })
  })

  test("WORE IT TODAY needs today, and only for its own device", async () => {
    const t = await yesToAi(convexTest(schema, modules))
    const c = await closet(t)
    const id = await t.mutation(api.outfits.createOutfit, { device: A, ...basics(c), accessoryIds: [] })
    await expect(t.mutation(api.outfits.setWornToday, { device: A, id, today: Date.now() - 3 * DAY, worn: true })).rejects.toThrow("That isn't today")
    await expect(t.mutation(api.outfits.setWornToday, { device: A, id, today: Date.now() + DAY, worn: true })).rejects.toThrow("That isn't today")
    await expect(t.mutation(api.outfits.setWornToday, { device: B, id, today: Date.now(), worn: true })).rejects.toThrow("Outfit not found")
  })
})

// For now an outfit is shown as its pieces laid out flat (components/FlatLay.tsx),
// not on the model: nothing's asked of Cloudflare until OUTFIT_MODELS is on.
describe("while pictures on the model are off", () => {
  test("saving, asking again and opening the outfits page make none, and its pieces come with it to lay out", async () => {
    delete process.env.OUTFIT_MODELS
    process.env.CLOUDFLARE_ACCOUNT_ID = "account"
    process.env.CLOUDFLARE_API_TOKEN = "token"
    const t = await yesToAi(convexTest(schema, modules))
    const c = await closet(t)
    const id = await t.mutation(api.outfits.createOutfit, {
      device: A,
      ...basics(c),
      hoodieId: c.hoodie,
      jacketId: c.jacket,
      accessoryIds: [c.hat, c.bag],
    })
    await t.mutation(api.outfits.requestLook, { device: A, id })
    expect(await t.mutation(api.outfits.makeMissingLooks, { device: A })).toBe(0)

    // Only its rating was asked for.
    const jobs = await t.run(async (ctx) => (await ctx.db.system.query("_scheduled_functions").collect()).map((job) => job.name))
    expect(jobs.some((name) => name.includes("look"))).toBe(false)
    expect(jobs.some((name) => name.includes("analyzeOutfit"))).toBe(true)
    const outfit = await t.run((ctx) => ctx.db.get(id))
    expect(outfit?.lookJob).toBeUndefined()

    const [listed] = await t.query(api.outfits.getAllOutfits, { device: A })
    expect(listed.lookMaking).toBe(false)
    expect(listed.pieces.map((piece) => [piece.slot, piece.subcategory])).toEqual([
      ["SHIRT", "LONG SLEEVE"],
      ["PANTS", "LONG PANTS"],
      ["FOOTWEAR", "SNEAKERS"],
      ["OUTERWEAR 1", "HOODIES"],
      ["OUTERWEAR 2", "JACKETS"],
      ["ACCESSORY", "HATS"],
      ["ACCESSORY", "BAGS"],
    ])
    expect(listed.pieces.every((piece) => piece.frontImageUrl)).toBe(true)
    expect(listed.pieceCount).toBe(7)
    expect(listed.accessoryImageUrls).toHaveLength(2)
  })
})
