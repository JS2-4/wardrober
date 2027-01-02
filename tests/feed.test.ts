// @vitest-environment node
// THE FEED (convex/feed.ts), PEOPLE's search and lists (convex/follows.ts)
// and notifications (convex/notices.ts): what each is for, and above all
// that none is a way round who can see what (seenBy, convex/profiles.ts).
// ANN's profile is private and DEE's public; BEN and CAT look; STRANGER has
// no profile at all.
import { convexTest } from "convex-test"
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import schema from "../convex/schema"
import { api } from "../convex/_generated/api"
import type { Id } from "../convex/_generated/dataModel"
import { LONGEST_FEED } from "../convex/feed"
import { MOST_SUGGESTED } from "../convex/follows"

const modules = import.meta.glob("../convex/**/*.*s")
const key = (letter: string) => letter.repeat(25)
const [ANN, BEN, CAT, DEE, STRANGER] = ["1", "2", "3", "4", "9"].map(key)
type T = ReturnType<typeof convexTest>

beforeEach(() => {
  vi.useFakeTimers({ now: Date.parse("2026-12-10T12:00:00Z") })
})
afterEach(() => {
  vi.useRealTimers()
})
const later = (minutes = 1) => vi.advanceTimersByTime(minutes * 60_000)

async function person(t: T, device: string, username: string, name = "", isPrivate = false) {
  await t.run(async (ctx) => void (await ctx.db.insert("users", { service: "google", closet: device, createdAt: 1 })))
  await t.mutation(api.profiles.save, { device, username, name, isPrivate, showCalendar: false })
}
const photo = (t: T) => t.run((ctx) => ctx.storage.store(new Blob([new Uint8Array(300).fill(7)], { type: "image/png" })))

/** Posts a piece called `name`, a minute after the last thing. */
async function share(t: T, device: string, name: string, can = { canLike: true, canRate: true }) {
  later()
  const itemId = await t.mutation(api.items.createItem, { device, category: "SHIRTS", code: "SH-01", name, frontImageId: await photo(t), itemValue: "$SECRETPRICE" })
  await t.mutation(api.posts.add, { device, itemId, caption: `about ${name}`, ...can })
  return itemId
}
async function shareOutfit(t: T, device: string, name: string) {
  later()
  const piece = async (category: string, code: string) =>
    t.mutation(api.items.createItem, { device, category, code, name: `${name} ${category}`, frontImageId: await photo(t) })
  const outfitId = await t.mutation(api.outfits.createOutfit, {
    device, shirtId: await piece("SHIRTS", "SH-02"), pantsId: await piece("PANTS", "PA-01"), shoesId: await piece("SHOES", "SO-01"), accessoryIds: [],
  })
  await t.run((ctx) => ctx.db.patch(outfitId, { name }))
  await t.mutation(api.posts.add, { device, outfitId, caption: "", canLike: true, canRate: true })
}

const feed = (t: T, device: string, limit = 20) => t.query(api.feed.list, { device, limit })
const names = async (t: T, device: string, limit?: number) => (await feed(t, device, limit))!.posts.map((post) => post.name)
const follow = (t: T, device: string, username: string) => t.mutation(api.follows.follow, { device, username })
const unfollow = (t: T, device: string, username: string) => t.mutation(api.follows.unfollow, { device, username })
const answer = (t: T, device: string, username: string, accept = true) => t.mutation(api.follows.answer, { device, username, accept })
const block = (t: T, device: string, username: string) => t.mutation(api.follows.block, { device, username })
const search = async (t: T, device: string, text: string) => (await t.query(api.follows.search, { device, text }))?.map((found) => found.username)
const circle = (t: T, device: string, list: "followers" | "following") => t.query(api.follows.circle, { device, list })
const notices = (t: T, device: string) => t.query(api.notices.list, { device })
const isNew = (t: T, device: string) => t.query(api.notices.anyNew, { device })
const said = async (t: T, device: string) =>
  (await notices(t, device))!.notices.map((notice) => [notice.kind, notice.person?.username ?? null, notice.post?.name ?? null])
const like = async (t: T, device: string, id: Id<"posts">, liked = true) => t.mutation(api.posts.like, { device, id, liked })
const rate = async (t: T, device: string, id: Id<"posts">, stars: number | null) => t.mutation(api.posts.rate, { device, id, stars })

async function town() {
  const t = convexTest(schema, modules)
  await person(t, ANN, "ann", "Ann Marlow", true)
  await person(t, BEN, "ben", "Benjamin Okafor")
  await person(t, CAT, "cat", "Cat")
  await person(t, DEE, "dee.k", "Dee Marlow")
  return t
}

