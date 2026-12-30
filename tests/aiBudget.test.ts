// @vitest-environment node
// The day's AI for visitors (convex/aiBudget.ts): an allowance for each
// device, a ceiling for all of them together, none of it counted for the
// owner's devices, and what's said when it's used up.
import { convexTest } from "convex-test"
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import schema from "../convex/schema"
import { api, internal } from "../convex/_generated/api"
import { AI_DAILY, DEMO_LIMIT_REACHED, DEVICE_LIMIT_REACHED, ENHANCED_ENOUGH, EVERYONE_ENHANCED_ENOUGH } from "../convex/aiBudget"
import { encodePng } from "../convex/lookImages"

const modules = import.meta.glob("../convex/**/*.*s")
type T = ReturnType<typeof convexTest>

// Visitors: not in AI_OWNER_CODES (setup.ts). Enough of them to use up
// every kind's total between them, and one more.
const visitorCount = Math.max(
  ...(["claude", "image", "enhance"] as const).map((kind) => Math.ceil(AI_DAILY[kind].visitors / AI_DAILY[kind].device) + 1)
)
const visitors = Array.from({ length: visitorCount }, (_, i) => `V${String(i).padStart(24, "0")}`)
const [V, W] = visitors
const OWNER = "A".repeat(25)

const spend = (t: T, owner: string, kind: "claude" | "image" | "enhance") => t.mutation(internal.aiBudget.spend, { owner, kind })
const rows = (t: T) => t.run((ctx) => ctx.db.query("aiUse").collect())

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date("2026-12-10T15:00:00Z"))
  // Outfit pictures on the model are off for now (convex/outfits.ts
  // modelsOn); these run them as they'd be once they're back.
  process.env.OUTFIT_MODELS = "on"
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  delete process.env.CLOUDFLARE_ACCOUNT_ID
  delete process.env.CLOUDFLARE_API_TOKEN
  delete process.env.ANTHROPIC_API_KEY
  delete process.env.GEMINI_API_KEY
  delete process.env.OUTFIT_MODELS
})

