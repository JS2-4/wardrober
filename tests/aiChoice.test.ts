// @vitest-environment node
// Asking before anything's sent to AI (convex/aiChoice.ts): until a closet
// says yes, nothing of it reaches Anthropic or Google, whatever asks.
import { convexTest } from "convex-test"
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import schema from "../convex/schema"
import { api, internal } from "../convex/_generated/api"
import type { Id } from "../convex/_generated/dataModel"
import { AI_OFF } from "../convex/aiOff"

const modules = import.meta.glob("../convex/**/*.*s")
const A = "A".repeat(25)
const B = "B".repeat(25)
type T = ReturnType<typeof convexTest>

const sent = vi.fn(async () => new Response("{}", { status: 500 }))
beforeEach(() => {
  vi.stubEnv("ANTHROPIC_API_KEY", "a")
  vi.stubEnv("GEMINI_API_KEY", "g")
  vi.stubGlobal("fetch", sent)
  sent.mockClear()
})
afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

async function pieces(t: T, owner: string, example?: true) {
  const add = async (category: string, code: string) =>
    t.run(async (ctx) =>
      ctx.db.insert("items", { owner, category, code, name: code, createdAt: 1, example, frontImageId: await ctx.storage.store(new Blob([new Uint8Array(64)], { type: "image/png" })) } as never)
    ) as Promise<Id<"items">>
  return { shirtId: await add("SHIRTS", "SH-01"), pantsId: await add("PANTS", "PA-01"), shoesId: await add("SHOES", "SO-01"), accessoryIds: [] }
}
const spend = (t: T, owner: string) => t.mutation(internal.aiBudget.spend, { owner, kind: "claude" })
const mine = (t: T, device: string) => t.query(api.aiChoice.mine, { device })
const choose = (t: T, device: string, on: boolean) => t.mutation(api.aiChoice.choose, { device, on })

describe("a closet that hasn't been asked", () => {
  test("may use AI on the demo, and not once anything of its own is in it", async () => {
    const t = convexTest(schema, modules)
    expect(await mine(t, A)).toEqual({ on: null, demo: true })
    await pieces(t, A, true)
    expect(await mine(t, A)).toEqual({ on: null, demo: true })
    await spend(t, A)
    await pieces(t, A)
    expect(await mine(t, A)).toEqual({ on: null, demo: false })
    await expect(spend(t, A)).rejects.toThrow(AI_OFF)
  })

  test("sends nothing: analysis, rating, a pick, tags or a photo", async () => {
    const t = convexTest(schema, modules)
    const { shirtId } = await pieces(t, A)
    await expect(t.action(api.analyze.analyzeItem, { device: A, id: shirtId })).rejects.toThrow(AI_OFF)
    await expect(t.action(api.rateWardrobe.rateWardrobe, { device: A })).rejects.toThrow(AI_OFF)
    await expect(
      t.action(api.pickOutfit.pickOutfit, { device: A, occasion: "Dinner", tags: [], fill: ["shirt", "pants", "shoes"], keep: [], shown: [], today: "2026-12-10" } as never)
    ).rejects.toThrow(AI_OFF)
    await t.action(api.pieceTags.tagPieces, { device: A }).catch(() => {})
    // Only a check: it's as if AI had nothing to say.
    expect(await t.action(api.analyze.checkCategory, { device: A, image: new ArrayBuffer(8), contentType: "image/jpeg" })).toBeNull()
    expect(sent).not.toHaveBeenCalled()
  })

  test("saves an outfit without rating it, and doesn't wait for one", async () => {
    vi.useFakeTimers()
    const t = convexTest(schema, modules)
    const id = await t.mutation(api.outfits.createOutfit, { device: A, ...(await pieces(t, A)) })
    await t.finishAllScheduledFunctions(vi.runAllTimers)
    expect(await t.query(api.outfits.getOutfit, { device: A, id })).toMatchObject({ analyzing: false, due: false })
    expect((await t.query(api.outfits.getOutfit, { device: A, id }))?.analysisError).toBeUndefined()
    expect(sent).not.toHaveBeenCalled()
  })
})

describe("its answer", () => {
  test("yes lets it, no stops it again, even an owner's or a demo's, and it's only its own", async () => {
    const t = convexTest(schema, modules)
    await pieces(t, A)
    await pieces(t, B)
    await choose(t, A, true)
    await spend(t, A)
    await expect(spend(t, B)).rejects.toThrow(AI_OFF)
    await choose(t, A, false)
    expect(await mine(t, A)).toEqual({ on: false, demo: false })
    await expect(spend(t, A)).rejects.toThrow(AI_OFF)
    const demo = "C".repeat(25)
    await choose(t, demo, false)
    await expect(spend(t, demo)).rejects.toThrow(AI_OFF)
    expect(await t.run((ctx) => ctx.db.query("aiChoices").collect())).toHaveLength(2)
  })

  test("goes with the closet when its code changes", async () => {
    const t = convexTest(schema, modules)
    await pieces(t, A)
    await choose(t, A, true)
    const to = "Z".repeat(25)
    await t.mutation(api.accounts.changeKey, { device: A, to })
    expect(await mine(t, to)).toEqual({ on: true, demo: false })
  })

  test("a yes has an outfit saved before it rated when it's opened", async () => {
    const t = convexTest(schema, modules)
    const id = await t.mutation(api.outfits.createOutfit, { device: A, ...(await pieces(t, A)) })
    await choose(t, A, true)
    expect(await t.query(api.outfits.getOutfit, { device: A, id })).toMatchObject({ due: true })
  })
})