describe("the feed", () => {
  test("is what you and the people you follow posted, pieces and outfits, newest first, and who by", async () => {
    const t = await town()
    await share(t, DEE, "Dee one")
    await share(t, ANN, "Ann one")
    await shareOutfit(t, DEE, "Dee fit")
    await share(t, CAT, "Cat one")
    await share(t, BEN, "Ben's own")
    expect(await feed(t, BEN)).toMatchObject({ posts: [{ name: "Ben's own" }], following: 0, more: false })
    await follow(t, BEN, "dee.k")
    await follow(t, BEN, "ann")
    // Ann's private, and hasn't said yes.
    expect(await names(t, BEN)).toEqual(["Ben's own", "Dee fit", "Dee one"])
    await answer(t, ANN, "ben")
    expect(await names(t, BEN)).toEqual(["Ben's own", "Dee fit", "Ann one", "Dee one"])
    const [own, ...posts] = (await feed(t, BEN))!.posts
    expect(own).toMatchObject({ by: { username: "ben" }, caption: "about Ben's own" })
    expect(posts.map((post) => [post.kind, post.by.username])).toEqual([["OUTFIT", "dee.k"], ["PIECE", "ann"], ["PIECE", "dee.k"]])
    expect(posts[1]).toMatchObject({ caption: "about Ann one", source: null, likes: { count: 0, yours: false }, stars: { yours: null, raters: null, average: null } })
    // Nothing that isn't on the profile itself.
    expect(JSON.stringify(posts)).not.toMatch(new RegExp(`SECRET|${ANN}|${DEE}|"owner"|ImageId`))
  })

  test("has your own as your profile does: whose they are, what they've been given, and private or not", async () => {
    const t = await town()
    expect(await feed(t, ANN)).toMatchObject({ posts: [], following: 0 })
    await share(t, ANN, "Ann one")
    await share(t, DEE, "Dee one")
    const itemId = await share(t, ANN, "Ann two")
    await follow(t, ANN, "dee.k")
    await follow(t, BEN, "ann")
    await answer(t, ANN, "ben")
    expect(await names(t, ANN)).toEqual(["Ann two", "Dee one", "Ann one"])
    const [two] = (await feed(t, ANN))!.posts
    await like(t, BEN, two._id)
    await rate(t, BEN, two._id, 4)
    expect((await feed(t, ANN))!.posts[0]).toMatchObject({ source: itemId, by: { username: "ann", isPrivate: true }, likes: { count: 1, yours: false }, stars: { raters: 1, average: 4 } })
    // Whoever follows her isn't told whose closet it's in, or how it's rated.
    expect((await feed(t, BEN))!.posts[0]).toMatchObject({ name: "Ann two", source: null, stars: { yours: 4, raters: null, average: null } })
    expect(await names(t, CAT)).toEqual([])
    await t.mutation(api.posts.remove, { device: ANN, id: two._id })
    expect(await names(t, ANN)).toEqual(["Dee one", "Ann one"])
  })

  test("drops someone's the moment you stop following, they remove you, or either blocks", async () => {
    const t = await town()
    await share(t, ANN, "Ann one")
    await share(t, DEE, "Dee one")
    const join = async () => {
      await follow(t, BEN, "ann")
      await answer(t, ANN, "ben")
      await follow(t, BEN, "dee.k")
    }
    await join()
    expect(await names(t, BEN)).toHaveLength(2)
    await unfollow(t, BEN, "dee.k")
    expect(await names(t, BEN)).toEqual(["Ann one"])
    await t.mutation(api.follows.removeFollower, { device: ANN, username: "ben" })
    expect(await names(t, BEN)).toEqual([])
    await join()
    await block(t, ANN, "ben")
    expect(await names(t, BEN)).toEqual(["Dee one"])
    await block(t, BEN, "dee.k")
    expect(await names(t, BEN)).toEqual([])
  })

  test("comes a page at a time, in order across people, and takes a profile", async () => {
    const t = await town()
    const wanted: string[] = []
    for (let i = 0; i < 14; i++) {
      const [device, name] = i % 3 === 0 ? [CAT, `Cat ${i}`] : [DEE, `Dee ${i}`]
      await share(t, device, name)
      wanted.unshift(name)
    }
    await follow(t, BEN, "dee.k")
    await follow(t, BEN, "cat")
    expect(await names(t, BEN, 5)).toEqual(wanted.slice(0, 5))
    expect((await feed(t, BEN, 5))!.more).toBe(true)
    expect(await names(t, BEN, 14)).toEqual(wanted)
    expect((await feed(t, BEN, 14))!.more).toBe(false)
    expect((await feed(t, BEN, 1e9))!.posts.length).toBeLessThanOrEqual(LONGEST_FEED)
    expect(await feed(t, STRANGER)).toBeNull()
  })

  test("a post on its own opens for whoever could see it on the profile, and nobody else", async () => {
    const t = await town()
    await share(t, ANN, "Ann one")
    const id = (await t.query(api.posts.list, { device: ANN, username: "ann", limit: 5 }))!.posts[0]._id
    const one = (device: string, which: string = id) => t.query(api.posts.one, { device, id: which })
    expect(await one(ANN)).toMatchObject({ name: "Ann one" })
    for (const device of [BEN, STRANGER]) expect(await one(device)).toBeNull()
    await follow(t, BEN, "ann")
    expect(await one(BEN)).toBeNull()
    await answer(t, ANN, "ben")
    expect(await one(BEN)).toMatchObject({ name: "Ann one", source: null })
    expect(await one(BEN, "not-an-id")).toBeNull()
  })
})

