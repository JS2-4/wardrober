// @vitest-environment node
// Which photos are being enhanced, as the pages are told (app/enhancing.ts),
// and what the edit menu's switch comes to (app/item/[id]/enhancePlan.ts).
import { beforeEach, describe, expect, test } from "vitest"
import { enhancingNow, holdPhoto, putJobs } from "../app/enhancing"
import { enhancePlan, offersRedo, type Photo, shownInMenu, startsOn } from "../app/item/[id]/enhancePlan"

const NOT = { busy: false, aside: false, error: null }
const BUSY = { ...NOT, busy: true }
const job = (item: string, side: "front" | "back", more: Partial<Parameters<typeof putJobs>[0][number]> = {}) => ({ item, side, step: "making" as const, aside: false, error: null, ...more })

describe("what's being enhanced", () => {
  beforeEach(() => putJobs([]))

  test("is what the server says, on its own side", () => {
    putJobs([job("shirt", "front"), job("jeans", "back", { step: "failed", error: "No more today." }), job("hat", "front", { aside: true })])
    expect(enhancingNow("shirt", "front")).toEqual(BUSY)
    expect(enhancingNow("shirt", "back")).toEqual(NOT)
    expect(enhancingNow("jeans", "back")).toEqual({ ...NOT, error: "No more today." })
    // Switched off since: the photo that's there stays.
    expect(enhancingNow("hat", "front")).toEqual({ ...NOT, aside: true })
    putJobs([])
    expect(enhancingNow("shirt", "front")).toEqual(NOT)
  })

  test("and what's held here, until it's let go of, by everything that held it", () => {
    const [one, other] = [holdPhoto("shirt", "front"), holdPhoto("shirt", "front")]
    expect(enhancingNow("shirt", "front")).toEqual(BUSY)
    one()
    one()
    expect(enhancingNow("shirt", "front")).toEqual(BUSY)
    other()
    expect(enhancingNow("shirt", "front")).toEqual(NOT)
  })

  test("is the same answer while nothing's changed", () => {
    putJobs([job("shirt", "front")])
    const before = enhancingNow("shirt", "front")
    putJobs([job("shirt", "front", { step: "made" }), job("jeans", "front")])
    expect(enhancingNow("shirt", "front")).toBe(before)
  })
})

describe("ENHANCED PHOTOS, on SAVE", () => {
  const photo = (side: "front" | "back", more: Partial<Photo> = {}): Photo => ({ side, chosen: false, saved: true, version: null, busy: false, aside: false, ...more })
  const none = (side: "front" | "back") => photo(side, { saved: false })
  const on = { on: true, touched: true, redo: false }
  const off = { on: false, touched: true, redo: false }

  test("starts as the photos are", () => {
    expect(startsOn([photo("front", { version: "ENHANCED" }), photo("back")], false)).toBe(true)
    expect(startsOn([photo("front", { busy: true }), none("back")], false)).toBe(true)
    expect(startsOn([photo("front"), none("back")], false)).toBe(false)
    expect(startsOn([photo("front", { version: "ORIGINAL", aside: true }), none("back")], false)).toBe(false)
    // Nothing there yet: on for what's to come, unless AI's off.
    expect(startsOn([none("front"), none("back")], false)).toBe(true)
    expect(startsOn([none("front"), none("back")], true)).toBe(false)
  })

  test("not pressed, it changes nothing that's there, but it's what a new photo gets", () => {
    const photos = [photo("front", { version: "ENHANCED" }), photo("back")]
    expect(enhancePlan(photos, { on: true, touched: false, redo: false })).toEqual({})
    expect(enhancePlan([photo("front", { chosen: true, version: "ENHANCED" }), photo("back")], { on: true, touched: false, redo: false })).toEqual({ front: "ENHANCE" })
    expect(enhancePlan([photo("front", { chosen: true }), photo("back")], { on: false, touched: false, redo: false })).toEqual({})
  })

  test("on enhances what hasn't been, and brings back what has", () => {
    expect(enhancePlan([photo("front"), none("back")], on)).toEqual({ front: "ENHANCE" })
    expect(enhancePlan([photo("front", { version: "ORIGINAL" }), photo("back")], on)).toEqual({ front: "ENHANCED", back: "ENHANCE" })
    expect(enhancePlan([photo("front", { version: "ENHANCED" }), none("back")], on)).toEqual({})
    // One that's on its way is shown once it's there, not started again.
    expect(enhancePlan([photo("front", { aside: true }), photo("back", { busy: true })], on)).toEqual({ front: "ENHANCED", back: "ENHANCED" })
  })

  test("off goes back to the plain ones", () => {
    expect(enhancePlan([photo("front", { version: "ENHANCED" }), photo("back", { version: "ORIGINAL" })], off)).toEqual({ front: "ORIGINAL" })
    expect(enhancePlan([photo("front", { busy: true }), photo("back")], off)).toEqual({ front: "ORIGINAL" })
  })

  test("the menu shows what it's switched to, of a photo that has both", () => {
    const enhanced = photo("front", { version: "ENHANCED" })
    const original = photo("front", { version: "ORIGINAL" })
    for (const both of [enhanced, original]) {
      expect(shownInMenu(both, on)).toBe("ENHANCED")
      expect(shownInMenu(both, off)).toBe("ORIGINAL")
      // Not pressed: the one that's there, even if the other side's is the other.
      expect(shownInMenu(both, { on: true, touched: false })).toBe("SAVED")
    }
    // With only the plain one, there's nothing else to show.
    expect(shownInMenu(photo("front"), on)).toBe("SAVED")
    expect(shownInMenu(photo("front"), off)).toBe("SAVED")
    expect(shownInMenu(photo("front", { version: "ENHANCED", chosen: true }), off)).toBe("SAVED")
    // Its silhouette while it's being made, unless that's not what's wanted.
    expect(shownInMenu(photo("front", { busy: true }), { on: true, touched: false })).toBe("MAKING")
    expect(shownInMenu(photo("front", { busy: true, version: "ENHANCED" }), off)).toBe("ORIGINAL")
    expect(shownInMenu(photo("front", { aside: true }), on)).toBe("MAKING")
    expect(shownInMenu(photo("front", { aside: true }), { on: false, touched: false })).toBe("SAVED")
  })

  test("REDO is offered once it's been off and is on again, and makes them anew", () => {
    const back = [photo("front", { version: "ORIGINAL" }), none("back")]
    expect(offersRedo(back, { on: true, wasOff: true })).toBe(true)
    expect(offersRedo(back, { on: false, wasOff: true })).toBe(false)
    expect(offersRedo([photo("front", { version: "ENHANCED" })], { on: true, wasOff: false })).toBe(false)
    // Nothing to redo: never enhanced, or a new photo's taking its place.
    expect(offersRedo([photo("front")], { on: true, wasOff: true })).toBe(false)
    expect(offersRedo([photo("front", { version: "ORIGINAL", chosen: true })], { on: true, wasOff: true })).toBe(false)
    expect(enhancePlan(back, { ...on, redo: true })).toEqual({ front: "ENHANCE" })
  })
})
