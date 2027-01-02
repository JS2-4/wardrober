// @vitest-environment node
// Profiles, posts and following (convex/profiles.ts, posts.ts, follows.ts):
// above all, that nobody sees what they shouldn't. ANN is private, BEN and
// CAT look at her, and STRANGER is a browser with nothing at all.
import { convexTest } from "convex-test"
import { beforeEach, describe, expect, test, vi } from "vitest"
import schema from "../convex/schema"
import { api } from "../convex/_generated/api"
import type { Id } from "../convex/_generated/dataModel"
import { FOLLOWS_A_DAY } from "../convex/follows"
import { asUsername, USERNAME } from "../convex/profileRules"
import { SELFIE_BYTES, SELFIES_A_DAY } from "../convex/wears"

const modules = import.meta.glob("../convex/**/*.*s")
const key = (letter: string) => letter.repeat(25)
const [ANN, BEN, CAT, STRANGER] = ["1", "2", "3", "9"].map(key)
const TODAY = "2026-12-10"
type T = ReturnType<typeof convexTest>

const photo = (seed = 1) => new Blob([new Uint8Array(400).fill(seed)], { type: "image/png" })

const account = (t: T, closet: string) =>
  t.run(async (ctx) => void (await ctx.db.insert("users", { service: "google", closet, createdAt: 1 })))

type Fields = { username: string; name: string; bio?: string; isPrivate: boolean; showCalendar: boolean; showFitPics?: boolean }
const save = (t: T, device: string, username: string, more: Partial<Fields> = {}) =>
  t.mutation(api.profiles.save, { device, username, name: "", isPrivate: true, showCalendar: false, ...more })

async function person(t: T, device: string, username: string, more: Partial<Fields> = {}) {
  await account(t, device)
  await save(t, device, username, more)
}

/** A piece with everything that mustn't get out on it, and an outfit worn today, with a selfie. */
async function closet(t: T, device: string) {
  return await t.run(async (ctx) => {
    const store = (n: number) => ctx.storage.store(photo(n))
    const common = { owner: device, createdAt: 1, timesWorn: 7, itemValue: "$SECRETPRICE", size: "SECRETSIZE", condition: "WORN" as const }
    const shirt = await ctx.db.insert("items", { ...common, category: "SHIRTS", code: "SH-01", name: "Navy tee", brand: "Uniqlo", frontImageId: await store(1) })
    const pants = await ctx.db.insert("items", { ...common, category: "PANTS", code: "PA-01", name: "Black jeans", frontImageId: await store(2) })
    const shoes = await ctx.db.insert("items", { ...common, category: "SHOES", code: "SO-01", name: "Gazelle", frontImageId: await store(3) })
    const outfit = await ctx.db.insert("outfits", {
      owner: device, shirtId: shirt, pantsId: pants, shoesId: shoes, accessoryIds: [], createdAt: 2,
      name: "Friday", description: "An easy one.", tags: ["Casual"], rating: 4.2, suggestions: ["SECRETADVICE"],
    })
    const other = await ctx.db.insert("outfits", { owner: device, shirtId: shirt, accessoryIds: [], createdAt: 3, name: "Not posted" })
    const selfie = await store(4)
    await ctx.db.insert("wears", { owner: device, outfitId: outfit, day: TODAY, at: 1, selfieId: selfie })
    await ctx.db.insert("wears", { owner: device, outfitId: other, day: "2026-12-09", at: 1 })
    return { shirt, pants, shoes, outfit, other, selfieUrl: (await ctx.storage.getUrl(selfie))! }
  })
}

const post = (t: T, device: string, of: { itemId?: Id<"items">; outfitId?: Id<"outfits"> }, caption = "", can = { canLike: true, canRate: true }) =>
  t.mutation(api.posts.add, { device, ...of, caption, ...can })
const view = (t: T, device: string, username: string) => t.query(api.profiles.view, { device, username })
const list = (t: T, device: string, username: string, limit = 30) => t.query(api.posts.list, { device, username, limit })
const month = (t: T, device: string, username: string) =>
  t.query(api.profiles.calendar, { device, username, from: "2026-12-01", to: "2026-12-31" })
const follow = (t: T, device: string, username: string) => t.mutation(api.follows.follow, { device, username })
const answer = (t: T, device: string, username: string, accept: boolean) => t.mutation(api.follows.answer, { device, username, accept })
const counts = async (t: T, device: string, username: string) => {
  const seen = (await view(t, device, username))!
  return [seen.followers, seen.following]
}

/** ANN, private, with a shirt and an outfit posted; BEN and CAT with profiles. */
async function town(more: Partial<Fields> = {}) {
  const t = convexTest(schema, modules)
  await person(t, ANN, "ann", { name: "Ann", ...more })
  await person(t, BEN, "ben")
  await person(t, CAT, "cat")
  const ann = await closet(t, ANN)
  await post(t, ANN, { itemId: ann.shirt }, "my favorite")
  await post(t, ANN, { outfitId: ann.outfit })
  return { t, ann }
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] })
  vi.setSystemTime(new Date(`${TODAY}T12:00:00Z`))
})

describe("a private profile", () => {
  test("shows its top to anyone, and its posts to nobody it hasn't approved", async () => {
    const { t } = await town()
    for (const device of [BEN, STRANGER]) {
      expect(await view(t, device, "ann")).toMatchObject({
        username: "ann", name: "Ann", streak: 2, isPrivate: true, you: false, relation: "none", canSee: false, canSeeCalendar: false,
      })
      expect(await list(t, device, "ann")).toBeNull()
      expect(await month(t, device, "ann")).toBeNull()
      for (const which of ["followers", "following"] as const) {
        expect(await t.query(api.follows.people, { device, username: "ann", list: which })).toBeNull()
      }
    }
    // Her own she sees whole.
    expect((await list(t, ANN, "ann"))!.posts.map((entry) => entry.kind)).toEqual(["OUTFIT", "PIECE"])
  })

  test("has to be asked, and only its owner can say yes", async () => {
    const { t } = await town()
    await follow(t, BEN, "ann")
    expect(await view(t, BEN, "ann")).toMatchObject({ relation: "asked", canSee: false, followers: 0 })
    expect(await list(t, BEN, "ann")).toBeNull()
    expect(await t.query(api.follows.waiting, { device: ANN })).toBe(1)
    expect((await t.query(api.follows.requests, { device: ANN })).map((p) => p.username)).toEqual(["ben"])
    // Nobody else hears of it, and Ben can't let himself in, nor Cat him.
    expect(await t.query(api.follows.requests, { device: BEN })).toEqual([])
    await answer(t, BEN, "ann", true)
    await answer(t, BEN, "ben", true)
    await answer(t, CAT, "ben", true)
    await follow(t, BEN, "ann")
    expect(await list(t, BEN, "ann")).toBeNull()

    await answer(t, ANN, "ben", true)
    expect(await view(t, BEN, "ann")).toMatchObject({ relation: "following", canSee: true, followers: 1 })
    expect((await list(t, BEN, "ann"))!.posts).toHaveLength(2)
    expect(await counts(t, ANN, "ben")).toEqual([0, 1])
    // Cat still can't.
    expect(await list(t, CAT, "ann")).toBeNull()
  })

  test("saying no leaves nothing, and yes can't be said to someone who isn't asking", async () => {
    const { t } = await town()
    await follow(t, BEN, "ann")
    await answer(t, ANN, "ben", false)
    expect((await view(t, BEN, "ann"))!.relation).toBe("none")
    expect(await t.query(api.follows.waiting, { device: ANN })).toBe(0)
    await answer(t, ANN, "ben", true)
    expect((await view(t, BEN, "ann"))!.relation).toBe("none")
    // Asked, then taken back before she answers.
    await follow(t, BEN, "ann")
    await t.mutation(api.follows.unfollow, { device: BEN, username: "ann" })
    await answer(t, ANN, "ben", true)
    expect(await list(t, BEN, "ann")).toBeNull()
  })

  test("shuts out a follower she removes, or who leaves", async () => {
    const { t } = await town()
    for (const end of [
      () => t.mutation(api.follows.removeFollower, { device: ANN, username: "ben" }),
      () => t.mutation(api.follows.unfollow, { device: BEN, username: "ann" }),
    ]) {
      await follow(t, BEN, "ann")
      await answer(t, ANN, "ben", true)
      expect((await list(t, BEN, "ann"))!.posts).toHaveLength(2)
      await end()
      expect(await list(t, BEN, "ann")).toBeNull()
      expect(await counts(t, ANN, "ann")).toEqual([0, 0])
      expect(await counts(t, BEN, "ben")).toEqual([0, 0])
    }
  })

  test("made public, lets in whoever was asking; made private again, only them", async () => {
    const { t } = await town()
    await follow(t, BEN, "ann")
    await save(t, ANN, "ann", { isPrivate: false })
    expect(await view(t, BEN, "ann")).toMatchObject({ relation: "following", followers: 1 })
    expect((await list(t, STRANGER, "ann"))!.posts).toHaveLength(2)
    await save(t, ANN, "ann", { isPrivate: true })
    expect((await list(t, BEN, "ann"))!.posts).toHaveLength(2)
    expect(await list(t, STRANGER, "ann")).toBeNull()
  })
})

