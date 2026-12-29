// @vitest-environment node
// The Add Item form's category check (checkCategory in convex/analyze.ts):
// what AI says the piece in a photo is, from the app's own list. Runs the
// real actions with Claude and the photo download answered by a fake fetch.
import { convexTest } from "convex-test"
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import schema from "../convex/schema"
import { api } from "../convex/_generated/api"
import { yesToAi } from "./yesToAi"

const modules = import.meta.glob("../convex/**/*.*s")

const A = "A".repeat(25)
const PHOTO = new Uint8Array([0xff, 0xd8, 0xff, 1, 2, 3]).buffer

// A valid reading for any piece but a fragrance, for analyzeItem.
const READING = {
  silhouette: "wide, full length",
  toeAndHeelSides: "toe on the right",
  facingDirection: "RIGHT",
  material: "denim",
  colors: ["BLACK"],
  colorShade: "DARK",
  name: "Black Cargo Pants",
  complementaryColors: ["WHITE", "GRAY", "CREAM", "NAVY", "OLIVE"].map((name) => ({ name, tier: "STRONG" })),
}

// Every request to Claude, and the answers to give when asked what a photo
// shows (one per call, the last repeating).
let requests: { prompt: string; mediaType: string; data: string }[] = []
let answers: unknown[] = []

function claudeReply(text: string) {
  return new Response(JSON.stringify({ content: [{ type: "text", text }], stop_reason: "end_turn" }), {
    status: 200,
    headers: { "content-type": "application/json" },
  })
}

async function fakeFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const url = String(input instanceof Request ? input.url : input)
  if (!url.startsWith("https://api.anthropic.com/")) {
    return new Response(new Uint8Array(64).fill(7), { headers: { "content-type": "image/png" } })
  }
  const content = JSON.parse(String(init?.body)).messages[0].content
  const image = content.find((part: { type: string }) => part.type === "image").source
  const prompt: string = content.find((part: { type: string }) => part.type === "text").text
  requests.push({ prompt, mediaType: image.media_type, data: image.data })
  if (prompt.includes("Say which category it goes in")) {
    const answer = answers.length > 1 ? answers.shift() : answers[0]
    return claudeReply(typeof answer === "string" ? answer : JSON.stringify(answer))
  }
  return claudeReply(JSON.stringify(READING))
}

const checks = () => requests.filter((r) => r.prompt.includes("Say which category it goes in"))
const check = (t: ReturnType<typeof convexTest>, contentType = "image/jpeg") =>
  t.action(api.analyze.checkCategory, { device: A, image: PHOTO, contentType })

beforeEach(() => {
  process.env.ANTHROPIC_API_KEY = "test-key"
  requests = []
  answers = []
  vi.stubGlobal("fetch", fakeFetch)
})
afterEach(() => {
  delete process.env.ANTHROPIC_API_KEY
  vi.unstubAllGlobals()
})

describe("checking a photo's category", () => {
  test("reads the type as carefully as the category, hoodie against jacket", async () => {
    const t = await yesToAi(convexTest(schema, modules))
    answers = [{ category: "OUTERWEAR", type: "JACKETS" }]
    expect(await check(t)).toEqual({ category: "OUTERWEAR", subcategory: "JACKETS" })
    const prompt = checks()[0].prompt
    expect(prompt).toContain("HOODIES (hooded sweatshirts in soft sweatshirt fabric")
    expect(prompt).toContain("JACKETS (every other outer layer")
    expect(prompt).toContain("a hood doesn't make a jacket a hoodie")
    expect(prompt).toContain("Use OTHER only when none of the category's types fit")
  })

  test("says which category and type from the app's list", async () => {
    const t = await yesToAi(convexTest(schema, modules))
    answers = [{ category: "PANTS", type: "LONG PANTS" }]
    expect(await check(t)).toEqual({ category: "PANTS", subcategory: "LONG PANTS" })
    // One question, about this photo, listing every category.
    expect(checks()).toHaveLength(1)
    expect(checks()[0].data).toBe(Buffer.from(PHOTO).toString("base64"))
    expect(checks()[0].mediaType).toBe("image/jpeg")
    for (const category of ["SHIRTS, tops:", "PANTS,", "SHOES, footwear:", "OUTERWEAR,", "ACCESSORIES,"]) {
      expect(checks()[0].prompt).toContain(category)
    }
  })

  test("a type from another category counts as no answer, and it asks again", async () => {
    const t = await yesToAi(convexTest(schema, modules))
    answers = [{ category: "SHOES", type: "HOODIES" }, { category: "SHOES", type: "SLIDES" }]
    expect(await check(t)).toEqual({ category: "SHOES", subcategory: "SLIDES" })
    expect(checks()).toHaveLength(2)
    expect(checks()[1].prompt).toContain("IMPORTANT CORRECTION")
  })

  test("two answers off the list mean no suggestion", async () => {
    const t = await yesToAi(convexTest(schema, modules))
    answers = ["not json at all", { category: "SOCKS", type: "ANKLE" }]
    expect(await check(t)).toBeNull()
    expect(checks()).toHaveLength(2)
  })

  test("answers in another case, or in a code fence, still count", async () => {
    const t = await yesToAi(convexTest(schema, modules))
    answers = ['```json\n{"category": "outerwear", "type": " Hoodies "}\n```']
    expect(await check(t)).toEqual({ category: "OUTERWEAR", subcategory: "HOODIES" })
  })

  test("a photo in a type Claude won't take is sent as JPEG", async () => {
    const t = await yesToAi(convexTest(schema, modules))
    answers = [{ category: "PANTS", type: "SHORTS" }]
    await check(t, "image/heic")
    expect(checks()[0].mediaType).toBe("image/jpeg")
  })

  test("without an API key there's no suggestion, and nothing is sent", async () => {
    const t = await yesToAi(convexTest(schema, modules))
    delete process.env.ANTHROPIC_API_KEY
    expect(await check(t)).toBeNull()
    expect(requests).toHaveLength(0)
  })

  test("a call without a proper key is turned away", async () => {
    const t = await yesToAi(convexTest(schema, modules))
    await expect(
      t.action(api.analyze.checkCategory, { device: "nope", image: PHOTO, contentType: "image/jpeg" })
    ).rejects.toThrow("key isn't valid")
    expect(requests).toHaveLength(0)
  })
})

test("analysis reads a piece as the category it was saved under, and never re-files it", async () => {
  const t = await yesToAi(convexTest(schema, modules))
  const front = await t.run((ctx) => ctx.storage.store(new Blob([new Uint8Array(100).fill(1)], { type: "image/png" })))
  // Including a piece marked to sort by the short-lived AUTO form.
  const id = await t.run((ctx) =>
    ctx.db.insert("items", {
      owner: A,
      category: "SHIRTS",
      subcategory: "T-SHIRTS",
      code: "SH-01",
      frontImageId: front,
      createdAt: 1,
      autoSort: "CATEGORY",
    })
  )
  answers = [{ category: "PANTS", type: "LONG PANTS" }]

  await t.action(api.analyze.analyzeItem, { device: A, id })

  expect(checks()).toHaveLength(0)
  expect(requests).toHaveLength(1)
  expect(requests[0].prompt).toContain("(category: SHIRTS)")
  expect(await t.query(api.items.getItem, { device: A, id })).toMatchObject({
    category: "SHIRTS",
    code: "SH-01",
    silhouette: "wide, full length",
  })
})
