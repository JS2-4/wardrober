// @vitest-environment node
// ENHANCE PHOTOS' AI step (convex/enhance.ts): what the model is told to make
// of a photo — the product photo a store would show of that side of the
// piece — and what's sent to Cloudflare for it.
import { convexTest } from "convex-test"
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import schema from "../convex/schema"
import { api } from "../convex/_generated/api"
import { ALLOWANCE_USED, buildPrompt } from "../convex/enhance"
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
    expect(buildPrompt("ACCESSORIES", "SUNGLASSES", "WHITE")).toContain("Show them upright, seen straight from the front, with the arms open")
    // Something the closet has no wording for still gets a plain product shot.
    expect(buildPrompt("ACCESSORIES", undefined, "WHITE")).toContain("Show it seen straight from the front, arranged neatly, centred.")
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
  type Sent = { url: string; fields: Record<string, string>; files: { name: string; type: string; bytes: number }[] }
  let sent: Sent[] = []

  beforeEach(() => {
    vi.useFakeTimers()
  })
  afterEach(() => {
    sent = []
    vi.useRealTimers()
    vi.unstubAllGlobals()
    delete process.env.CLOUDFLARE_ACCOUNT_ID
    delete process.env.CLOUDFLARE_API_TOKEN
  })

  // Reads the multipart body back into its fields and files.
  function readForm(body: Uint8Array, contentType: string) {
    const boundary = contentType.split("boundary=")[1]
    const text = Buffer.from(body).toString("latin1")
    const fields: Record<string, string> = {}
    const files: Sent["files"] = []
    for (const part of text.split(`--${boundary}`).slice(1, -1)) {
      const at = part.indexOf("\r\n\r\n")
      const head = part.slice(0, at)
      const content = part.slice(at + 4, -2)
      const name = /name="([^"]+)"/.exec(head)![1]
      if (head.includes("filename=")) {
        files.push({ name, type: /Content-Type: (\S+)/.exec(head)![1], bytes: content.length })
      } else {
        fields[name] = Buffer.from(content, "latin1").toString("utf8")
      }
    }
    return { fields, files }
  }

  const made = encodePng({ width: 4, height: 4, data: new Uint8Array(48).fill(250) })
  const ok = () => new Response(JSON.stringify({ success: true, result: { image: Buffer.from(made).toString("base64") } }))

  function cloudflare(reply: () => Response = ok) {
    process.env.CLOUDFLARE_ACCOUNT_ID = "account"
    process.env.CLOUDFLARE_API_TOKEN = "token"
    vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input instanceof Request ? input.url : input)
      if (!url.startsWith("https://api.cloudflare.com/")) throw new Error(`Nothing else should be asked: ${url}`)
      const headers = init?.headers as Record<string, string>
      expect(headers.Authorization).toBe("Bearer token")
      sent.push({ url, ...readForm(init?.body as Uint8Array, headers["Content-Type"]) })
      return reply()
    })
  }

  // The cut-out on its backdrop, as the browser sends it.
  const photo = (width = 300, height = 400) => {
    const png = encodePng({ width, height, data: new Uint8Array(width * height * 3).fill(255) })
    return png.buffer.slice(png.byteOffset, png.byteOffset + png.byteLength) as ArrayBuffer
  }

  test("asks the 9B for a square product photo of a top, and keeps what it makes for ten minutes", async () => {
    cloudflare()
    const t = convexTest(schema, modules)
    const { url } = await t.action(api.enhance.enhancePhoto, {
      device: A,
      image: photo(),
      backdrop: "WHITE",
      category: "SHIRTS",
      subcategory: "T-SHIRTS",
      side: "FRONT",
    })
    expect(sent).toHaveLength(1)
    expect(sent[0].url).toBe("https://api.cloudflare.com/client/v4/accounts/account/ai/run/@cf/black-forest-labs/flux-2-klein-9b")
    expect(sent[0].fields).toEqual({ prompt: buildPrompt("SHIRTS", "T-SHIRTS", "WHITE", "FRONT"), width: "992", height: "992" })
    expect(sent[0].files).toEqual([{ name: "input_image_0", type: "image/png", bytes: photo().byteLength }])

    // What came back is in storage, for the browser to fetch and finish…
    expect(url).toMatch(/^https?:\/\//)
    const stored = await t.run(async (ctx) => (await ctx.db.system.query("_storage").collect()).length)
    expect(stored).toBe(1)
    // …and gone once it's had the time to.
    await t.finishAllScheduledFunctions(vi.runAllTimers)
    expect(await t.run(async (ctx) => (await ctx.db.system.query("_storage").collect()).length)).toBe(0)
  })

  test("asks for the back when the photo is of the back, and a wider picture for shoes", async () => {
    cloudflare()
    const t = convexTest(schema, modules)
    await t.action(api.enhance.enhancePhoto, { device: A, image: photo(), backdrop: "GREY", category: "OUTERWEAR", subcategory: "HOODIES", side: "BACK" })
    await t.action(api.enhance.enhancePhoto, { device: A, image: photo(400, 300), backdrop: "WHITE", category: "SHOES", subcategory: "SNEAKERS", side: "FRONT" })
    expect(sent[0].fields.prompt).toBe(buildPrompt("OUTERWEAR", "HOODIES", "GREY", "BACK"))
    expect(sent[0].fields).toMatchObject({ width: "992", height: "992" })
    expect(sent[1].fields.prompt).toBe(buildPrompt("SHOES", "SNEAKERS", "WHITE", "FRONT"))
    expect(sent[1].fields).toMatchObject({ width: "1152", height: "864" })
    // Both fit in the first megapixel, which the 9B charges for whatever the size.
    for (const { fields } of sent) expect(Number(fields.width) * Number(fields.height)).toBeLessThanOrEqual(1024 * 1024)
  })

  test("still takes a page open from before: the old size is ignored, and the photo is the front", async () => {
    cloudflare()
    const t = convexTest(schema, modules)
    await t.action(api.enhance.enhancePhoto, { device: A, image: photo(), width: 640, height: 880, backdrop: "WHITE", category: "PANTS", subcategory: "LONG PANTS" })
    expect(sent[0].fields).toEqual({ prompt: buildPrompt("PANTS", "LONG PANTS", "WHITE", "FRONT"), width: "992", height: "992" })
  })

  test("turns away a photo too big for the model without asking it", async () => {
    cloudflare()
    const t = convexTest(schema, modules)
    await expect(
      t.action(api.enhance.enhancePhoto, { device: A, image: photo(512, 300), backdrop: "WHITE", category: "SHIRTS", side: "FRONT" })
    ).rejects.toThrow("the model needs it under 512px on both sides")
    expect(sent).toEqual([])
  })

  test("says so when the day's free allowance is spent", async () => {
    cloudflare(() => new Response(JSON.stringify({ success: false, errors: [{ code: 3036, message: "Account limited: daily free allocation of 10,000 neurons used" }] }), { status: 429 }))
    const t = convexTest(schema, modules)
    await expect(
      t.action(api.enhance.enhancePhoto, { device: A, image: photo(), backdrop: "WHITE", category: "SHIRTS", side: "BACK" })
    ).rejects.toThrow(ALLOWANCE_USED)
  })
})