describe("people", () => {
  test("are found by the start of a username or a word of their name, private or not", async () => {
    const t = await town()
    expect(await search(t, BEN, "dee")).toEqual(["dee.k"])
    expect(await search(t, BEN, "@DEE.K")).toEqual(["dee.k"])
    expect((await search(t, BEN, "marlow"))!.sort()).toEqual(["ann", "dee.k"])
    expect(await search(t, BEN, "a")).toEqual([]) // too short to mean anyone
    expect(await search(t, BEN, "ben")).toEqual([]) // not yourself
    expect(await search(t, BEN, "zzz")).toEqual([])
    expect(await search(t, STRANGER, "ann")).toBeUndefined() // takes a profile
    const [ann] = (await t.query(api.follows.search, { device: BEN, text: "ann" }))!
    expect(ann).toEqual({ username: "ann", name: "Ann Marlow", pictureUrl: null, isPrivate: true, relation: "none", followsYou: false })
  })

  test("aren't found by someone they've blocked, or who's blocked them", async () => {
    const t = await town()
    await block(t, ANN, "ben")
    expect(await search(t, BEN, "ann")).toEqual([])
    expect(await search(t, ANN, "ben")).toEqual([])
    expect(await search(t, CAT, "ann")).toEqual(["ann"])
  })

  test("yours are listed with where you stand, those still to answer first", async () => {
    const t = await town()
    await follow(t, BEN, "dee.k")
    await follow(t, BEN, "ann")
    await follow(t, CAT, "ben")
    expect((await circle(t, BEN, "following"))!.map((them) => [them.username, them.relation])).toEqual([["ann", "asked"], ["dee.k", "following"]])
    expect(await circle(t, BEN, "followers")).toMatchObject([{ username: "cat", relation: "none", followsYou: true }])
    await answer(t, ANN, "ben")
    expect((await circle(t, BEN, "following"))!.map((them) => them.relation)).toEqual(["following", "following"])
    expect(await circle(t, STRANGER, "followers")).toBeNull()
  })
})