describe("what gets out", () => {
  test("never a key, a price, a size, a wear, a rating, advice or a selfie", async () => {
    const { t, ann } = await town({ isPrivate: false, showCalendar: true })
    await follow(t, BEN, "ann")
    await follow(t, ANN, "ben")
    await answer(t, BEN, "ann", true)
    for (const device of [BEN, STRANGER]) {
      const everything = JSON.stringify([
        await view(t, device, "ann"),
        await list(t, device, "ann"),
        await month(t, device, "ann"),
        await t.query(api.follows.people, { device, username: "ann", list: "followers" }),
        await t.query(api.follows.people, { device, username: "ann", list: "following" }),
        await t.query(api.follows.requests, { device }),
      ])
      for (const secret of [ANN, CAT, "SECRET", "timesWorn", "rating", "4.2", "suggestions", "An easy one", "WORN\"", "selfie", ann.selfieUrl, "shareToken", "owner"]) {
        expect(everything).not.toContain(secret)
      }
      // Not even where a post is in the closet.
      expect((await list(t, device, "ann"))!.posts.every((entry) => entry.source === null)).toBe(true)
    }
    const [outfit, piece] = (await list(t, STRANGER, "ann"))!.posts
    expect(piece).toMatchObject({ kind: "PIECE", name: "Navy tee", brand: "Uniqlo", caption: "my favorite" })
    expect(outfit).toMatchObject({ kind: "OUTFIT", name: "Friday", tags: ["Casual"] })
    expect(outfit).not.toHaveProperty("description")
    expect(outfit.kind === "OUTFIT" && outfit.pieces.map((entry) => entry.name)).toEqual(["Navy tee", "Black jeans", "Gazelle"])
  })

  test("the calendar, only to followers, and only once it's switched on", async () => {
    const { t, ann } = await town({ isPrivate: false })
    await follow(t, BEN, "ann")
    // Off, as it starts.
    for (const device of [BEN, STRANGER]) {
      expect((await view(t, device, "ann"))!.canSeeCalendar).toBe(false)
      expect(await month(t, device, "ann")).toBeNull()
    }
    await save(t, ANN, "ann", { isPrivate: false, showCalendar: true })
    // On, but her profile being public isn't her calendar being.
    expect(await month(t, STRANGER, "ann")).toBeNull()
    expect(await month(t, CAT, "ann")).toBeNull()
    const seen = (await month(t, BEN, "ann"))!
    expect(seen.wears.map((wear) => wear.day)).toEqual(["2026-12-09", TODAY])
    expect(seen.outfits.map((outfit) => outfit.name).sort()).toEqual(["Friday", "Not posted"])
    expect(seen.wears[1].outfitId).toBe(ann.outfit)
    await expect(t.query(api.profiles.calendar, { device: BEN, username: "ann", from: "2020-01-01", to: "2026-12-31" })).rejects.toThrow("month")
    // Asked but not approved isn't a follower.
    await save(t, ANN, "ann", { isPrivate: true, showCalendar: true })
    await follow(t, CAT, "ann")
    expect(await month(t, CAT, "ann")).toBeNull()
  })

  test("the selfies on it, only to followers, and only once those are switched on too", async () => {
    const { t, ann } = await town({ isPrivate: false })
    await follow(t, BEN, "ann")
    const says = async (device: string) => JSON.stringify(await month(t, device, "ann"))
    const fitPics = async () => (await t.query(api.profiles.mine, { device: ANN }))!.showFitPics
    // The calendar on, but not them: not even that there's one.
    await save(t, ANN, "ann", { isPrivate: false, showCalendar: true })
    expect(await fitPics()).toBe(false)
    expect(await says(BEN)).not.toContain("selfie")
    // On: a follower sees the ones already there, each on its own day.
    await save(t, ANN, "ann", { isPrivate: false, showCalendar: true, showFitPics: true })
    expect((await month(t, BEN, "ann"))!.wears).toEqual([
      { day: "2026-12-09", outfitId: ann.other },
      { day: TODAY, outfitId: ann.outfit, selfieUrl: ann.selfieUrl },
    ])
    // Nobody else does, though her profile's public.
    expect(await month(t, STRANGER, "ann")).toBeNull()
    expect(await month(t, CAT, "ann")).toBeNull()
    // A page from before it was there, saving: left as it is.
    await save(t, ANN, "ann", { isPrivate: false, showCalendar: true })
    expect(await fitPics()).toBe(true)
    // Off with the calendar, whatever's asked, and not back with it.
    await save(t, ANN, "ann", { isPrivate: false, showCalendar: false, showFitPics: true })
    expect(await fitPics()).toBe(false)
    expect(await month(t, BEN, "ann")).toBeNull()
    await save(t, ANN, "ann", { isPrivate: false, showCalendar: true })
    expect(await says(BEN)).not.toContain("selfie")
    // And off for someone she blocks.
    await save(t, ANN, "ann", { isPrivate: false, showCalendar: true, showFitPics: true })
    await t.mutation(api.follows.block, { device: ANN, username: "ben" })
    expect(await month(t, BEN, "ann")).toBeNull()
  })
})

