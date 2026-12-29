// @vitest-environment node
// REPORT (convex/reports.ts): anyone can, nobody's told who, and only a
// moderator sees them or can take anything down.
import { convexTest } from "convex-test"
import { describe, expect, test } from "vitest"
import schema from "../convex/schema"
import { api, internal } from "../convex/_generated/api"

const modules = import.meta.glob("../convex/**/*.*s")
const key = (letter: string) => letter.repeat(25)
const [ANN, BEN, MOD, STRANGER] = ["1", "2", "5", "9"].map(key)
type T = ReturnType<typeof convexTest>

async function person(t: T, device: string, username: string, isPrivate = false) {
  await t.run(async (ctx) => void (await ctx.db.insert("users", { service: "google", closet: device, createdAt: 1 })))
  await t.mutation(api.profiles.save, { device, username, name: "", bio: "", isPrivate, showCalendar: false })
}
async function town(annPrivate = false) {
  const t = convexTest(schema, modules)
  await person(t, ANN, "ann", annPrivate)
  await person(t, BEN, "ben")
  await person(t, MOD, "joe")
  await t.mutation(internal.reports.setModerator, { username: "@Joe" })
  const itemId = await t.run(async (ctx) =>
    ctx.db.insert("items", { owner: ANN, category: "SHIRTS", code: "SH-01", name: "Tee", createdAt: 1, frontImageId: await ctx.storage.store(new Blob([new Uint8Array(64)], { type: "image/png" })) })
  )
  const post = await t.mutation(api.posts.add, { device: ANN, itemId, caption: "look", canLike: true, canRate: true }).then(() =>
    t.run(async (ctx) => (await ctx.db.query("posts").first())!._id)
  )
  return { t, post }
}
const send = (t: T, device: string, more = {}) => t.mutation(api.reports.send, { device, username: "ann", reason: "nudity", ...more } as never)
const open = (t: T, device = MOD) => t.query(api.reports.open, { device })

describe("reporting", () => {
  test("takes no profile, and goes to a moderator alone, who isn't told who by", async () => {
    const { t, post } = await town()
    await send(t, STRANGER, { post, note: "  Not   okay " })
    await send(t, BEN, { post, reason: "spam" })
    for (const device of [ANN, BEN, STRANGER]) expect(await open(t, device)).toBeNull()
    const [one, ...rest] = (await open(t))!
    expect(rest).toEqual([])
    expect(one).toMatchObject({ username: "ann", post: { name: "Tee", caption: "look" } })
    expect(one.post?.photos).toHaveLength(1)
    expect(one.said.map(({ reason, note }) => [reason, note]).sort()).toEqual([["nudity", "Not okay"], ["spam", null]])
    expect(JSON.stringify(one)).not.toContain(STRANGER)
    expect(JSON.stringify(one)).not.toContain(BEN)
    // In the moderator's notifications, and in nobody else's.
    expect((await t.query(api.notices.list, { device: MOD }))?.reports.count).toBe(2)
    expect(await t.query(api.notices.anyNew, { device: MOD })).toBe(true)
    expect((await t.query(api.notices.list, { device: ANN }))?.reports).toEqual({ count: 0, at: 0 })
    await t.mutation(api.notices.seen, { device: MOD })
    expect(await t.query(api.notices.anyNew, { device: MOD })).toBe(false)
  })

  test("again is the same report, and there's only so many a day", async () => {
    const { t, post } = await town()
    await send(t, BEN, { post })
    await send(t, BEN, { post, reason: "hate" })
    expect((await open(t))![0].said).toHaveLength(1)
    await send(t, BEN)
    expect(await open(t)).toHaveLength(2)
    await t.run(async (ctx) => {
      const used = await ctx.db.query("aiUse").filter((q) => q.eq(q.field("kind"), "report")).first()
      await ctx.db.patch(used!._id, { count: 20 })
      for (const report of await ctx.db.query("reports").collect()) await ctx.db.delete(report._id)
    })
    await expect(send(t, BEN)).rejects.toThrow("a lot of reports")
  })

  test("not your own, nor a post you can't see, nor someone who's blocked you", async () => {
    const { t, post } = await town(true)
    await expect(send(t, ANN)).rejects.toThrow("That's yours")
    await expect(send(t, BEN, { post })).rejects.toThrow("isn't there")
    // A private profile's name and picture can still be reported.
    await send(t, BEN)
    await t.mutation(api.follows.block, { device: ANN, username: "ben" })
    await expect(send(t, BEN)).rejects.toThrow()
  })
})

describe("what a moderator does about it", () => {
  test("nobody else can", async () => {
    const { t, post } = await town()
    await send(t, BEN, { post })
    const { id } = (await open(t))![0]
    for (const device of [ANN, BEN, STRANGER])
      await expect(t.mutation(api.reports.settle, { device, id, as: "removeProfile" })).rejects.toThrow("Only a moderator")
    expect(await t.query(api.profiles.view, { device: BEN, username: "ann" })).not.toBeNull()
  })

  test("keeps it, or takes the post down, and either settles every report of it", async () => {
    const { t, post } = await town()
    await send(t, BEN, { post })
    await send(t, STRANGER, { post })
    await t.mutation(api.reports.settle, { device: MOD, id: (await open(t))![0].id, as: "keep" })
    expect(await open(t)).toEqual([])
    expect(await t.query(api.posts.one, { device: BEN, id: post })).not.toBeNull()
    await send(t, BEN, { post })
    await t.mutation(api.reports.settle, { device: MOD, id: (await open(t))![0].id, as: "removePost" })
    expect(await open(t)).toEqual([])
    expect(await t.query(api.posts.one, { device: BEN, id: post })).toBeNull()
    // The piece is still theirs.
    expect(await t.query(api.items.getAllItems, { device: ANN })).toHaveLength(1)
  })

  test("takes a profile down: it's gone, its closet isn't, and it can't make another", async () => {
    const { t, post } = await town()
    await send(t, BEN, { post })
    await send(t, BEN)
    await t.mutation(api.reports.settle, { device: MOD, id: (await open(t))![0].id, as: "removeProfile" })
    expect(await open(t)).toEqual([])
    expect(await t.query(api.profiles.view, { device: BEN, username: "ann" })).toBeNull()
    expect(await t.query(api.items.getAllItems, { device: ANN })).toHaveLength(1)
    await expect(person(t, ANN, "ann2")).rejects.toThrow("taken down")
    expect(await t.run(async (ctx) => (await ctx.db.query("reports").collect()).map(({ done }) => done))).toEqual(["removed", "removed"])
  })

  test("a post that's deleted first is no longer waiting", async () => {
    const { t, post } = await town()
    await send(t, BEN, { post })
    await t.mutation(api.posts.remove, { device: ANN, id: post })
    expect(await open(t)).toEqual([])
    expect((await t.query(api.notices.list, { device: MOD }))?.reports.count).toBe(0)
  })

  test("it can't be asked for from a browser, and can be taken away", async () => {
    const { t } = await town()
    await t.mutation(api.profiles.save, { device: BEN, username: "ben", name: "", bio: "", isPrivate: false, showCalendar: false, moderator: true } as never).catch(() => {})
    expect(await open(t, BEN)).toBeNull()
    await t.mutation(internal.reports.setModerator, { username: "joe", on: false })
    expect(await open(t)).toBeNull()
    await expect(t.mutation(internal.reports.setModerator, { username: "nobody" })).rejects.toThrow("no profile called")
  })
})
