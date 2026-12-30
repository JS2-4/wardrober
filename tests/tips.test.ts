// @vitest-environment node
// Which tips are still to be put away (components/tipsLeft.ts), which is when
// SETTINGS → TUTORIALS goes off by itself, and how long ago a post was.
import { describe, expect, test } from "vitest"
import { agoInWords } from "../app/feed/ago"
import { NOTES, PAGES, placesText, tipsLeft, type PutAway } from "../components/tipsLeft"

const pages = Object.keys(PAGES)
const everyones = Object.entries(NOTES).flatMap(([id, note]) => ("all" in note ? [id] : []))
const all: PutAway = { pages, notes: everyones, shown: [], guide: "done" }

describe("tips still to go", () => {
  test("none once every page's card, everyone's notes and the photo guide are put away", () => {
    expect(tipsLeft(all)).toEqual([])
    expect(tipsLeft({ ...all, pages: pages.filter((page) => page !== "sizing") })).toEqual(["SIZING HELP"])
    expect(tipsLeft({ ...all, notes: [] }).length).toBeGreaterThan(3)
    for (const guide of ["", "again"] as const) expect(tipsLeft({ ...all, guide })).toEqual(["ADD ITEM"])
  })

  test("a note not everyone comes to is only waited for once it's been shown", () => {
    expect(tipsLeft({ ...all, shown: ["ratings"] })).toEqual(["A POST"])
    expect(tipsLeft({ ...all, shown: ["ratings"], notes: [...everyones, "ratings"] })).toEqual([])
  })

  test("a place with several is said once, and one that isn't there any more is no matter", () => {
    expect(tipsLeft({ ...all, shown: ["likes", "stars", "newPost"] })).toEqual(["NEW POST"])
    expect(tipsLeft({ ...all, pages: [...pages, "gone"], shown: ["gone"] })).toEqual([])
  })

  test("said briefly", () => {
    expect(placesText(["OUTFITS"])).toBe("OUTFITS")
    expect(placesText(["OUTFITS", "FEED"])).toBe("OUTFITS and FEED")
    expect(placesText(["OUTFITS", "FEED", "A PIECE"])).toBe("OUTFITS, FEED and A PIECE")
    expect(placesText(["OUTFITS", "FEED", "A PIECE", "APPEARANCE", "SIZING HELP"])).toBe("OUTFITS, FEED and 3 more")
  })
})

test("how long ago, in words", () => {
  const now = new Date("2026-12-28T12:00:00").getTime()
  const said = (minutes: number) => agoInWords(now - minutes * 60_000, now)
  expect([0.4, 1, 59, 60, 23 * 60, 24 * 60, 6 * 24 * 60].map(said)).toEqual(["Just now", "1 minute ago", "59 minutes ago", "1 hour ago", "23 hours ago", "1 day ago", "6 days ago"])
  expect(said(10 * 24 * 60)).toMatch(/18/)
  expect(said(10 * 24 * 60)).not.toMatch(/2026/)
  expect(said(400 * 24 * 60)).toMatch(/2025/)
})