describe("an outfit kept off the calendar others see", () => {
  const share = (t: T, device: string, id: Id<"outfits">, day: string, shared: boolean) => t.mutation(api.wears.setWearShared, { device, id, day, shared })

  test("is gone from it, selfie and all, that day alone, and back when it's shared again", async () => {
    const { t, ann } = await town({ isPrivate: false, showCalendar: true, showFitPics: true })
    await t.run(async (ctx) => void (await ctx.db.insert("wears", { owner: ANN, outfitId: ann.outfit, day: "2026-12-05", at: 1 })))
    await follow(t, BEN, "ann")
    expect((await month(t, BEN, "ann"))!.wears).toHaveLength(3)
    await share(t, ANN, ann.outfit, TODAY, false)
    const seen = (await month(t, BEN, "ann"))!
    expect(seen.wears).toEqual([{ day: "2026-12-05", outfitId: ann.outfit }, { day: "2026-12-09", outfitId: ann.other }])
    expect(JSON.stringify(seen)).not.toContain(ann.selfieUrl)
    // One that's only on days that aren't shared isn't there at all.
    await share(t, ANN, ann.other, "2026-12-09", false)
    expect((await month(t, BEN, "ann"))!.outfits.map((outfit) => outfit.name)).toEqual(["Friday"])
    // Her own calendar has them all, and says which are shared.
    expect((await month(t, ANN, "ann"))!.wears).toHaveLength(3)
    const mine = await t.query(api.wears.getWears, { device: ANN, from: "2026-12-01", to: "2026-12-31" })
    expect(mine.map((wear) => [wear.day, wear.shared])).toEqual([["2026-12-05", true], ["2026-12-09", false], [TODAY, false]])
    await share(t, ANN, ann.outfit, TODAY, true)
    expect((await month(t, BEN, "ann"))!.wears.at(-1)).toEqual({ day: TODAY, outfitId: ann.outfit, selfieUrl: ann.selfieUrl })
  })

  test("is only its own closet's to say, on a day it was worn", async () => {
    const { t, ann } = await town({ isPrivate: false, showCalendar: true })
    await expect(share(t, BEN, ann.outfit, TODAY, false)).rejects.toThrow("Outfit not found")
    await expect(share(t, ANN, ann.outfit, "2026-12-01", false)).rejects.toThrow("wasn't worn")
    await follow(t, BEN, "ann")
    expect((await month(t, BEN, "ann"))!.wears).toHaveLength(2)
  })

  test("shared, it still takes SHOW MY CALENDAR, which can be switched on from there", async () => {
    const { t, ann } = await town({ isPrivate: false })
    await follow(t, BEN, "ann")
    await share(t, ANN, ann.other, "2026-12-09", false)
    await share(t, ANN, ann.outfit, TODAY, true)
    expect(await month(t, BEN, "ann")).toBeNull()
    await t.mutation(api.profiles.setShowCalendar, { device: ANN, show: true })
    expect((await month(t, BEN, "ann"))!.wears.map((wear) => wear.day)).toEqual([TODAY])
    // Its selfies stay hers till she says otherwise, and go with it.
    expect(await t.query(api.profiles.mine, { device: ANN })).toMatchObject({ showCalendar: true, showFitPics: false, name: "Ann", isPrivate: false })
    await save(t, ANN, "ann", { isPrivate: false, showCalendar: true, showFitPics: true })
    await t.mutation(api.profiles.setShowCalendar, { device: ANN, show: false })
    expect(await t.query(api.profiles.mine, { device: ANN })).toMatchObject({ showCalendar: false, showFitPics: false })
    expect(await month(t, BEN, "ann")).toBeNull()
    await expect(t.mutation(api.profiles.setShowCalendar, { device: STRANGER, show: true })).rejects.toThrow("profile first")
  })
})

describe("OUTFITS POSTED", () => {
  test("counts the outfits, not the pieces, for whoever's looking", async () => {
    const { t, ann } = await town()
    for (const device of [ANN, BEN, STRANGER]) expect((await view(t, device, "ann"))!.outfitsPosted).toBe(1)
    await post(t, ANN, { outfitId: ann.other })
    expect((await view(t, STRANGER, "ann"))!.outfitsPosted).toBe(2)
    await t.mutation(api.outfits.deleteOutfit, { device: ANN, id: ann.outfit })
    expect((await view(t, ANN, "ann"))!.outfitsPosted).toBe(1)
    expect((await view(t, ANN, "ben"))!.outfitsPosted).toBe(0)
  })
})

describe("who likes a post", () => {
  const likers = async (t: T, device: string, id: Id<"posts">) => (await t.query(api.posts.likers, { device, id }))?.map((person) => person.username) ?? null

  test("is its own closet's to see, and nobody else's", async () => {
    const { t } = await town({ isPrivate: false })
    const [outfit] = (await list(t, ANN, "ann"))!.posts
    expect(await likers(t, ANN, outfit._id)).toEqual([])
    await t.mutation(api.posts.like, { device: BEN, id: outfit._id, liked: true })
    await t.mutation(api.posts.like, { device: CAT, id: outfit._id, liked: true })
    // The newest first, and no more of them than their card.
    expect(await t.query(api.posts.likers, { device: ANN, id: outfit._id })).toEqual([
      { username: "cat", name: null, pictureUrl: null },
      { username: "ben", name: null, pictureUrl: null },
    ])
    // Not even for someone who likes it.
    for (const device of [BEN, CAT, STRANGER]) expect(await likers(t, device, outfit._id)).toBeNull()
    await t.mutation(api.posts.like, { device: BEN, id: outfit._id, liked: false })
    expect(await likers(t, ANN, outfit._id)).toEqual(["cat"])
  })

  test("never says who gave it stars, nor anyone who's blocked or been blocked since", async () => {
    const { t } = await town({ isPrivate: false })
    const [outfit] = (await list(t, ANN, "ann"))!.posts
    await t.mutation(api.posts.rate, { device: BEN, id: outfit._id, stars: 2 })
    expect(await likers(t, ANN, outfit._id)).toEqual([])
    await t.mutation(api.posts.like, { device: BEN, id: outfit._id, liked: true })
    await t.mutation(api.posts.like, { device: CAT, id: outfit._id, liked: true })
    await t.mutation(api.follows.block, { device: BEN, username: "ann" })
    expect(await likers(t, ANN, outfit._id)).toEqual(["cat"])
    await t.mutation(api.follows.block, { device: ANN, username: "cat" })
    expect(await likers(t, ANN, outfit._id)).toEqual([])
    // Nor with its likes off.
    await t.mutation(api.posts.edit, { device: ANN, id: outfit._id, caption: "", canLike: false, canRate: true })
    expect(await likers(t, ANN, outfit._id)).toBeNull()
  })
})