describe("suggestions", () => {
  const suggested = async (t: T, device: string) =>
    (await t.query(api.follows.suggested, { device }))?.map(({ username, through }) => (through.length > 0 ? `${username} through ${through.join(", ")}` : username))

  test("are your followers, then who your friends follow, then public profiles, and take a profile", async () => {
    const t = await town()
    expect(await t.query(api.follows.suggested, { device: STRANGER })).toBeNull()
    // Knowing nobody: public profiles, the most followed first, and not ANN's.
    await follow(t, CAT, "dee.k")
    expect(await suggested(t, BEN)).toEqual(["dee.k", "cat"])
    await follow(t, DEE, "ben")
    await follow(t, BEN, "cat")
    // DEE follows BEN, and CAT, whom he follows, follows DEE.
    expect(await suggested(t, BEN)).toEqual(["dee.k through cat"])
    expect((await t.query(api.follows.suggested, { device: BEN }))![0]).toMatchObject({ followsYou: true, relation: "none", name: "Dee Marlow" })
  })

  test("a private profile only comes up through its followers, or to who it follows", async () => {
    const t = await town()
    await follow(t, CAT, "ann")
    await follow(t, BEN, "cat")
    // Asking to follow her isn't following her: BEN hears nothing of it.
    expect(await suggested(t, BEN)).toEqual(["dee.k"])
    await answer(t, ANN, "cat")
    expect(await suggested(t, BEN)).toEqual(["ann through cat", "dee.k"])
    // DEE follows nobody ANN knows.
    expect(await suggested(t, DEE)).toEqual(["cat", "ben"])
    await follow(t, ANN, "dee.k")
    expect((await suggested(t, DEE))![0]).toBe("ann")
  })

  test("nobody you follow, have asked, have blocked or been blocked by, nor through someone who has", async () => {
    const t = await town()
    await follow(t, CAT, "ann")
    await answer(t, ANN, "cat")
    await follow(t, BEN, "cat")
    await block(t, ANN, "ben")
    expect(await suggested(t, BEN)).toEqual(["dee.k"])
    await t.mutation(api.follows.unblock, { device: ANN, username: "ben" })
    expect(await suggested(t, BEN)).toEqual(["ann through cat", "dee.k"])
    await follow(t, BEN, "ann")
    expect(await suggested(t, BEN)).toEqual(["dee.k"])
    await block(t, BEN, "dee.k")
    expect(await suggested(t, BEN)).toEqual([])
    // CAT blocks him: her list is no longer his to see.
    await unfollow(t, BEN, "ann")
    await block(t, CAT, "ben")
    expect(await suggested(t, BEN)).toEqual([])
  })

  test("never anyone who's switched off SUGGEST MY PROFILE, though a search still finds them", async () => {
    const t = await town()
    const save = (more: { isPrivate?: boolean; suggest?: boolean }) =>
      t.mutation(api.profiles.save, { device: DEE, username: "dee.k", name: "Dee Marlow", isPrivate: false, showCalendar: false, ...more })
    expect(await t.query(api.profiles.mine, { device: DEE })).toMatchObject({ suggest: true })
    await follow(t, DEE, "ben")
    await follow(t, CAT, "dee.k")
    await follow(t, BEN, "cat")
    expect(await suggested(t, BEN)).toEqual(["dee.k through cat"])
    await save({ suggest: false })
    // Not as his follower, nor through CAT, nor for being public.
    expect(await suggested(t, BEN)).toEqual([])
    expect(await search(t, BEN, "dee")).toEqual(["dee.k"])
    // Saved again by a page that doesn't know of it, it stays off.
    await save({})
    expect(await t.query(api.profiles.mine, { device: DEE })).toMatchObject({ suggest: false })
    // Nobody else is told.
    expect(await t.query(api.profiles.view, { device: BEN, username: "dee.k" })).not.toHaveProperty("suggest")
    await save({ suggest: true })
    expect(await suggested(t, BEN)).toEqual(["dee.k through cat"])
  })

  test("shows no more than MOST_SUGGESTED, and nothing of anyone but their card", async () => {
    const t = await town()
    for (let i = 0; i < MOST_SUGGESTED + 3; i++) await person(t, `${10 + i}`.padEnd(25, "Z"), `someone${i}`)
    const found = (await t.query(api.follows.suggested, { device: BEN }))!
    expect(found).toHaveLength(MOST_SUGGESTED)
    expect(Object.keys(found[0]).sort()).toEqual(["followsYou", "isPrivate", "name", "pictureUrl", "relation", "through", "username"])
  })
})

