// @vitest-environment node
// Where the word filter (convex/wordFilter.ts) is used: what a closet can put
// on its profile, and what others are shown of its clothes. The words are
// offensive on purpose.
import { convexTest } from "convex-test"
import { describe, expect, test } from "vitest"
import schema from "../convex/schema"
import { api } from "../convex/_generated/api"

const modules = import.meta.glob("../convex/**/*.*s")
const [ANN, BEN] = ["1", "2"].map((letter) => letter.repeat(25))
type T = ReturnType<typeof convexTest>
const save = (t: T, device: string, username: string, more = {}) =>
  t.mutation(api.profiles.save, { device, username, name: "", bio: "", isPrivate: false, showCalendar: false, ...more })

async function town() {
  const t = convexTest(schema, modules)
  for (const closet of [ANN, BEN]) await t.run(async (ctx) => void (await ctx.db.insert("users", { service: "google", closet, createdAt: 1 })))
  return t
}
const piece = (t: T, more = {}) =>
  t.run(async (ctx) =>
    ctx.db.insert("items", { owner: ANN, category: "SHIRTS", code: "SH-01", name: "Tee", createdAt: 1, frontImageId: await ctx.storage.store(new Blob([new Uint8Array(64)], { type: "image/png" })), ...more })
  )
const post = (t: T, of: object, caption = "") => t.mutation(api.posts.add, { device: ANN, caption, canLike: true, canRate: true, ...of } as never)

describe("a profile", () => {
  test("can't have one in its username, name or bio, and says where", async () => {
    const t = await town()
    expect(await t.query(api.profiles.usernameFree, { device: ANN, username: "sh1t.fits" })).toBe(false)
    expect(await t.query(api.profiles.usernameFree, { device: ANN, username: "dickies.fan" })).toBe(true)
    await expect(save(t, ANN, "fu.ck")).rejects.toThrow("not allowed")
    await expect(save(t, ANN, "ann", { name: "Ann Bitch" })).rejects.toThrow('Your name has "bitch" in it')
    await expect(save(t, ANN, "ann", { bio: "hi\nk y s" })).rejects.toThrow('Your bio has "kys" in it')
    expect(await t.run((ctx) => ctx.db.query("profiles").collect())).toEqual([])
    await save(t, ANN, "ann", { name: "Dick Smith", bio: "Negro on negro. Fucking Awesome collector" })
    // A profile that has one from before keeps it until it's next saved.
    await t.run(async (ctx) => void (await ctx.db.patch("profiles", (await ctx.db.query("profiles").first())!._id, { username: "shit" })))
    await expect(save(t, ANN, "shit")).rejects.toThrow("not allowed")
  })
})

describe("a post", () => {
  test("can't have one in its caption", async () => {
    const t = await town()
    await save(t, ANN, "ann")
    const itemId = await piece(t)
    await expect(post(t, { itemId }, "new b1tch")).rejects.toThrow('Your caption has "b1tch" in it')
    expect(await t.run((ctx) => ctx.db.query("posts").collect())).toEqual([])
    await post(t, { itemId }, "badass")
    // Nor have one put in afterwards.
    const [{ _id: id }] = await t.run((ctx) => ctx.db.query("posts").collect())
    const edit = (caption: string) => t.mutation(api.posts.edit, { device: ANN, id, caption, canLike: true, canRate: true })
    await expect(edit("new b1tch")).rejects.toThrow('Your caption has "b1tch" in it')
    expect((await t.run((ctx) => ctx.db.get("posts", id)))?.caption).toBe("badass")
  })

  test("doesn't show anyone else a slur in a name, a brand or a tag, even one put there after", async () => {
    const t = await town()
    await save(t, ANN, "ann", { showCalendar: true })
    await save(t, BEN, "ben")
    await t.mutation(api.follows.follow, { device: BEN, username: "ann" })
    const itemId = await piece(t)
    const outfitId = await t.run((ctx) =>
      ctx.db.insert("outfits", { owner: ANN, shirtId: itemId, accessoryIds: [], name: "Look", tags: ["casual", "faggot"], createdAt: 1, shareToken: "c".repeat(20) } as never)
    )
    await post(t, { itemId })
    await post(t, { outfitId })
    await t.run(async (ctx) => {
      await ctx.db.patch("items", itemId, { name: "Kike tee", brand: "Fuck Off", shareToken: "b".repeat(20) })
      await ctx.db.patch("outfits", outfitId, { name: "Coon fit" })
      await ctx.db.insert("wears", { owner: ANN, outfitId, day: "2026-12-01", at: 1 } as never)
    })
    const seenBy = async (device: string) =>
      JSON.stringify([
        await t.query(api.posts.list, { device, username: "ann", limit: 9 }),
        await t.query(api.profiles.calendar, { device, username: "ann", from: "2026-12-01", to: "2026-12-05" }),
        await t.query(api.pieceShare.sharedPiece, { device, token: "b".repeat(20) }),
        await t.query(api.outfits.sharedOutfit, { device, token: "c".repeat(20) }),
      ])
    const [mine, theirs] = [await seenBy(ANN), await seenBy(BEN)]
    // Its own closet's shown it as it is.
    expect([mine.split("Kike").length - 1, mine.split("Coon").length - 1, mine.split("faggot").length - 1]).toEqual([5, 3, 3])
    expect(theirs).not.toMatch(/kike|coon|faggot/i)
    expect(theirs.split("Fuck Off").length - 1).toBe(5)
    expect(theirs.split("casual").length - 1).toBe(3)
  })
})