describe("blocking", () => {
  test("ends it both ways, and they're told there's no such profile", async () => {
    const { t } = await town({ isPrivate: false })
    await follow(t, BEN, "ann")
    await follow(t, ANN, "ben")
    await answer(t, BEN, "ann", true)
    expect(await counts(t, ANN, "ann")).toEqual([1, 1])
    await t.mutation(api.follows.block, { device: ANN, username: "ben" })

    expect(await counts(t, ANN, "ann")).toEqual([0, 0])
    expect(await view(t, BEN, "ann")).toBeNull()
    expect(await list(t, BEN, "ann")).toBeNull()
    expect(await month(t, BEN, "ann")).toBeNull()
    expect(await t.query(api.follows.people, { device: BEN, username: "ann", list: "followers" })).toBeNull()
    await expect(follow(t, BEN, "ann")).rejects.toThrow("isn't here")
    // Exactly what a username nobody has says.
    await expect(follow(t, BEN, "nobody")).rejects.toThrow("isn't here")

    // She sees his page's top, says so, and none of his posts.
    expect(await view(t, ANN, "ben")).toMatchObject({ youBlocked: true, canSee: false, relation: "none" })
    await expect(follow(t, ANN, "ben")).rejects.toThrow("Unblock")
    expect((await t.query(api.follows.blocked, { device: ANN })).map((p) => p.username)).toEqual(["ben"])
    // Nor is she in a list he can see.
    await follow(t, ANN, "cat")
    await save(t, CAT, "cat", { isPrivate: false })
    expect((await t.query(api.follows.people, { device: STRANGER, username: "cat", list: "followers" }))!.map((p) => p.username)).toEqual(["ann"])
    expect(await t.query(api.follows.people, { device: BEN, username: "cat", list: "followers" })).toEqual([])

    await t.mutation(api.follows.unblock, { device: ANN, username: "ben" })
    expect(await view(t, BEN, "ann")).toMatchObject({ relation: "none", canSee: true })
  })

  test("isn't got round with a new profile, a new username or a new recovery code", async () => {
    const { t } = await town({ isPrivate: false })
    await t.mutation(api.follows.block, { device: ANN, username: "ben" })
    await save(t, BEN, "benjamin")
    expect(await view(t, BEN, "ann")).toBeNull()
    await t.mutation(api.profiles.remove, { device: BEN })
    await save(t, BEN, "ben2")
    expect(await view(t, BEN, "ann")).toBeNull()
    // A new key for his closet (which takes signing in, once it's on an account).
    await t.run(async (ctx) => {
      const user = (await ctx.db.query("users").withIndex("by_closet", (q) => q.eq("closet", BEN)).first())!
      await ctx.db.delete("users", user._id)
    })
    const NEW = key("8")
    await t.mutation(api.accounts.changeKey, { device: BEN, to: NEW })
    expect((await view(t, NEW, "ben2"))!.you).toBe(true)
    expect(await view(t, NEW, "ann")).toBeNull()
  })
})

