// @vitest-environment node
// What the piece page's PIECE DETAILS view shows beyond the rest of the
// analysis: ABOUT (a description analysis writes), and BRAND and SIZE typed
// into the edit menu. Claude and the photo download are answered by a fake
// fetch, as in categoryCheck.test.ts.
import { convexTest } from "convex-test"
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import schema from "../convex/schema"
import { api } from "../convex/_generated/api"
import { yesToAi } from "./yesToAi"

const modules = import.meta.glob("../convex/**/*.*s")

const A = "A".repeat(25)

const READING = {
  silhouette: "oversized, cropped",
  material: "cotton fleece",
  colors: ["BLACK"],
  colorShade: "DARK",
  description: "  Heavyweight cotton fleece with an embroidered dove graphic.\n Boxy, oversized fit with a cropped length. ",
  complementaryColors: ["WHITE", "GRAY", "CREAM", "NAVY", "OLIVE"].map((name) => ({ name, tier: "STRONG" })),
}

let reading: Record<string, unknown> = READING
let prompts: string[] = []

async function fakeFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const url = String(input instanceof Request ? input.url : input)
  if (!url.startsWith("https://api.anthropic.com/")) {
    return new Response(new Uint8Array(64).fill(7), { headers: { "content-type": "image/png" } })
  }
  const content = JSON.parse(String(init?.body)).messages[0].content
  prompts.push(content.find((part: { type: string }) => part.type === "text").text)
  return new Response(
    JSON.stringify({ content: [{ type: "text", text: JSON.stringify(reading) }], stop_reason: "end_turn" }),
    { status: 200, headers: { "content-type": "application/json" } }
  )
}

beforeEach(() => {
  process.env.ANTHROPIC_API_KEY = "test-key"
  reading = READING
  prompts = []
  vi.stubGlobal("fetch", fakeFetch)
})
afterEach(() => {
  delete process.env.ANTHROPIC_API_KEY
  vi.unstubAllGlobals()
})

async function hoodie(t: ReturnType<typeof convexTest>, extra: Record<string, unknown> = {}) {
  const front = await t.run((ctx) => ctx.storage.store(new Blob([new Uint8Array(100).fill(1)], { type: "image/png" })))
  return await t.run((ctx) =>
    ctx.db.insert("items", {
      owner: A,
      category: "OUTERWEAR",
      subcategory: "HOODIES",
      code: "OU-01",
      name: "Black Dove Hoodie",
      frontImageId: front,
      createdAt: 1,
      ...extra,
    })
  )
}

const get = (t: ReturnType<typeof convexTest>, id: Awaited<ReturnType<typeof hoodie>>) =>
  t.query(api.items.getItem, { device: A, id })

describe("ABOUT", () => {
  test("analysis asks for a description and keeps it, tidied", async () => {
    const t = await yesToAi(convexTest(schema, modules))
    const id = await hoodie(t)
    await t.action(api.analyze.analyzeItem, { device: A, id })
    expect(prompts).toHaveLength(1)
    expect(prompts[0]).toContain('"description"')
    expect(prompts[0]).toContain("short DESCRIPTION of this specific piece")
    expect((await get(t, id))?.description).toBe(
      "Heavyweight cotton fleece with an embroidered dove graphic. Boxy, oversized fit with a cropped length."
    )
  })

  test("a reading without one clears an old description", async () => {
    const t = await yesToAi(convexTest(schema, modules))
    const id = await hoodie(t, { description: "A description of the photo before this one." })
    reading = { ...READING, description: undefined }
    await t.action(api.analyze.analyzeItem, { device: A, id })
    const item = await get(t, id)
    expect(item?.description).toBeUndefined()
    // and the rest of the reading still went in
    expect(item?.silhouette).toBe("oversized, cropped")
  })

  test("one too short to say anything isn't kept, and a long one keeps whole sentences", async () => {
    const t = await yesToAi(convexTest(schema, modules))
    const id = await hoodie(t)
    reading = { ...READING, description: "Hoodie." }
    await t.action(api.analyze.analyzeItem, { device: A, id })
    expect((await get(t, id))?.description).toBeUndefined()

    const sentence = "Heavyweight cotton fleece with an embroidered dove graphic across the back. "
    reading = { ...READING, description: sentence.repeat(12) }
    await t.action(api.analyze.analyzeItem, { device: A, id })
    const kept = (await get(t, id))?.description ?? ""
    expect(kept.length).toBeLessThanOrEqual(600)
    expect(kept.endsWith("back.")).toBe(true)
  })

  test("a brand typed on a hoodie survives analysis, which doesn't look for one there", async () => {
    const t = await yesToAi(convexTest(schema, modules))
    const id = await hoodie(t, { brand: "Yeezy Gap" })
    await t.action(api.analyze.analyzeItem, { device: A, id })
    expect((await get(t, id))?.brand).toBe("Yeezy Gap")
  })
})