describe("a day's AI", () => {
  test("a visitor's device gets its uses of each kind, then is told it's had them", async () => {
    const t = convexTest(schema, modules)
    for (let i = 0; i < AI_DAILY.claude.device; i++) await spend(t, V, "claude")
    await expect(spend(t, V, "claude")).rejects.toThrow(DEVICE_LIMIT_REACHED)
    // Pictures are counted apart from Claude's uses.
    for (let i = 0; i < AI_DAILY.image.device; i++) await spend(t, V, "image")
    await expect(spend(t, V, "image")).rejects.toThrow(DEVICE_LIMIT_REACHED)
    // Another device has its own.
    await spend(t, W, "claude")
  })

  test("all visitors together have a ceiling, and then nobody gets any", async () => {
    const t = convexTest(schema, modules)
    const perDevice = AI_DAILY.claude.device
    let spent = 0
    for (const visitor of visitors) {
      for (let i = 0; i < perDevice && spent < AI_DAILY.claude.visitors; i++, spent++) await spend(t, visitor, "claude")
    }
    expect(spent).toBe(AI_DAILY.claude.visitors)
    const fresh = "J".repeat(25)
    await expect(spend(t, fresh, "claude")).rejects.toThrow(DEMO_LIMIT_REACHED)
    // A refused use isn't counted.
    expect((await rows(t)).find((row) => row.owner === fresh)).toBeUndefined()

    for (let i = 0; i < AI_DAILY.image.visitors; i++) await spend(t, visitors[Math.floor(i / AI_DAILY.image.device)], "image")
    await expect(spend(t, fresh, "image")).rejects.toThrow(DEMO_LIMIT_REACHED)
  })

  test("the owner's devices aren't counted, by their codes however they're written", async () => {
    const t = convexTest(schema, modules)
    for (let i = 0; i < AI_DAILY.claude.visitors + 5; i++) await spend(t, OWNER, "claude")
    expect(await rows(t)).toEqual([])

    const saved = process.env.AI_OWNER_CODES
    process.env.AI_OWNER_CODES = "  mmmmm-mmmmm-mmmmm-mmmmm-mmmmm ,"
    try {
      for (let i = 0; i < AI_DAILY.image.device + 2; i++) await spend(t, "M".repeat(25), "image")
      // Without it in the list, A is a visitor like anyone else.
      for (let i = 0; i < AI_DAILY.image.device; i++) await spend(t, OWNER, "image")
      await expect(spend(t, OWNER, "image")).rejects.toThrow(DEVICE_LIMIT_REACHED)
    } finally {
      process.env.AI_OWNER_CODES = saved
    }
  })

  test("a closet the terminal's said has no limit isn't counted either, and only that one", async () => {
    const t = convexTest(schema, modules)
    const profile = (owner: string, username: string) =>
      t.run(async (ctx) => void (await ctx.db.insert("profiles", { owner, username, isPrivate: true, showCalendar: false, followers: 0, following: 0, createdAt: 1 })))
    await profile(V, "vee")
    await profile(W, "dub")
    await expect(t.mutation(internal.aiBudget.setNoLimit, { username: "nobody" })).rejects.toThrow("no profile called")
    // Used up already, it's lifted there and then.
    for (let i = 0; i < AI_DAILY.enhance.device; i++) await spend(t, V, "enhance")
    await expect(spend(t, V, "enhance")).rejects.toThrow(ENHANCED_ENOUGH)
    expect(await t.mutation(internal.aiBudget.setNoLimit, { username: "@Vee" })).toContain("@vee has no AI limit")
    const before = await rows(t)
    for (let i = 0; i < AI_DAILY.enhance.visitors + 5; i++) await spend(t, V, "enhance")
    expect(await rows(t)).toEqual(before)
    expect(await t.query(api.aiBudget.enhancesLeft, { device: V })).toBeNull()
    expect(await t.query(api.aiBudget.enhancesLeft, { device: W })).toBe(AI_DAILY.enhance.device)
    // Saving the profile doesn't change it, nor does it say so to anyone.
    await t.mutation(api.profiles.save, { device: V, username: "vee", name: "V", bio: "", isPrivate: false, showCalendar: false })
    expect(await t.query(api.aiBudget.enhancesLeft, { device: V })).toBeNull()
    expect(JSON.stringify([await t.query(api.profiles.mine, { device: V }), await t.query(api.profiles.view, { device: W, username: "vee" })])).not.toContain("noAiLimit")
    await t.mutation(internal.aiBudget.setNoLimit, { username: "vee", on: false })
    await expect(spend(t, V, "enhance")).rejects.toThrow(ENHANCED_ENOUGH)
  })

  test("at midnight UTC it starts again, and the last day's counts go", async () => {
    const t = convexTest(schema, modules)
    for (let i = 0; i < AI_DAILY.image.device; i++) await spend(t, V, "image")
    await expect(spend(t, V, "image")).rejects.toThrow(DEVICE_LIMIT_REACHED)
    vi.setSystemTime(new Date("2026-12-11T00:00:01Z"))
    await spend(t, V, "image")
    expect((await rows(t)).map((row) => row.day)).toEqual(["2026-12-11", "2026-12-11"])
  })
})

