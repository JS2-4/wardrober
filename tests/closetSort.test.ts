// @vitest-environment node
// The order the outfit builder offers pieces in (app/closetSort.ts).
import { expect, test } from "vitest"
import { mostWornFirst } from "../app/closetSort"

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
