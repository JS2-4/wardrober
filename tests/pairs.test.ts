// @vitest-environment node
// What a piece goes with, from the closet (app/item/[id]/pairs.ts).
import { expect, test } from "vitest"
import { pairsFor } from "../app/item/[id]/pairs"

const piece = (_id: string, category: string, colors: string[], subcategory?: string) => ({ _id, category, subcategory, colors: colors.map((name) => ({ name })) })

test("other kinds of piece in its colors, the strongest first, and one of each kind before a second", () => {
  const shirt = { _id: "shirt", category: "SHIRTS", complementaryColors: [{ name: "BLACK", tier: "EXCELLENT" }, { name: "Gray", tier: "GOOD" }] }
  const closet = [
    piece("another shirt", "SHIRTS", ["BLACK"]),
    piece("gray shoes", "SHOES", ["GRAY"]),
    piece("black jeans", "PANTS", ["BLACK"]),
    piece("black trousers", "PANTS", ["BLUE", "BLACK"]),
    piece("red bag", "ACCESSORIES", ["RED"]),
    piece("scent", "ACCESSORIES", ["BLACK"], "FRAGRANCES"),
  ]
  expect(pairsFor(shirt, closet).map((one) => one._id)).toEqual(["black jeans", "gray shoes", "black trousers"])
  expect(pairsFor(null, closet)).toEqual([])
  expect(pairsFor({ _id: "new", category: "SHIRTS" }, closet)).toEqual([])
})
