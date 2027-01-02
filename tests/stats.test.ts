// How many people there are (convex/stats.ts): counts, and nothing of anyone's.
import { convexTest } from "convex-test"
import { expect, test } from "vitest"
import schema from "../convex/schema"
import { internal } from "../convex/_generated/api"

const modules = import.meta.glob("../convex/**/*.*s")
const DAY = 24 * 60 * 60 * 1000

test("counts closets, those with clothes of their own, accounts and profiles", async () => {
  const t = convexTest(schema, modules)
  const none = { openedTheApp: 0, addedTheirOwnClothes: 0, addedSomethingInTheLast7Days: 0, onlyTheDemo: 0, signedIn: 0, madeAProfile: 0 }
  expect(await t.action(internal.stats.people, {})).toEqual(none)
  // More than one call's worth of them: 30 with the demo, 9 with clothes of
  // their own, 4 of those lately.
  const letters = "0123456789ABCDEFGHJKMNPQRSTVWXYZ"
  const key = (n: number) => letters[n % 32].repeat(24) + letters[Math.floor(n / 32)]
  await t.run(async (ctx) => {
    const item = (owner: string, more: object) => ctx.db.insert("items", { owner, category: "SHIRTS", code: "SH-01", createdAt: Date.now() - 30 * DAY, ...more } as never)
    for (let n = 0; n < 39; n++) {
      await item(key(n), { example: true, createdAt: Date.now() })
      if (n < 9) await item(key(n), n < 4 ? { createdAt: Date.now() - DAY } : {})
    }
    // Not people: the sample, and what's been deleted.
    await item("sample", {})
    await item(`deleted:${key(3)}`, {})
    for (const n of [0, 1]) await ctx.db.insert("users", { service: "google", closet: key(n), createdAt: 1 })
    await ctx.db.insert("users", { service: "google", createdAt: 1 })
    await ctx.db.insert("profiles", { owner: key(0), username: "ann", isPrivate: true, showCalendar: false, followers: 0, following: 0, createdAt: 1 })
  })
  const counted = await t.action(internal.stats.people, {})
  expect(counted).toEqual({ openedTheApp: 39, addedTheirOwnClothes: 9, addedSomethingInTheLast7Days: 4, onlyTheDemo: 30, signedIn: 2, madeAProfile: 1 })
  expect(Object.values(counted).every((count) => typeof count === "number")).toBe(true)
})