describe("BRAND and SIZE from the edit menu", () => {
  const edit = (t: ReturnType<typeof convexTest>, id: Awaited<ReturnType<typeof hoodie>>, extra: Record<string, unknown>) =>
    t.mutation(api.items.updateItem, { device: A, id, category: "OUTERWEAR", subcategory: "HOODIES", name: "Black Dove Hoodie", ...extra })

  test("are kept, trimmed", async () => {
    const t = await yesToAi(convexTest(schema, modules))
    const id = await hoodie(t)
    await edit(t, id, { brand: "  Yeezy Gap Engineered by Balenciaga ", size: " S " })
    expect(await get(t, id)).toMatchObject({ brand: "Yeezy Gap Engineered by Balenciaga", size: "S" })
  })

  test("an empty one clears it", async () => {
    const t = await yesToAi(convexTest(schema, modules))
    const id = await hoodie(t, { brand: "Nike", size: "M" })
    await edit(t, id, { brand: "", size: "  " })
    const item = await get(t, id)
    expect(item?.brand).toBeUndefined()
    expect(item?.size).toBeUndefined()
  })

  test("an edit that leaves them out (an older page) doesn't touch them", async () => {
    const t = await yesToAi(convexTest(schema, modules))
    const id = await hoodie(t, { brand: "Nike", size: "M" })
    await edit(t, id, { name: "Renamed" })
    expect(await get(t, id)).toMatchObject({ brand: "Nike", size: "M", name: "Renamed" })
  })

  test("not on someone else's piece", async () => {
    const t = await yesToAi(convexTest(schema, modules))
    const id = await hoodie(t)
    await t.mutation(api.items.updateItem, { device: "B".repeat(25), id, category: "OUTERWEAR", brand: "Stolen", size: "XL" })
    const item = await get(t, id)
    expect(item?.brand).toBeUndefined()
    expect(item?.size).toBeUndefined()
  })
})

describe("FIRST PHOTO from the edit menu", () => {
  const edit = (t: ReturnType<typeof convexTest>, id: Awaited<ReturnType<typeof hoodie>>, extra: Record<string, unknown>) =>
    t.mutation(api.items.updateItem, { device: A, id, category: "OUTERWEAR", subcategory: "HOODIES", name: "Black Dove Hoodie", ...extra })
  const withBack = async (t: ReturnType<typeof convexTest>, extra: Record<string, unknown> = {}) => {
    const back = await t.run((ctx) => ctx.storage.store(new Blob([new Uint8Array(100).fill(2)], { type: "image/png" })))
    return await hoodie(t, { backImageId: back, ...extra })
  }

  test("puts the back first, and the front back again", async () => {
    const t = await yesToAi(convexTest(schema, modules))
    const id = await withBack(t)
    await edit(t, id, { backFirst: true })
    expect((await get(t, id))?.backFirst).toBe(true)
    // The closet has the back photo to show on the tile.
    const [listed] = await t.query(api.items.getAllItems, { device: A })
    expect(listed).toMatchObject({ backFirst: true, backImageUrl: expect.any(String), frontImageUrl: expect.any(String) })
    expect(listed.backImageUrl).not.toBe(listed.frontImageUrl)

    await edit(t, id, { backFirst: false })
    expect((await get(t, id))?.backFirst).toBeUndefined()
  })

  test("an edit that leaves it out (an older page) doesn't touch it", async () => {
    const t = await yesToAi(convexTest(schema, modules))
    const id = await withBack(t, { backFirst: true })
    await edit(t, id, { name: "Renamed" })
    expect(await get(t, id)).toMatchObject({ backFirst: true, name: "Renamed" })
  })

  test("a piece with no back photo lists none", async () => {
    const t = await yesToAi(convexTest(schema, modules))
    await hoodie(t)
    const [listed] = await t.query(api.items.getAllItems, { device: A })
    expect(listed.backImageUrl).toBeNull()
    expect(listed.backFirst).toBeUndefined()
  })
})
