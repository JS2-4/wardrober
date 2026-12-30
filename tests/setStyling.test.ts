// @vitest-environment node
// EDIT STYLING on a fragrance's page (setStyling in convex/items.ts).
import { convexTest } from "convex-test"
import { expect, test } from "vitest"
import schema from "../convex/schema"
import { api } from "../convex/_generated/api"
import { FRAGRANCE_WHEN_CATEGORIES, knownPicks } from "../convex/scentWhen"

const modules = import.meta.glob("../convex/**/*.*s")
const A = "A".repeat(25)
const B = "B".repeat(25)
const NONE = { timeOfDay: [], season: [], temperature: [], setting: [], outfit: [] }

async function piece(t: ReturnType<typeof convexTest>, subcategory = "FRAGRANCES") {
  return await t.run((ctx) =>
    ctx.db.insert("items", {
      owner: A,
      category: "ACCESSORIES",
      subcategory,
      code: "AC-01",
      createdAt: 1,
      tags: ["Minimal"],
      whenToApply: { ...NONE, season: ["Winter"] },
    })
  )
}
const read = (t: ReturnType<typeof convexTest>, id: Awaited<ReturnType<typeof piece>>) => t.run((ctx) => ctx.db.get("items", id))

test("saves what was picked, in the lists' order, and only what's on them", async () => {
  const t = convexTest(schema, modules)
  const id = await piece(t)
  await t.mutation(api.items.setStyling, {
    device: A,
    id,
    whenToApply: { ...NONE, season: ["Winter", "Fall", "Winter"], setting: ["Date", "<b>Anything</b>"], outfit: ["Dark / Edgy"] },
  })
  const saved = await read(t, id)
  expect(saved?.whenToApply).toEqual({ ...NONE, season: ["Fall", "Winter"], setting: ["Date"], outfit: ["Dark / Edgy"] })
  // What it's worn with is what it's tagged by, and shuffled in with.
  expect(saved?.tags).not.toEqual(["Minimal"])
  expect(saved?.tags?.length).toBeGreaterThan(0)
})

test("can be emptied, which leaves its tags", async () => {
  const t = convexTest(schema, modules)
  const id = await piece(t)
  await t.mutation(api.items.setStyling, { device: A, id, whenToApply: NONE })
  expect(await read(t, id)).toMatchObject({ whenToApply: NONE, tags: ["Minimal"] })
})

test("isn't for another closet's piece, or one that isn't a fragrance", async () => {
  const t = convexTest(schema, modules)
  const id = await piece(t)
  await t.mutation(api.items.setStyling, { device: B, id, whenToApply: NONE })
  expect((await read(t, id))?.whenToApply?.season).toEqual(["Winter"])
  const hat = await piece(t, "HATS")
  await expect(t.mutation(api.items.setStyling, { device: A, id: hat, whenToApply: NONE })).rejects.toThrow("Only a fragrance")
})

test("everything the page can pick is kept", () => {
  const all = Object.fromEntries(FRAGRANCE_WHEN_CATEGORIES.map(({ key, options }) => [key, options])) as unknown as Parameters<typeof knownPicks>[0]
  expect(knownPicks(all)).toEqual(all)
})
