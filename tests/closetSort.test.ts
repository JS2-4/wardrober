// @vitest-environment node
// The order the closet shows its pieces in, and the outfit builder
// (app/closetSort.ts).
import { expect, test } from "vitest"
import { byType, inTab, mostWornFirst } from "../app/closetSort"

const piece = (id: string, category: string, subcategory: string | undefined, timesWorn: number | undefined, createdAt: number) => ({ id, category, subcategory, timesWorn, createdAt })

test("by type, then the most worn, then the newest", () => {
  const closet = [
    piece("old shorts", "PANTS", "SHORTS", 9, 1),
    piece("no type", "PANTS", undefined, 50, 2),
    piece("old jeans", "PANTS", "LONG PANTS", 2, 3),
    piece("new jeans", "PANTS", "LONG PANTS", 2, 8),
    piece("never worn, new", "PANTS", "LONG PANTS", 0, 9),
    piece("never worn, old", "PANTS", "LONG PANTS", undefined, 4),
    piece("favourite", "PANTS", "LONG PANTS", 12, 5),
    piece("skirt", "PANTS", "OTHER", 1, 6),
  ]
  expect([...closet].sort(mostWornFirst).map(({ id }) => id)).toEqual([
    "favourite",
    "new jeans",
    "old jeans",
    "never worn, new",
    "never worn, old",
    "old shorts",
    "skirt",
    "no type",
  ])
})

test("a tab of the closet: its own pieces, filtered, searched for and sorted", () => {
  const shirt = (_id: string, createdAt: number, more: { name?: string; subcategory?: string; favorite?: boolean; tone?: number } = {}) => ({ _id, category: "SHIRTS", code: _id, createdAt, ...more })
  const closet = [
    shirt("c", 3, { name: "Alpine tee", subcategory: "T-SHIRTS" }),
    shirt("a", 1, { name: "zip hoodie", subcategory: "HOODIES", favorite: true }),
    shirt("b", 2, { name: "Boxy tee", subcategory: "T-SHIRTS", tone: 0.9 }),
    { ...shirt("x", 0), category: "PANTS" },
  ]
  const ids = (...args: [Parameters<typeof inTab>[2], (string | null)?, string?]) => inTab(closet, "SHIRTS", ...args).map((piece) => piece._id).join("")
  expect(ids("RECENTLY_ADDED")).toBe("abc")
  expect(ids("NAME")).toBe("cba")
  expect(ids("FAVORITES")).toBe("abc")
  expect(ids("COLOR")).toBe("bac")
  expect(ids("NAME", "T-SHIRTS")).toBe("cb")
  expect(ids("RECENTLY_ADDED", null, " TEE ")).toBe("bc")
  // Grouped, the types are in the filter's order, and each stays sorted.
  expect(inTab(closet, "SHIRTS", "NAME").sort(byType("SHIRTS")).map((piece) => piece._id).at(-1)).toBe("a")
  expect(closet.map((piece) => piece._id).join("")).toBe("cabx")
})