describe("making one", () => {
  test("takes an account, and one closet has one", async () => {
    const t = convexTest(schema, modules)
    await expect(save(t, ANN, "ann")).rejects.toThrow("Sign in first")
    await account(t, ANN)
    await save(t, ANN, "ann")
    await save(t, ANN, "ann.b", { name: "Ann B" })
    expect(await view(t, STRANGER, "ann")).toBeNull()
    expect(await t.query(api.profiles.mine, { device: ANN })).toMatchObject({ username: "ann.b", name: "Ann B", isPrivate: true, showCalendar: false })
    expect(await t.run((ctx) => ctx.db.query("profiles").collect())).toHaveLength(1)
    expect(await t.query(api.profiles.mine, { device: BEN })).toBeNull()
  })

  test("a username is one person's, whatever its case, and a real one", async () => {
    const { t } = await town()
    await expect(save(t, BEN, "ann")).rejects.toThrow("taken")
    await expect(save(t, BEN, "ANN")).rejects.toThrow("taken")
    await expect(save(t, BEN, "wardrober")).rejects.toThrow("taken")
    for (const bad of ["ab", "a".repeat(21), "a b", "a..b", ".ab", "ab.", "ann\u200b", "аnn", "a/b", "<b>x", ""]) {
      await expect(save(t, BEN, bad)).rejects.toThrow("3 to 20")
      expect(await t.query(api.profiles.usernameFree, { device: BEN, username: bad })).toBe(false)
    }
    expect(await t.query(api.profiles.usernameFree, { device: BEN, username: "ann" })).toBe(false)
    expect(await t.query(api.profiles.usernameFree, { device: ANN, username: "ann" })).toBe(true)
    expect(await t.query(api.profiles.usernameFree, { device: BEN, username: "josephs0n" })).toBe(true)
    expect((await view(t, BEN, "ANN"))!.username).toBe("ann")
    expect(asUsername("@Joseph S0n!")).toBe("josephs0n")
    expect(USERNAME.test("jo_se.ph")).toBe(true)
  })

  test("what's typed is kept short, and to what can be seen", async () => {
    const { t } = await town()
    await save(t, ANN, "ann", { name: "  Ann\u202Eevil \n B  " + "x".repeat(100) })
    const seen = (await view(t, ANN, "ann"))!
    expect(seen.name!.startsWith("Annevil B xxx")).toBe(true)
    expect(Array.from(seen.name!)).toHaveLength(40)
    await save(t, ANN, "ann", { name: " \u200b " })
    expect(await view(t, ANN, "ann")).toMatchObject({ name: null })
  })

  test("there are no bios: one sent isn't kept, and one from before isn't shown", async () => {
    const { t } = await town()
    const kept = () => t.run(async (ctx) => (await ctx.db.query("profiles").collect()).find((one) => one.username === "ann")!.bio ?? null)
    await save(t, ANN, "ann", { bio: "New" })
    expect(await kept()).toBeNull()
    await t.run(async (ctx) => {
      const ann = (await ctx.db.query("profiles").collect()).find((one) => one.username === "ann")!
      await ctx.db.patch("profiles", ann._id, { bio: "Old" })
    })
    await save(t, ANN, "ann", { bio: "New" })
    expect(await kept()).toBe("Old")
    for (const device of [ANN, BEN]) expect(JSON.stringify(await view(t, device, "ann"))).not.toMatch(/Old|bio/)
    expect(JSON.stringify(await t.query(api.profiles.mine, { device: ANN }))).not.toMatch(/Old|bio/)
  })

  test("a picture is a new, small photo of her own, and the last one goes", async () => {
    const { t, ann } = await town()
    const upload = (type = "image/jpeg", bytes = 900) => t.run((ctx) => ctx.storage.store(new Blob([new Uint8Array(bytes)], { type })))
    const setPicture = (device: string, picture: Id<"_storage"> | null) => t.mutation(api.profiles.setPicture, { device, picture })
    const files = () => t.run(async (ctx) => (await ctx.db.system.query("_storage").collect()).map((file) => file._id as string))
    const first = await upload()
    expect(await setPicture(ANN, first)).toBeNull()
    expect((await view(t, STRANGER, "ann"))!.pictureUrl).toContain("http")
    const second = await upload()
    expect(await setPicture(ANN, second)).toBeNull()
    expect(await files()).not.toContain(first)
    // Not Ann's, for Ben to use and so delete; nor her selfie, nor a page dressed as a picture.
    expect(await setPicture(BEN, second)).toMatch(/can't be used/)
    expect(await files()).toContain(second)
    const shirtPhoto = await t.run(async (ctx) => (await ctx.db.get("items", ann.shirt))!.frontImageId!)
    await t.run(async (ctx) => void (await ctx.db.insert("fileOwners", { file: shirtPhoto, owner: ANN })))
    expect(await setPicture(BEN, shirtPhoto)).toMatch(/can't be used/)
    for (const bad of [await upload("image/svg+xml"), await upload("text/html"), await upload("image/jpeg", 1024 * 1024 + 1)]) {
      expect(await setPicture(ANN, bad)).toMatch(/can't be used/)
      expect(await files()).not.toContain(bad)
    }
    expect(await setPicture(STRANGER, await upload())).toMatch(/profile first/)
    expect(await setPicture(ANN, null)).toBeNull()
    expect(await files()).not.toContain(second)
    expect((await view(t, ANN, "ann"))!.pictureUrl).toBeNull()
  })

  test("a banner's the same, and kept apart from the picture", async () => {
    const { t } = await town()
    const upload = (type = "image/jpeg", bytes = 900) => t.run((ctx) => ctx.storage.store(new Blob([new Uint8Array(bytes)], { type })))
    const setBanner = (device: string, banner: Id<"_storage"> | null) => t.mutation(api.profiles.setBanner, { device, banner })
    const files = () => t.run(async (ctx) => (await ctx.db.system.query("_storage").collect()).map((file) => file._id as string))
    expect((await view(t, ANN, "ann"))!.bannerUrl).toBeNull()
    const picture = await upload("image/jpeg", 800)
    await t.mutation(api.profiles.setPicture, { device: ANN, picture })
    const first = await upload()
    expect(await setBanner(ANN, first)).toBeNull()
    // Whoever's looking, as her picture is, private or not; and EDIT PROFILE has it.
    for (const device of [ANN, STRANGER]) {
      const seen = (await view(t, device, "ann"))!
      expect(seen.bannerUrl).toContain("http")
      expect(seen.bannerUrl).not.toBe(seen.pictureUrl)
    }
    expect((await t.query(api.profiles.mine, { device: ANN }))!.bannerUrl).toContain("http")
    const second = await upload()
    expect(await setBanner(ANN, second)).toBeNull()
    expect(await files()).not.toContain(first)
    expect(await files()).toContain(picture)
    expect(await setBanner(BEN, second)).toMatch(/can't be used/)
    expect(await setBanner(ANN, picture)).toMatch(/can't be used/)
    for (const bad of [await upload("image/svg+xml"), await upload("image/jpeg", 1024 * 1024 + 1)]) {
      expect(await setBanner(ANN, bad)).toMatch(/can't be used/)
      expect(await files()).not.toContain(bad)
    }
    expect(await setBanner(STRANGER, await upload())).toMatch(/profile first/)
    expect(await setBanner(ANN, null)).toBeNull()
    expect(await view(t, ANN, "ann")).toMatchObject({ bannerUrl: null, pictureUrl: expect.stringContaining("http") })
    expect(await files()).not.toContain(second)
    // And both go with the profile.
    const last = await upload()
    await setBanner(ANN, last)
    await t.mutation(api.profiles.remove, { device: ANN })
    expect(await files()).not.toContain(last)
    expect(await files()).not.toContain(picture)
  })

  test("DELETE PROFILE takes everything of it, and nothing of the closet", async () => {
    const { t } = await town({ isPrivate: false })
    await follow(t, BEN, "ann")
    await follow(t, ANN, "cat")
    await answer(t, CAT, "ann", true)
    const picture = await t.run((ctx) => ctx.storage.store(new Blob([new Uint8Array(9)], { type: "image/jpeg" })))
    await t.mutation(api.profiles.setPicture, { device: ANN, picture })
    await t.mutation(api.profiles.remove, { device: ANN })
    expect(await view(t, BEN, "ann")).toBeNull()
    expect(await counts(t, BEN, "ben")).toEqual([0, 0])
    expect(await counts(t, CAT, "cat")).toEqual([0, 0])
    const left = await t.run(async (ctx) => ({
      follows: (await ctx.db.query("follows").collect()).length,
      posts: (await ctx.db.query("posts").collect()).length,
      pieces: (await ctx.db.query("items").collect()).length,
      picture: await ctx.db.system.get("_storage", picture),
    }))
    expect(left).toEqual({ follows: 0, posts: 0, pieces: 3, picture: null })
    // And the username's free again.
    await save(t, BEN, "ann")
  })
})

describe("posting", () => {
  test("is of your own things, once each, and not the demo's", async () => {
    const { t, ann } = await town()
    await expect(post(t, BEN, { itemId: ann.shirt })).rejects.toThrow("isn't in this closet")
    await expect(post(t, BEN, { outfitId: ann.outfit })).rejects.toThrow("isn't in this closet")
    await expect(post(t, ANN, { itemId: ann.shirt })).rejects.toThrow("already")
    await expect(post(t, ANN, {})).rejects.toThrow("Pick")
    await expect(post(t, ANN, { itemId: ann.pants, outfitId: ann.other })).rejects.toThrow("Pick")
    await expect(post(t, STRANGER, { itemId: ann.shirt })).rejects.toThrow("profile first")
    await t.run(async (ctx) => {
      await ctx.db.patch("items", ann.pants, { example: true })
      await ctx.db.patch("items", ann.shoes, { frontImageId: undefined })
    })
    await expect(post(t, ANN, { itemId: ann.pants })).rejects.toThrow("demo")
    await expect(post(t, ANN, { itemId: ann.shoes })).rejects.toThrow("no photo")
    const demo = await t.run((ctx) => ctx.db.insert("outfits", { owner: ANN, shirtId: ann.shirt, pantsId: ann.pants, accessoryIds: [], createdAt: 5 }))
    await expect(post(t, ANN, { outfitId: demo })).rejects.toThrow("demo")
    expect(await t.query(api.posts.posted, { device: ANN })).toEqual([ann.shirt, ann.outfit])
  })

  test("only its own closet can take one off, and it goes with its piece or outfit", async () => {
    const { t, ann } = await town({ isPrivate: false })
    const [outfit] = (await list(t, BEN, "ann"))!.posts
    await t.mutation(api.posts.remove, { device: BEN, id: outfit._id })
    expect((await list(t, BEN, "ann"))!.posts).toHaveLength(2)
    await t.mutation(api.items.deleteItem, { device: ANN, id: ann.shirt })
    // The outfit's still up, without the shirt.
    const left = (await list(t, BEN, "ann"))!.posts
    expect(left.map((entry) => entry.kind)).toEqual(["OUTFIT"])
    expect(left[0].kind === "OUTFIT" && left[0].pieces).toHaveLength(2)
    await t.mutation(api.outfits.deleteOutfit, { device: ANN, id: ann.outfit })
    expect((await list(t, BEN, "ann"))!.posts).toEqual([])
    await post(t, ANN, { itemId: ann.pants })
    const [pants] = (await list(t, ANN, "ann"))!.posts
    await t.mutation(api.posts.remove, { device: ANN, id: pants._id })
    expect((await list(t, ANN, "ann"))!.posts).toEqual([])
  })

  test("shows the newest first, a page at a time", async () => {
    const { t, ann } = await town()
    await post(t, ANN, { itemId: ann.pants })
    const first = (await list(t, ANN, "ann", 2))!
    expect([first.total, first.posts.map((entry) => entry.name)]).toEqual([3, ["Black jeans", "Friday"]])
    expect((await list(t, ANN, "ann"))!.posts.map((entry) => entry.name)).toEqual(["Black jeans", "Friday", "Navy tee"])
  })
})

describe("a selfie on an outfit's post", () => {
  const store = (t: T, type = "image/jpeg", size = 300) =>
    t.run((ctx) => ctx.storage.store(new Blob([new Uint8Array(size).fill(9)], { type })))
  const exists = (t: T, id: Id<"_storage">) => t.run(async (ctx) => (await ctx.db.system.get("_storage", id)) !== null)
  const withSelfie = (t: T, device: string, outfitId: Id<"outfits">, selfie: Id<"_storage">) =>
    t.mutation(api.posts.add, { device, outfitId, caption: "", canLike: true, canRate: false, selfie })
  const selfieOn = async (t: T, device: string) => {
    const newest = (await list(t, device, "ann"))?.posts[0]
    return newest?.kind === "OUTFIT" ? newest.selfieUrl : undefined
  }

  test("seen by whoever can see the post, never the calendar's, and gone with the post", async () => {
    const { t, ann } = await town()
    const selfie = await store(t)
    await withSelfie(t, ANN, ann.other, selfie)
    const url = await t.run((ctx) => ctx.storage.getUrl(selfie))
    expect(await selfieOn(t, ANN)).toBe(url)
    // Private: only an approved follower's.
    expect(await list(t, STRANGER, "ann")).toBeNull()
    await follow(t, BEN, "ann")
    expect(await list(t, BEN, "ann")).toBeNull()
    await answer(t, ANN, "ben", true)
    expect(await selfieOn(t, BEN)).toBe(url)
    // The calendar's own stays the closet's: neither becomes the other.
    expect(JSON.stringify(await list(t, BEN, "ann"))).not.toContain(ann.selfieUrl)
    const days = await t.query(api.wears.getWears, { device: ANN, from: "2026-12-01", to: "2026-12-31" })
    expect(days.map((wear) => wear.selfieUrl)).not.toContain(url)

    const id = (await list(t, ANN, "ann"))!.posts[0]._id
    await t.mutation(api.posts.remove, { device: BEN, id })
    expect(await exists(t, selfie)).toBe(true)
    await t.mutation(api.posts.remove, { device: ANN, id })
    expect(await exists(t, selfie)).toBe(false)
  })

  test("goes with the outfit, and with the profile", async () => {
    const { t, ann } = await town()
    const [first, second] = [await store(t), await store(t)]
    await withSelfie(t, ANN, ann.other, first)
    await t.mutation(api.outfits.deleteOutfit, { device: ANN, id: ann.other })
    expect(await exists(t, first)).toBe(false)
    await t.mutation(api.posts.remove, { device: ANN, id: (await list(t, ANN, "ann"))!.posts[0]._id })
    await withSelfie(t, ANN, ann.outfit, second)
    await t.mutation(api.profiles.remove, { device: ANN })
    expect(await exists(t, second)).toBe(false)
  })

  test("only a new photo of the closet's own, on an outfit, and so many a day", async () => {
    const { t, ann } = await town()
    const ben = await closet(t, BEN)
    const taken = await store(t)
    await withSelfie(t, BEN, ben.outfit, taken)
    for (const wrong of [taken, await store(t, "image/svg+xml"), await store(t, "text/html"), await store(t, "image/jpeg", SELFIE_BYTES + 1)]) {
      await expect(withSelfie(t, ANN, ann.other, wrong)).rejects.toThrow(/can't be used/)
      expect(await exists(t, wrong)).toBe(true)
    }
    await expect(
      t.mutation(api.posts.add, { device: ANN, itemId: ann.pants, caption: "", canLike: true, canRate: true, selfie: await store(t) })
    ).rejects.toThrow(/Only an outfit/)
    // Nothing was posted by any of those.
    expect((await list(t, ANN, "ann"))!.total).toBe(2)

    await t.run((ctx) => ctx.db.insert("aiUse", { day: new Date().toISOString().slice(0, 10), owner: ANN, kind: "selfie", count: SELFIES_A_DAY }))
    await expect(withSelfie(t, ANN, ann.other, await store(t))).rejects.toThrow(/selfies a day/)
  })
})

describe("an outfit's post, on the calendar", () => {
  let photos = 20
  const store = (t: T) => t.run((ctx) => ctx.storage.store(new Blob([new Uint8Array(300).fill(photos++)], { type: "image/jpeg" })))
  const exists = (t: T, id: Id<"_storage">) => t.run(async (ctx) => (await ctx.db.system.get("_storage", id)) !== null)
  const DAY = "2026-11-20"
  const post = (t: T, outfitId: Id<"outfits">, wornOn: { day: string; selfie?: Id<"_storage"> }, selfie?: Id<"_storage">) =>
    t.mutation(api.posts.add, { device: ANN, outfitId, caption: "", canLike: true, canRate: false, selfie, wornOn: { tzOffset: 0, ...wornOn } })
  const worn = async (t: T, id: Id<"outfits">) =>
    (await t.query(api.wears.getWears, { device: ANN, from: DAY, to: DAY })).filter(({ outfitId }) => outfitId === id).map(({ day, selfieUrl }) => [day, selfieUrl])
  const urlOf = (t: T, id: Id<"_storage">) => t.run((ctx) => ctx.storage.getUrl(id))
  const times = async (t: T, id: Id<"outfits">) => (await t.run((ctx) => ctx.db.get(id)))?.timesWorn ?? 0

  test("is marked worn on the day picked, with a selfie of its own there", async () => {
    const { t, ann } = await town()
    const [posted, kept, before] = [await store(t), await store(t), await times(t, ann.other)]
    await post(t, ann.other, { day: DAY, selfie: kept }, posted)
    expect(await worn(t, ann.other)).toEqual([[DAY, await urlOf(t, kept)]])
    expect(await times(t, ann.other)).toBe(before + 1)
    // The post never shows the calendar's copy, and taking either off leaves the other.
    expect(JSON.stringify(await list(t, ANN, "ann"))).not.toContain(await urlOf(t, kept))
    await t.mutation(api.posts.remove, { device: ANN, id: (await list(t, ANN, "ann"))!.posts[0]._id })
    expect([await exists(t, posted), await exists(t, kept)]).toEqual([false, true])
    expect(await worn(t, ann.other)).toHaveLength(1)
  })

  test("is known for that day, and no other it's worn on", async () => {
    const { t, ann } = await town()
    const marked = async () => (await t.query(api.wears.getWears, { device: ANN, from: "2026-11-01", to: "2026-11-30" })).filter((wear) => wear.posted).map(({ day, outfitId }) => [day, outfitId])
    for (const day of ["2026-11-05", "2026-11-27"]) await t.mutation(api.wears.logWearOn, { device: ANN, id: ann.other, day, tzOffset: 0 })
    expect(await marked()).toEqual([])
    await post(t, ann.other, { day: DAY })
    expect(await marked()).toEqual([[DAY, ann.other]])
    // Nobody else is told which day that was.
    const [{ _id: id, ...shown }] = (await list(t, ANN, "ann"))!.posts
    expect(JSON.stringify(shown)).not.toContain(DAY)
    // One posted before it was kept: the nearest day to when it was.
    await t.run((ctx) => ctx.db.patch(id, { day: undefined, createdAt: Date.UTC(2026, 10, 26, 12) }))
    expect(await marked()).toEqual([["2026-11-27", ann.other]])
    // Someone else's calendar has none of it, and nor has this one once it's off.
    await t.mutation(api.posts.remove, { device: ANN, id })
    expect(await marked()).toEqual([])
  })

  test("once a day, and a selfie that's there already stays", async () => {
    const { t, ann } = await town()
    const [first, second] = [await store(t), await store(t)]
    await t.mutation(api.wears.logWearOn, { device: ANN, id: ann.other, day: DAY, tzOffset: 0 })
    await t.mutation(api.wears.setWearSelfie, { device: ANN, id: ann.other, day: DAY, selfie: first })
    const before = await times(t, ann.other)
    await post(t, ann.other, { day: DAY, selfie: second }, await store(t))
    expect(await worn(t, ann.other)).toEqual([[DAY, await urlOf(t, first)]])
    expect(await times(t, ann.other)).toBe(before)
    // The one there was no need of isn't left behind.
    expect(await exists(t, second)).toBe(false)
  })

  test("nothing's posted if the day can't take it, or the selfie isn't theirs", async () => {
    const { t, ann } = await town()
    const [selfie, taken] = [await store(t), await store(t)]
    await expect(post(t, ann.other, { day: "2099-01-01" })).rejects.toThrow("That day hasn't happened yet")
    await expect(post(t, ann.other, { day: DAY, selfie }, selfie)).rejects.toThrow(/can't be used/)
    await t.run((ctx) => ctx.db.insert("fileOwners", { file: taken, owner: BEN }))
    await expect(post(t, ann.other, { day: DAY, selfie: taken })).rejects.toThrow(/can't be used/)
    expect(await exists(t, taken)).toBe(true)
    await expect(
      t.mutation(api.posts.add, { device: ANN, itemId: ann.pants, caption: "", canLike: true, canRate: true, wornOn: { day: DAY, tzOffset: 0 } })
    ).rejects.toThrow(/Only an outfit/)
    expect(await worn(t, ann.other)).toEqual([])
    expect((await list(t, ANN, "ann"))!.total).toBe(2)
  })
})

describe("likes and stars", () => {
  const like = (t: T, device: string, id: Id<"posts">, liked = true) => t.mutation(api.posts.like, { device, id, liked })
  const rate = (t: T, device: string, id: Id<"posts">, stars: number | null) => t.mutation(api.posts.rate, { device, id, stars })
  const first = async (t: T, device: string) => (await list(t, device, "ann"))!.posts[0]
  const rows = (t: T) => t.run(async (ctx) => (await ctx.db.query("reactions").collect()).length)

  test("add up, one of each per person, and can be taken back", async () => {
    const { t } = await town({ isPrivate: false })
    const { _id } = await first(t, BEN)
    await like(t, BEN, _id)
    await like(t, BEN, _id)
    await like(t, CAT, _id)
    await rate(t, BEN, _id, 5)
    await rate(t, CAT, _id, 3)
    await rate(t, CAT, _id, 2)
    expect(await first(t, BEN)).toMatchObject({ likes: { count: 2, yours: true }, stars: { yours: 5 } })
    // How many like it is for everyone; the stars add up for Ann alone.
    expect(await first(t, STRANGER)).toMatchObject({ likes: { count: 2, yours: false }, stars: { yours: null, raters: null, average: null } })
    expect(await first(t, ANN)).toMatchObject({ likes: { count: 2, yours: false }, stars: { raters: 2, average: 3.5 } })
    await like(t, CAT, _id, false)
    await rate(t, CAT, _id, null)
    expect(await first(t, ANN)).toMatchObject({ likes: { count: 1 }, stars: { raters: 1, average: 5 } })
    expect(await rows(t)).toBe(1)
    // Taking back what was never given changes nothing.
    await like(t, CAT, _id, false)
    expect((await first(t, ANN)).likes!.count).toBe(1)
  })

  test("are only what was chosen for the post", async () => {
    const { t, ann } = await town({ isPrivate: false })
    await post(t, ANN, { itemId: ann.pants }, "", { canLike: false, canRate: true })
    await post(t, ANN, { itemId: ann.shoes }, "", { canLike: false, canRate: false })
    const posts = (await list(t, BEN, "ann"))!.posts
    const pants = posts.find((entry) => entry.name === "Black jeans")!, shoes = posts.find((entry) => entry.name === "Gazelle")!
    expect([pants.likes, shoes.likes, shoes.stars]).toEqual([null, null, null])
    await rate(t, BEN, pants._id, 4)
    await expect(like(t, BEN, pants._id)).rejects.toThrow("off for this post")
    await expect(rate(t, BEN, shoes._id, 4)).rejects.toThrow("off for this post")
    for (const bad of [0, 6, 2.5, NaN]) await expect(rate(t, BEN, pants._id, bad)).rejects.toThrow()
  })

  test("can be turned off and on again, by the post's own closet, and what it's been given is kept", async () => {
    const { t } = await town({ isPrivate: false })
    const { _id: id } = await first(t, ANN)
    const edit = (device: string, to: { caption?: string; canLike?: boolean; canRate?: boolean }) =>
      t.mutation(api.posts.edit, { device, id, caption: "", canLike: true, canRate: true, ...to })
    await like(t, BEN, id)
    await rate(t, BEN, id, 4)
    for (const device of [BEN, STRANGER]) await expect(edit(device, { canLike: false })).rejects.toThrow("isn't here")
    await edit(ANN, { caption: "  Worn to dinner \n", canLike: false, canRate: false })
    for (const device of [ANN, BEN]) expect(await first(t, device)).toMatchObject({ _id: id, caption: "Worn to dinner", likes: null, stars: null })
    await expect(like(t, CAT, id)).rejects.toThrow("off for this post")
    await expect(rate(t, BEN, id, null)).rejects.toThrow("off for this post")
    // Back on: as it was, and Ben's still his to change.
    await edit(ANN, {})
    expect(await first(t, ANN)).toMatchObject({ caption: null, likes: { count: 1 }, stars: { raters: 1, average: 4 } })
    expect(await first(t, BEN)).toMatchObject({ likes: { yours: true }, stars: { yours: 4 } })
    await like(t, BEN, id, false)
    expect((await first(t, ANN)).likes!.count).toBe(0)
  })

  test("an edited caption's held to what a new one is", async () => {
    const { t } = await town({ isPrivate: false })
    const { _id: id } = await first(t, ANN)
    const edit = (caption: string) => t.mutation(api.posts.edit, { device: ANN, id, caption, canLike: true, canRate: true })
    await edit("x".repeat(400))
    expect((await first(t, ANN)).caption).toHaveLength(300)
    await t.mutation(api.posts.remove, { device: ANN, id })
    await expect(edit("back")).rejects.toThrow("isn't here")
  })

  test("take a profile, being able to see it, and it not being your own", async () => {
    const { t } = await town()
    const { _id } = await first(t, ANN)
    for (const react of [(device: string) => like(t, device, _id), (device: string) => rate(t, device, _id, 5)]) {
      await expect(react(STRANGER)).rejects.toThrow("profile first")
      await expect(react(ANN)).rejects.toThrow("yours")
      // Private, and Ben isn't a follower: knowing its id is no way in.
      await expect(react(BEN)).rejects.toThrow("isn't here")
    }
    await follow(t, BEN, "ann")
    await answer(t, ANN, "ben", true)
    await like(t, BEN, _id)
    await t.mutation(api.follows.block, { device: ANN, username: "ben" })
    await expect(like(t, BEN, _id, false)).rejects.toThrow("isn't here")
  })

  test("go with the post, or with whoever gave them", async () => {
    vi.useFakeTimers()
    const { t } = await town({ isPrivate: false })
    const posts = (await list(t, BEN, "ann"))!.posts
    for (const { _id } of posts) for (const device of [BEN, CAT]) await like(t, device, _id)
    await rate(t, BEN, posts[0]._id, 1)
    expect(await rows(t)).toBe(4)
    await t.mutation(api.posts.remove, { device: ANN, id: posts[1]._id })
    await t.finishAllScheduledFunctions(vi.runAllTimers)
    expect(await rows(t)).toBe(2)
    await t.mutation(api.profiles.remove, { device: BEN })
    await t.finishAllScheduledFunctions(vi.runAllTimers)
    expect(await first(t, ANN)).toMatchObject({ likes: { count: 1 }, stars: { raters: 0, average: null } })
    expect(await rows(t)).toBe(1)
    await t.mutation(api.profiles.remove, { device: ANN })
    await t.finishAllScheduledFunctions(vi.runAllTimers)
    expect(await rows(t)).toBe(0)
  })
})

describe("following", () => {
  test("takes a profile, isn't of yourself, and has a day's limit", async () => {
    const { t } = await town({ isPrivate: false })
    await expect(follow(t, STRANGER, "ann")).rejects.toThrow("profile first")
    await expect(follow(t, ANN, "ann")).rejects.toThrow("That's you")
    for (let i = 0; i < FOLLOWS_A_DAY; i++) {
      await follow(t, BEN, "ann")
      await t.mutation(api.follows.unfollow, { device: BEN, username: "ann" })
    }
    await expect(follow(t, BEN, "ann")).rejects.toThrow("tomorrow")
    vi.setSystemTime(new Date("2026-12-11T12:00:00Z"))
    await follow(t, BEN, "ann")
    await follow(t, BEN, "ann") // twice changes nothing
    expect(await counts(t, STRANGER, "ann")).toEqual([1, 0])
    expect((await t.query(api.follows.people, { device: STRANGER, username: "ann", list: "followers" }))!.map((p) => p.username)).toEqual(["ben"])
    expect((await view(t, ANN, "ben"))!.followsYou).toBe(true)
  })
})

describe("the closet's other machinery", () => {
  test("a new recovery code takes the profile, its posts and its blocks along", async () => {
    const { t } = await town({ isPrivate: false })
    await follow(t, BEN, "ann")
    await t.mutation(api.follows.block, { device: ANN, username: "cat" })
    await t.run(async (ctx) => {
      const user = (await ctx.db.query("users").withIndex("by_closet", (q) => q.eq("closet", ANN)).first())!
      await ctx.db.delete("users", user._id)
    })
    const NEW = key("7")
    await t.mutation(api.accounts.changeKey, { device: ANN, to: NEW })
    expect(await t.query(api.profiles.mine, { device: NEW })).toMatchObject({ username: "ann", followers: 1 })
    expect(await t.query(api.profiles.mine, { device: ANN })).toBeNull()
    expect((await list(t, BEN, "ann"))!.posts).toHaveLength(2)
    expect(await view(t, CAT, "ann")).toBeNull()
  })

  test("a backup brings the posts back, on the pieces it brings back", async () => {
    const { t } = await town({ isPrivate: false })
    const tables = []
    for (const table of ["items", "outfits", "posts"]) {
      const page = await t.query(api.backup.exportPage, { device: ANN, table, paginationOpts: { numItems: 100, cursor: null } })
      tables.push({ table, docs: page.docs })
    }
    expect(JSON.stringify(tables)).not.toContain(ANN)
    // Photos left out: only what the posts point at matters here.
    const posts = tables[2].docs as { caption?: string }[]
    posts[0].caption = "long\u202E " + "y".repeat(5000)
    // Likes somebody's written into the file themselves.
    Object.assign(posts[0], { likes: 900, raters: 900, stars: 4500 })
    // One of a piece the backup hasn't got.
    posts.push({ ...posts[0], _id: "x", itemId: "gone" } as never)
    const result = await t.mutation(api.backup.restoreBackup, { device: ANN, tables, files: [] })
    expect(result.restored.find((row) => row.table === "posts")).toEqual({ table: "posts", count: 2 })
    expect(result.skipped).toBe(1)
    const after = (await list(t, STRANGER, "ann"))!.posts
    expect(after.map((entry) => [entry.kind, entry.name])).toEqual([["OUTFIT", "Friday"], ["PIECE", "Navy tee"]])
    expect(after[1].caption!.startsWith("long yyy")).toBe(true)
    expect(after[1].caption).toHaveLength(300)
    expect((await list(t, ANN, "ann"))!.posts[1]).toMatchObject({ likes: { count: 0 }, stars: { raters: 0 } })
    // The profile itself isn't touched.
    expect((await view(t, STRANGER, "ann"))!.name).toBe("Ann")
  })
})

describe("LOG STREAK", () => {
  const before = (days: number) => new Date(Date.parse(`${TODAY}T00:00:00Z`) - days * 24 * 60 * 60 * 1000).toISOString().slice(0, 10)
  const log = (t: T, id: Id<"outfits">, ...days: string[]) =>
    Promise.all(days.map((day) => t.mutation(api.wears.logWearOn, { device: ANN, id, day, tzOffset: 0 })))
  const streak = async (t: T, device = BEN) => (await view(t, device, "ann"))!.streak

  test("is the days in a row with an outfit on them, one however many it has", async () => {
    const { t, ann } = await town()
    expect(await streak(t)).toBe(2) // today and yesterday (closet)
    await log(t, ann.outfit, before(1), before(2), before(4), before(5))
    expect(await streak(t)).toBe(3)
    // The gap's filled, and it all joins up.
    await log(t, ann.other, before(3))
    expect(await streak(t)).toBe(6)
    await t.mutation(api.wears.unlogWearOn, { device: ANN, id: ann.other, day: before(3), tzOffset: 0 })
    expect(await streak(t)).toBe(3)
  })

  test("goes over the ends of months and years", async () => {
    vi.setSystemTime(new Date("2028-03-02T12:00:00Z"))
    const { t, ann } = await town()
    await log(t, ann.outfit, "2028-03-02", "2028-03-01", "2028-02-29", "2028-02-28")
    expect(await streak(t)).toBe(4)
    vi.setSystemTime(new Date("2029-01-01T12:00:00Z"))
    await log(t, ann.outfit, "2029-01-01", "2028-12-31", "2028-12-30")
    expect(await streak(t)).toBe(3)
  })

  test("has till the end of the next day, wherever that is, and only she's told when its last was", async () => {
    const { t } = await town()
    for (const [now, days] of [
      ["2026-12-11T12:00:00Z", 2],
      // The 11th isn't over everywhere till noon on the 12th, UTC.
      ["2026-12-12T11:59:00Z", 2],
      ["2026-12-12T12:01:00Z", 0],
      ["2027-06-01T12:00:00Z", 0],
    ] as const) {
      vi.setSystemTime(new Date(now))
      for (const device of [BEN, STRANGER]) {
        const seen = (await view(t, device, "ann"))!
        expect(seen.streak, now).toBe(days)
        expect(JSON.stringify(seen)).not.toMatch(/streakDay|2026-/)
      }
      expect(await view(t, ANN, "ann"), now).toMatchObject({ streak: days, streakDay: TODAY })
    }
  })

  test("counts what isn't shared, and is the same for everyone, but whoever's blocked", async () => {
    const { t, ann } = await town()
    for (const [id, day] of [[ann.outfit, TODAY], [ann.other, before(1)]] as const) {
      await t.mutation(api.wears.setWearShared, { device: ANN, id, day, shared: false })
    }
    for (const device of [ANN, BEN, STRANGER]) expect(await streak(t, device)).toBe(2)
    await t.mutation(api.follows.block, { device: ANN, username: "ben" })
    expect(await view(t, BEN, "ann")).toBeNull()
  })

  test("is none before anything's logged, and another closet's never counts", async () => {
    const { t } = await town()
    expect(await view(t, ANN, "ben")).toMatchObject({ streak: 0 })
    const own = (await view(t, BEN, "ben"))!
    expect(own.streak).toBe(0)
    expect(own.streakDay).toBeUndefined()
  })
})
