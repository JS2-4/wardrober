// @vitest-environment node
// A new closet's first outfit (app/firstLook.ts): what ADD ITEM starts on,
// and when the closet says what's left to add, or that it's ready.
import { convexTest } from "convex-test"
import { describe, expect, test } from "vitest"
import schema from "../convex/schema"
import { api } from "../convex/_generated/api"
import { firstLook, suggestedCategory } from "../app/firstLook"

let n = 0
const piece = (category: string, more = {}) => ({ _id: `${category}${++n}`, category, frontImageUrl: "photo", createdAt: n, ...more })
const coming = (category: string, itemId: string | null = null) => ({ category, itemId })
const [tee, jeans, shoes, jacket] = ["SHIRTS", "PANTS", "SHOES", "OUTERWEAR"].map((category) => piece(category))

describe("the category ADD ITEM starts on", () => {
  test("the first the outfit still needs, counting what's on its way", () => {
    expect(suggestedCategory([], [])).toBe("SHIRTS")
    expect(suggestedCategory([tee], [])).toBe("PANTS")
    expect(suggestedCategory([], [coming("SHIRTS")])).toBe("PANTS")
    expect(suggestedCategory([tee, jeans], [])).toBe("SHOES")
    expect(suggestedCategory([jacket], [])).toBe("SHIRTS")
    // Saved, and still being read: one piece, not two.
    expect(suggestedCategory([tee], [coming("SHIRTS", tee._id)])).toBe("PANTS")
    // The demo's don't count.
    expect(suggestedCategory([piece("SHIRTS", { example: true })], [])).toBe("SHIRTS")
  })

  test("none once it has all three, or is being filled another way", () => {
    expect(suggestedCategory([tee, jeans, shoes], [])).toBeNull()
    expect(suggestedCategory([tee, piece("SHIRTS")], [])).toBeNull()
    expect(suggestedCategory([tee], [coming("SHIRTS")])).toBeNull()
  })
})

describe("the line over the closet", () => {
  test("nothing before there's a piece that could be in an outfit", () => {
    expect(firstLook([], [])).toBeNull()
    expect(firstLook([], [coming("SHIRTS")])).toBeNull()
    // Saved, but still being cut out and read.
    expect(firstLook([tee], [coming("SHIRTS", tee._id)])).toBeNull()
    expect(firstLook([piece("SHIRTS", { frontImageUrl: null })], [])).toBeNull()
    expect(firstLook([piece("SHIRTS", { example: true })], [])).toBeNull()
  })

  test("then what's left, in order, less what's on its way", () => {
    expect(firstLook([tee], [])).toEqual({ next: "PANTS", words: "pants and shoes" })
    expect(firstLook([tee], [coming("PANTS")])).toEqual({ next: "SHOES", words: "shoes" })
    expect(firstLook([jeans], [])).toEqual({ next: "SHIRTS", words: "a shirt and shoes" })
    expect(firstLook([tee, jeans], [coming("SHOES")])).toBeNull()
    // A jacket's a piece of an outfit, but not one it needs.
    expect(firstLook([jacket], [])).toEqual({ next: "SHIRTS", words: "a shirt, pants and shoes" })
  })

  test("ready only with all three, each with a photo and done being read", () => {
    expect(firstLook([tee, jeans, shoes], [])).toEqual({ pieces: [tee._id, jeans._id, shoes._id] })
    expect(firstLook([tee, jeans, shoes], [coming("SHOES", shoes._id)])).toBeNull()
    // One with no photo isn't missing, but there's nothing to lay out.
    expect(firstLook([tee, jeans, piece("SHOES", { frontImageUrl: null })], [])).toBeNull()
    // The newest of each.
    const newer = piece("PANTS")
    expect(firstLook([tee, newer, jeans, shoes], [])).toEqual({ pieces: [tee._id, newer._id, shoes._id] })
  })

  test("not while the demo's pieces can stand in for what's missing", () => {
    const [pants, trainers] = ["PANTS", "SHOES"].map((category) => piece(category, { example: true }))
    expect(firstLook([tee, pants, trainers], [])).toBeNull()
    expect(firstLook([tee, pants], [])).toEqual({ next: "SHOES", words: "shoes" })
    // Nor are they ever part of what's ready.
    expect(firstLook([tee, pants, shoes], [])).toBeNull()
    expect(firstLook([tee, piece("OUTERWEAR", { example: true })], [])).toMatchObject({ next: "PANTS" })
  })
})

test("an outfit of its own is one with none of the demo's pieces in it", async () => {
  const t = convexTest(schema, import.meta.glob("../convex/**/*.*s"))
  const [A, B] = ["1", "2"].map((letter) => letter.repeat(25))
  const has = (device = A) => t.query(api.outfits.hasOwn, { device })
  const add = (owner: string, more = {}) => t.run((ctx) => ctx.db.insert("items", { owner, category: "SHIRTS", code: "SH-01", createdAt: 1, ...more }))
  const outfit = (owner: string, shirtId: Awaited<ReturnType<typeof add>>, accessoryIds: (typeof shirtId)[] = []) =>
    t.run((ctx) => ctx.db.insert("outfits", { owner, shirtId, accessoryIds, createdAt: 1 }))
  const [own, example] = [await add(A), await add(A, { example: true })]
  expect(await has()).toBe(false)
  await outfit(A, example)
  await outfit(A, own, [example])
  await outfit(B, await add(B))
  expect(await has()).toBe(false)
  await outfit(A, own)
  expect(await has()).toBe(true)
  expect(await has(B)).toBe(true)
})