describe("what a visitor sees once it's used up", () => {
  const tinyPng = () => {
    const png = encodePng({ width: 8, height: 8, data: new Uint8Array(8 * 8 * 3).fill(255) })
    return png.buffer.slice(png.byteOffset, png.byteOffset + png.byteLength) as ArrayBuffer
  }
  function services() {
    const asked: string[] = []
    process.env.CLOUDFLARE_ACCOUNT_ID = "account"
    process.env.CLOUDFLARE_API_TOKEN = "token"
    process.env.ANTHROPIC_API_KEY = "key"
    process.env.GEMINI_API_KEY = "key"
    vi.stubGlobal("fetch", async (input: RequestInfo | URL) => {
      asked.push(String(input instanceof Request ? input.url : input))
      throw new Error("Nothing should be asked once the day's AI is used up")
    })
    return asked
  }

  const enhance = (t: T, device: string) =>
    t.action(api.enhance.enhancePhoto, { device, image: tinyPng(), backdrop: "WHITE", category: "SHIRTS", side: "FRONT" })

  test("ENHANCE PHOTOS is 20 photos a day for a closet, counted apart from the rest", async () => {
    const asked = services()
    const t = convexTest(schema, modules)
    for (let i = 0; i < AI_DAILY.claude.device; i++) await spend(t, V, "claude")
    expect(await t.query(api.aiBudget.enhancesLeft, { device: V })).toBe(20)
    // Each photo asked for counts, whatever Google makes of it.
    for (let i = 0; i < 20; i++) await expect(enhance(t, V)).rejects.toThrow("Nothing should be asked")
    expect(asked).toHaveLength(20)
    expect(await t.query(api.aiBudget.enhancesLeft, { device: V })).toBe(0)
    // The 21st never reaches Google, and says why.
    await expect(enhance(t, V)).rejects.toThrow(ENHANCED_ENOUGH)
    expect(asked).toHaveLength(20)
    // Someone else's closet has its own, and the owner's isn't counted.
    expect(await t.query(api.aiBudget.enhancesLeft, { device: W })).toBe(20)
    expect(await t.query(api.aiBudget.enhancesLeft, { device: OWNER })).toBeNull()
    for (let i = 0; i < 25; i++) await expect(enhance(t, OWNER)).rejects.toThrow("Nothing should be asked")
    // And tomorrow there are 20 more.
    vi.setSystemTime(new Date("2026-12-11T00:00:01Z"))
    expect(await t.query(api.aiBudget.enhancesLeft, { device: V })).toBe(20)
  })

  test("and a new closet doesn't get round what all visitors together have", async () => {
    const asked = services()
    const t = convexTest(schema, modules)
    for (let i = 0; i < AI_DAILY.enhance.visitors; i++) {
      await spend(t, visitors[Math.floor(i / AI_DAILY.enhance.device)], "enhance")
      if (i === AI_DAILY.enhance.visitors - 4) expect(await t.query(api.aiBudget.enhancesLeft, { device: "J".repeat(25) })).toBe(3)
    }
    const fresh = "J".repeat(25)
    expect(await t.query(api.aiBudget.enhancesLeft, { device: fresh })).toBe(0)
    await expect(enhance(t, fresh)).rejects.toThrow(EVERYONE_ENHANCED_ENOUGH)
    expect(asked).toEqual([])
  })

  test("a photo that couldn't be sent anyway doesn't use one", async () => {
    services()
    const t = convexTest(schema, modules)
    await expect(
      t.action(api.enhance.enhancePhoto, { device: V, image: new Uint8Array([1, 2, 3]).buffer, backdrop: "WHITE", category: "SHIRTS" })
    ).rejects.toThrow(/PNG or JPEG/)
    expect(await t.query(api.aiBudget.enhancesLeft, { device: V })).toBe(20)
  })

  test("the Add Item form's category check just has no answer", async () => {
    const asked = services()
    const t = convexTest(schema, modules)
    for (let i = 0; i < AI_DAILY.claude.device; i++) await spend(t, V, "claude")
    expect(await t.action(api.analyze.checkCategory, { device: V, image: tinyPng(), contentType: "image/png" })).toBeNull()
    expect(asked).toEqual([])
  })

  test("an outfit picture it stopped is asked for again the next day", async () => {
    services()
    const t = convexTest(schema, modules)
    const yesterday = new Date("2026-12-09T20:00:00Z").getTime()
    const today = new Date("2026-12-10T09:00:00Z").getTime()
    await t.run(async (ctx) => {
      // Each has a picture of an older kind, whose new one was stopped.
      const old = await ctx.storage.store(new Blob([new Uint8Array(8)], { type: "image/png" }))
      for (const [error, failedAt] of [
        [DEVICE_LIMIT_REACHED, yesterday],
        [DEMO_LIMIT_REACHED, yesterday],
        [DEVICE_LIMIT_REACHED, today],
        ["Something else went wrong", yesterday],
      ] as const) {
        await ctx.db.insert("outfits", {
          owner: V,
          accessoryIds: [],
          createdAt: 1,
          lookImageId: old,
          lookVersion: 1,
          lookError: error,
          lookFailedAt: failedAt,
        })
      }
    })
    // The two stopped before today; not the one stopped today, or the one
    // that failed for another reason.
    expect(await t.mutation(api.outfits.makeMissingLooks, { device: V })).toBe(2)
  })
})
