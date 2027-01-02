// The outfits page's sorting and search, and the COLLECTIONS tab's side tabs
// (app/outfits/collections.ts).
import { describe, expect, test } from "vitest"
import { collectionTabs, foundOutfits, SORTS, sortOutfits, styleName } from "../app/outfits/collections"

describe("the COLLECTIONS side tabs", () => {
  test("a tab per style, biggest first, those not rated yet last, then your own in the order made", () => {
    const outfits = [
      { _id: "a", kind: "casual" },
      { _id: "b", kind: "streetwear" },
      { _id: "c" },
      { _id: "d", kind: "streetwear" },
      { _id: "e", kind: "avant-garde" },
    ]
    const tabs = collectionTabs(outfits, [
      { _id: "x", name: "Weekend", outfitIds: ["a", "c"] },
      { _id: "y", name: "Work", outfitIds: [] },
    ])
    expect(tabs.map((t) => [t.name, t.outfitIds.join(""), t.mine ?? null])).toEqual([
      ["Streetwear", "bd", null],
      ["Avant-garde", "e", null],
      ["Casual", "a", null],
      ["Not rated yet", "c", null],
      ["Weekend", "ac", "x"],
      ["Work", "", "y"],
    ])
    expect(new Set(tabs.map((t) => t.key)).size).toBe(tabs.length)
    // With AI off, there's no rating to wait for.
    expect(collectionTabs(outfits, [], "No style yet").at(-1)?.name).toBe("No style yet")
  })

  test("a style's name, as a tab shows it", () => {
    expect(styleName("streetwear")).toBe("Streetwear")
    expect(styleName("")).toBe("Not rated yet")
  })

  test("sorted newest, oldest, by name, favorite, rating or wear; what has none goes last", () => {
    const list = [
      { id: "a", createdAt: 1, name: "Zed", rating: 6, timesWorn: 2, favorite: true },
      { id: "b", createdAt: 3, rating: 9 },
      { id: "c", createdAt: 2, name: "Alpha", timesWorn: 5 },
    ]
    const order = (sort: Parameters<typeof sortOutfits>[1]) => sortOutfits(list, sort).map((o) => o.id).join("")
    expect(order("newest")).toBe("bca")
    expect(order("oldest")).toBe("acb")
    expect(order("name")).toBe("cab")
    expect(order("favorites")).toBe("abc")
    expect(order("rating")).toBe("bac")
    expect(order("worn")).toBe("cab")
    // A new list; the one given is left as it was.
    expect(list.map((o) => o.id).join("")).toBe("abc")
  })

  test("ALL OUTFITS is sorted by when it was added, name, or favorites", () => {
    expect(SORTS.map(({ label }) => label)).toEqual(["RECENTLY ADDED", "NAME", "FAVORITES"])
  })

  test("searched for by their own names and their pieces', every word of it", () => {
    const list = [
      { id: "a", name: "Olive utility runner", pieces: [{ name: "Navy tee" }, { name: "Cargo pants" }] },
      { id: "b", name: "Friday", pieces: [{ name: "White tee" }, {}] },
      { id: "c", pieces: [] },
      { id: "d" },
    ]
    const found = (search: string) => foundOutfits(list, search).map((o) => o.id).join("")
    expect(found("")).toBe("abcd")
    expect(found("  ")).toBe("abcd")
    expect(found("TEE")).toBe("ab")
    expect(found("runner navy")).toBe("a")
    expect(found("friday navy")).toBe("")
    expect(found("undefined")).toBe("")
  })
})