describe("notifications", () => {
  const postOf = async (t: T, device: string, username: string) =>
    (await t.query(api.posts.list, { device, username, limit: 5 }))!.posts[0]._id

  test("a request waits to be answered, then the asker's told of a yes and never of a no", async () => {
    const t = await town()
    expect([await isNew(t, ANN), await isNew(t, STRANGER), await notices(t, STRANGER)]).toEqual([false, false, null])
    await follow(t, BEN, "ann")
    await follow(t, CAT, "ann")
    expect((await notices(t, ANN))!.requests.map(({ person }) => person.username)).toEqual(["cat", "ben"])
    expect(await isNew(t, ANN)).toBe(true)
    later()
    await t.mutation(api.notices.seen, { device: ANN })
    // Looked at, so not new, but still waiting.
    expect([await isNew(t, ANN), (await notices(t, ANN))!.requests.length]).toEqual([false, 2])
    later()
    await answer(t, ANN, "ben")
    await answer(t, ANN, "cat", false)
    expect((await notices(t, ANN))!.requests).toEqual([])
    expect(await said(t, BEN)).toEqual([["accepted", "ann", null]])
    expect([await isNew(t, BEN), await isNew(t, CAT)]).toEqual([true, false])
    expect(await said(t, CAT)).toEqual([])
    // Ann said yes herself: that isn't news to her.
    expect(await said(t, ANN)).toEqual([])
  })

  test("a new follower, and nothing on being unfollowed or removed", async () => {
    const t = await town()
    await follow(t, BEN, "dee.k")
    expect(await said(t, DEE)).toEqual([["followed", "ben", null]])
    await unfollow(t, BEN, "dee.k")
    expect(await said(t, DEE)).toEqual([])
    await follow(t, BEN, "ann")
    await answer(t, ANN, "ben")
    await t.mutation(api.follows.removeFollower, { device: ANN, username: "ben" })
    expect(await said(t, BEN)).toEqual([])
  })

  test("a like says who and what, and is taken back with it", async () => {
    const t = await town()
    await share(t, DEE, "Dee one")
    const id = await postOf(t, DEE, "dee.k")
    await like(t, BEN, id)
    later()
    await like(t, CAT, id)
    expect(await said(t, DEE)).toEqual([["liked", "cat", "Dee one"], ["liked", "ben", "Dee one"]])
    await like(t, BEN, id, false)
    expect(await said(t, DEE)).toEqual([["liked", "cat", "Dee one"]])
    // Nobody else is told anything about it.
    for (const device of [ANN, BEN, CAT]) expect(await said(t, device)).toEqual([])
  })

  test("a rating never says who by or how many stars, not even in the database", async () => {
    const t = await town()
    await share(t, DEE, "Dee one")
    const id = await postOf(t, DEE, "dee.k")
    await rate(t, BEN, id, 2)
    later()
    await t.mutation(api.notices.seen, { device: DEE })
    expect(await isNew(t, DEE)).toBe(false)
    later()
    await rate(t, BEN, id, 5) // changed, which isn't news
    expect(await isNew(t, DEE)).toBe(false)
    await rate(t, CAT, id, 4)
    expect(await isNew(t, DEE)).toBe(true)
    // One for the post, however many.
    expect(await said(t, DEE)).toEqual([["rated", null, "Dee one"]])
    const shown = JSON.stringify((await notices(t, DEE))!.notices)
    for (const secret of ["ben", "cat", "stars", "average"]) expect(shown).not.toContain(secret)
    const rows = await t.run((ctx) => ctx.db.query("notices").collect())
    expect(rows).toHaveLength(1)
    expect(rows[0].from).toBeUndefined()
    await rate(t, BEN, id, null)
    expect(await said(t, DEE)).toHaveLength(1)
    await rate(t, CAT, id, null)
    expect(await said(t, DEE)).toEqual([])
  })

  test("go with the post, the person, or a block", async () => {
    const t = await town()
    await share(t, DEE, "Dee one")
    await share(t, DEE, "Dee two")
    const [two, one] = (await t.query(api.posts.list, { device: DEE, username: "dee.k", limit: 5 }))!.posts
    await follow(t, BEN, "dee.k")
    for (const device of [ANN, BEN, CAT]) for (const { _id } of [one, two]) await like(t, device, _id)
    await rate(t, BEN, two._id, 3)
    expect(await said(t, DEE)).toHaveLength(8)
    await t.mutation(api.posts.remove, { device: DEE, id: two._id })
    expect(await said(t, DEE)).toHaveLength(4) // gone from the list at once, and from the database after
    await t.finishAllScheduledFunctions(vi.runAllTimers)
    expect(await t.run(async (ctx) => (await ctx.db.query("notices").collect()).length)).toBe(4)
    await block(t, DEE, "cat")
    expect((await said(t, DEE)).map(([, who]) => who)).not.toContain("cat")
    await t.mutation(api.profiles.remove, { device: BEN })
    await t.finishAllScheduledFunctions(vi.runAllTimers)
    expect(await said(t, DEE)).toEqual([["liked", "ann", "Dee one"]])
    await t.mutation(api.profiles.remove, { device: DEE })
    await t.finishAllScheduledFunctions(vi.runAllTimers)
    expect(await t.run(async (ctx) => (await ctx.db.query("notices").collect()).length)).toBe(0)
  })

  test("a new recovery code keeps them, and a backup doesn't carry them", async () => {
    const t = await town()
    await follow(t, BEN, "dee.k")
    expect((await t.query(api.backup.backupInfo, { device: DEE })).tables).not.toContain("notices")
    await t.run(async (ctx) => {
      const user = (await ctx.db.query("users").withIndex("by_closet", (q) => q.eq("closet", DEE)).first())!
      await ctx.db.delete("users", user._id)
    })
    await t.mutation(api.accounts.changeKey, { device: DEE, to: key("8") })
    expect(await said(t, key("8"))).toEqual([["followed", "ben", null]])
    expect(await notices(t, DEE)).toBeNull()
  })
})
