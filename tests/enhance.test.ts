// @vitest-environment node
// ENHANCE PHOTOS' AI step (convex/enhance.ts): what the model is told to make
// of a photo — the product photo a store would show of that side of the
// piece — and what's sent to Google's Nano Banana 3 for it.
import { convexTest } from "convex-test"
import type { FunctionArgs } from "convex/server"
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import schema from "../convex/schema"
import { api } from "../convex/_generated/api"
import { aspectFor, buildPrompt, CREDIT_USED } from "../convex/enhance"
import { encodePng } from "../convex/lookImages"

const modules = import.meta.glob("../convex/**/*.*s")
const A = "A".repeat(25)

describe("the prompt", () => {
  test("lays a top out flat, front side up, as the store's product photo of the same piece", () => {
    const prompt = buildPrompt("SHIRTS", "T-SHIRTS", "WHITE")
    expect(prompt).toContain("product photo an online store would show of the same t-shirt")
    expect(prompt).toContain("Lay it out flat, seen from straight above, front side up:")
    expect(prompt).toContain("the short sleeves laid flat and straight out")
    expect(prompt).toContain("Keep the plain pure white background exactly as it is.")
    expect(prompt).not.toMatch(/\bback\b/)
    // Unsaid, the photo is of the front.
    expect(buildPrompt("SHIRTS", "T-SHIRTS", "WHITE", "FRONT")).toBe(prompt)
  })

  test("shows the back of a piece, back side up, from a photo of its back", () => {
    const prompt = buildPrompt("OUTERWEAR", "HOODIES", "GREY", "BACK")
    expect(prompt).toContain("Lay it out flat, seen from straight above, back side up, showing the back of the hoodie:")
    expect(prompt).toContain("the sleeves laid flat and straight down its sides, the hood laid flat over the top of the back")
    expect(prompt).toContain("Keep the plain flat mid-grey background exactly as it is.")
    expect(prompt).not.toContain("front side up")
    // The front of one puts its hood above the shoulders.
    expect(buildPrompt("OUTERWEAR", "HOODIES", "GREY")).toContain("the hood laid flat above the shoulders")
  })

  test("lays trousers out with both legs straight, and calls a pair 'them'", () => {
    const prompt = buildPrompt("PANTS", "LONG PANTS", "WHITE")
    expect(prompt).toContain("Lay them out flat, seen from straight above, front side up: both legs straight and side by side")
    expect(prompt).toContain("the waistband level at the top")
  })

  test("shows shoes side on the way they were photographed, and never adds the other shoe", () => {
    const front = buildPrompt("SHOES", "SNEAKERS", "WHITE")
    expect(front).toContain("a clean side view of the outer side, the toe pointing the same way as in the photo")
    expect(front).toContain("Show exactly as many shoes as the photo does.")
    // Not laid flat: shoes stand on their soles.
    expect(front).not.toContain("Lay")
    const back = buildPrompt("SHOES", "BOOTS", "WHITE", "BACK")
    expect(back).toContain("seen from straight behind, the heel towards the camera")
    expect(back).toContain("Show exactly as many shoes as the photo does.")
  })

  test("stands bags, hats and bottles up, as a shop would", () => {
    expect(buildPrompt("ACCESSORIES", "BAGS", "WHITE")).toContain("standing upright, seen straight from the front, its strap or handles arranged neatly")
    expect(buildPrompt("ACCESSORIES", "HATS", "WHITE", "BACK")).toContain("upright, seen straight from the back")
    expect(buildPrompt("ACCESSORIES", "FRAGRANCES", "WHITE")).toContain("the label facing the camera")
    expect(buildPrompt("ACCESSORIES", "FRAGRANCES", "WHITE", "BACK")).not.toContain("label facing")
    expect(buildPrompt("ACCESSORIES", "SCARVES", "WHITE")).toContain("folded once across its middle and smoothed out, both ends side by side at the bottom")
    expect(buildPrompt("ACCESSORIES", "SUNGLASSES", "WHITE")).toContain("Show them upright, seen straight from the front, with the arms open")
    // Something the closet has no wording for still gets a plain product shot.
    expect(buildPrompt("ACCESSORIES", undefined, "WHITE")).toContain("Show it seen straight from the front, arranged neatly, centred.")
  })

  test("stands a belt up as a shop does, and as its silhouette is: wound round twice, on its edge", () => {
    const prompt = buildPrompt("ACCESSORIES", "BELTS", "WHITE")
    expect(prompt).toContain("fastened, wound round exactly twice, and standing up on its edge")
    expect(prompt).toContain("a wide, low oval, about twice as wide as it's tall")
    expect(prompt).toContain("The buckle is at the front, just left of the middle, upright and facing the camera, in full view.")
    expect(prompt).toContain("its tip points right and sticks out a little past the right side of the oval")
    expect(prompt).toContain("two bands across the front, one above the other")
    expect(prompt).toContain("no flat spiral, no swirl, no snail-shell roll, no single hoop")
    expect(prompt).not.toContain("neatly coiled")
    expect(buildPrompt("ACCESSORIES", "BELTS", "WHITE", "BACK")).toContain("facing the camera from behind, in full view")
    // Wider, as shoes' are; the rest are square.
    expect([aspectFor("ACCESSORIES", "BELTS"), aspectFor("SHOES", "BOOTS"), aspectFor("ACCESSORIES", "BAGS")]).toEqual(["4:3", "4:3", "1:1"])
  })

  test("from a photo as it was taken, picks the piece out of the room, all of it, and gives it a backdrop", () => {
    const prompt = buildPrompt("OUTERWEAR", "HOODIES", null)
    expect(prompt).toContain("The hoodie is the main thing in it: show only that, and nothing of what's around it, behind it or worn with it.")
    expect(prompt).toContain("small, thin and pale parts, such as drawstrings, cords, straps")
    expect(prompt).toContain("Take out any tint the room's light gave it")
    expect(prompt).toContain("pure white (#FFFFFF), unless the hoodie is itself mostly white, cream or very pale, and then mid-grey (#8C8C8C)")
    expect(prompt).not.toContain("background exactly as it is")
    expect(prompt).toContain("Lay it out flat, seen from straight above, front side up:")
    expect(buildPrompt("PANTS", "SHORTS", null)).toContain("The shorts are the main thing in it")
    // A cut-out, already on a backdrop, is told none of it.
    expect(buildPrompt("OUTERWEAR", "HOODIES", "WHITE")).not.toMatch(/at home|tint|#FFFFFF/)
  })

  test("a back with its front is told which picture is which, and what to take from each", () => {
    const prompt = buildPrompt("OUTERWEAR", "HOODIES", null, "BACK", true)
    expect(prompt).toContain("The first is the photo of the back of the hoodie, and is the one to turn into the product photo.")
    expect(prompt).toContain("The second is the finished product photo of the front of the very same hoodie.")
    expect(prompt).toContain("Take from the second picture its exact colours and shades, the material and its texture")
    expect(prompt).toContain("Wherever the two pictures disagree about any of these, go by the second.")
    expect(prompt).toContain("never show the front")
    expect(prompt).toContain("The first is a photo someone took at home")
    expect(prompt).toContain("back side up, showing the back of the hoodie")
    // Its colours aren't said to be the photo's as well.
    expect(prompt).not.toMatch(/the same colours, fabric|tint the room/)
    expect(buildPrompt("PANTS", "SHORTS", "WHITE", "BACK", true)).toContain("their exact colours and shades, the material and their texture")
    // By itself, it's told of one picture.
    expect(buildPrompt("OUTERWEAR", "HOODIES", null, "BACK")).not.toMatch(/two pictures|second/)
  })

  test("asks for every detail of the piece as it is, and nothing else in frame", () => {
    for (const [category, subcategory] of [
      ["SHIRTS", "BUTTON UP"],
      ["OUTERWEAR", "JACKETS"],
      ["PANTS", "SHORTS"],
      ["SHOES", "SANDALS"],
      ["ACCESSORIES", "BELTS"],
    ] as const) {
      for (const side of ["FRONT", "BACK"] as const) {
        const prompt = buildPrompt(category, subcategory, "WHITE", side)
        expect(prompt).toContain("exactly as in the photo, only arranged differently: the same colours, fabric and texture,")
        expect(prompt).toContain("prints, graphics, logos, text, labels, stitching, buttons, zips, pockets and proportions. Add nothing it doesn't have.")
        expect(prompt).toContain("Nothing else in frame: no shadow, no hanger, no mannequin, no person, no hands, no props, no text.")
      }
    }
  })
})

describe("the request", () => {
  type Body = {
    contents: { role: string; parts: { text?: string; inline_data?: { mime_type: string; data: string } }[] }[]
    generationConfig: { responseModalities: string[]; imageConfig?: { aspectRatio: string; imageSize: string } }
  }
  type Sent = { url: string; key: string; body: Body }
  let sent: Sent[] = []

  beforeEach(() => {
    vi.useFakeTimers()
  })
  afterEach(() => {
    sent = []
    vi.useRealTimers()
    vi.unstubAllGlobals()
    delete process.env.GEMINI_API_KEY
  })

  const made = encodePng({ width: 4, height: 4, data: new Uint8Array(48).fill(250) })
  const picture = { inlineData: { mimeType: "image/png", data: Buffer.from(made).toString("base64") } }
  const ok = () => new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: "Here it is." }, picture] }, finishReason: "STOP" }] }))

  function gemini(...replies: (() => Response)[]) {
    process.env.GEMINI_API_KEY = "key"
    vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input instanceof Request ? input.url : input)
      if (!url.startsWith("https://generativelanguage.googleapis.com/")) throw new Error(`Nothing else should be asked: ${url}`)
      const headers = init?.headers as Record<string, string>
      sent.push({ url, key: headers["x-goog-api-key"], body: JSON.parse(String(init?.body)) })
      return (replies[sent.length - 1] ?? replies.at(-1) ?? ok)()
    })
  }

  // The cut-out on its backdrop, as the browser sends it.
  const photo = (width = 300, height = 400) => {
    const png = encodePng({ width, height, data: new Uint8Array(width * height * 3).fill(255) })
    return png.buffer.slice(png.byteOffset, png.byteOffset + png.byteLength) as ArrayBuffer
  }
  type Args = FunctionArgs<typeof api.enhance.enhancePhoto>
  const enhance = (t: ReturnType<typeof convexTest>, args: Partial<Args> = {}) =>
    t.action(api.enhance.enhancePhoto, {
      device: A,
      image: photo(),
      backdrop: "WHITE",
      category: "SHIRTS",
      subcategory: "T-SHIRTS",
      side: "FRONT",
      ...args,
    })

  test("asks Nano Banana 3 for a square 1K product photo of a top, and keeps what it makes for ten minutes", async () => {
    gemini()
    const t = convexTest(schema, modules)
    const { url } = await enhance(t)
    expect(sent).toHaveLength(1)
    expect(sent[0].url).toBe("https://generativelanguage.googleapis.com/v1beta/models/gemini-nano-banana-3:generateContent")
    expect(sent[0].key).toBe("key")
    expect(sent[0].body).toEqual({
      contents: [
        {
          role: "user",
          parts: [
            { text: buildPrompt("SHIRTS", "T-SHIRTS", "WHITE", "FRONT") },
            { inline_data: { mime_type: "image/png", data: Buffer.from(photo()).toString("base64") } },
          ],
        },
      ],
      generationConfig: { responseModalities: ["TEXT", "IMAGE"], imageConfig: { aspectRatio: "1:1", imageSize: "1K" } },
    })

    // What came back is in storage, for the browser to fetch and finish…
    expect(url).toMatch(/^https?:\/\//)
    const stored = await t.run(async (ctx) => (await ctx.db.system.query("_storage").collect()).length)
    expect(stored).toBe(1)
    // …and gone once it's had the time to.
    await t.finishAllScheduledFunctions(vi.runAllTimers)
    expect(await t.run(async (ctx) => (await ctx.db.system.query("_storage").collect()).length)).toBe(0)
  })

  test("asks for the back when the photo is of the back, and a wider picture for shoes", async () => {
    gemini()
    const t = convexTest(schema, modules)
    await enhance(t, { backdrop: "GREY", category: "OUTERWEAR", subcategory: "HOODIES", side: "BACK" })
    await enhance(t, { image: photo(400, 300), category: "SHOES", subcategory: "SNEAKERS" })
    expect(sent[0].body.contents[0].parts[0].text).toBe(buildPrompt("OUTERWEAR", "HOODIES", "GREY", "BACK"))
    expect(sent[0].body.generationConfig.imageConfig).toEqual({ aspectRatio: "1:1", imageSize: "1K" })
    expect(sent[1].body.contents[0].parts[0].text).toBe(buildPrompt("SHOES", "SNEAKERS", "WHITE", "FRONT"))
    expect(sent[1].body.generationConfig.imageConfig).toEqual({ aspectRatio: "4:3", imageSize: "1K" })
  })

  test("still takes a page open from before: the old size is ignored, and the photo is the front", async () => {
    gemini()
    const t = convexTest(schema, modules)
    await t.action(api.enhance.enhancePhoto, { device: A, image: photo(), width: 640, height: 880, backdrop: "WHITE", category: "PANTS", subcategory: "LONG PANTS" })
    expect(sent[0].body.contents[0].parts[0].text).toBe(buildPrompt("PANTS", "LONG PANTS", "WHITE", "FRONT"))
  })

  test("takes a photo up to 1536px, and turns away a bigger one without asking", async () => {
    gemini()
    const t = convexTest(schema, modules)
    await enhance(t, { image: photo(1536, 960) })
    expect(sent).toHaveLength(1)
    await expect(enhance(t, { image: photo(1537, 300) })).rejects.toThrow("it should be at most 1536px on each side")
    expect(sent).toHaveLength(1)
  })

  test("without a key, says how to set one, and asks nothing", async () => {
    vi.stubGlobal("fetch", async () => {
      throw new Error("Nothing should be asked")
    })
    const t = convexTest(schema, modules)
    await expect(enhance(t)).rejects.toThrow("npx convex env set GEMINI_API_KEY <key>")
  })

  test("asks again without the picture's size and shape if Google doesn't know those fields", async () => {
    gemini(
      () => new Response(JSON.stringify({ error: { code: 400, status: "INVALID_ARGUMENT", message: 'Invalid JSON payload received. Unknown name "imageConfig" at \'generation_config\': Cannot find field.' } }), { status: 400 }),
      ok
    )
    const t = convexTest(schema, modules)
    await enhance(t)
    expect(sent).toHaveLength(2)
    expect(sent[1].body.generationConfig).toEqual({ responseModalities: ["TEXT", "IMAGE"] })
  })

  test("skips the model's thinking for the picture itself", async () => {
    const draft = { thought: true, inlineData: { mimeType: "image/png", data: Buffer.from("not this").toString("base64") } }
    gemini(() => new Response(JSON.stringify({ candidates: [{ content: { parts: [draft, picture] } }] })))
    const t = convexTest(schema, modules)
    const { url } = await enhance(t)
    const blob = await (await t.run(async (ctx) => {
      const [file] = await ctx.db.system.query("_storage").collect()
      return (await ctx.storage.get(file._id))!.arrayBuffer()
    }))
    expect(new Uint8Array(blob)).toEqual(made)
    expect(url).toBeTruthy()
  })

  test("says plainly what went wrong: a bad key, no billing, credit used up, too fast, or a photo it won't edit", async () => {
    const cases: [() => Response, string][] = [
      [() => new Response(JSON.stringify({ error: { code: 400, message: "API key not valid. Please pass a valid API key.", status: "INVALID_ARGUMENT" } }), { status: 400 }), "Google didn't accept the API key"],
      [() => new Response(JSON.stringify({ error: { code: 429, message: "Quota exceeded for metric: generate_content_free_tier_requests, limit: 0", status: "RESOURCE_EXHAUSTED" } }), { status: 429 }), "needs a paid Gemini API project"],
      [() => new Response(JSON.stringify({ error: { code: 402, message: "Payment required", status: "FAILED_PRECONDITION" } }), { status: 402 }), CREDIT_USED],
      [() => new Response(JSON.stringify({ error: { code: 429, message: "Resource has been exhausted (e.g. check quota).", status: "RESOURCE_EXHAUSTED" } }), { status: 429 }), "Try again in a minute"],
      [() => new Response(JSON.stringify({ candidates: [{ content: { parts: [] }, finishReason: "IMAGE_SAFETY" }] })), "wouldn't edit this photo (IMAGE_SAFETY)"],
      [() => new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: "Sorry." }] }, finishReason: "STOP" }] })), "answered without a picture (STOP)"],
    ]
    for (const [reply, message] of cases) {
      gemini(reply)
      const t = convexTest(schema, modules)
      await expect(enhance(t)).rejects.toThrow(message)
      vi.unstubAllGlobals()
    }
  })
})
