// @vitest-environment node
// Which pieces a piece's page is swiped to (app/item/[id]/besideOrder.ts).
import { afterEach, describe, expect, test, vi } from "vitest"
import { inOrder } from "../app/item/[id]/besideOrder"

const piece = (_id: string, category: string, subcategory: string | undefined, createdAt: number, name?: string) => ({ _id, category, subcategory, createdAt, code: _id, name })
const closet = [
  piece("tee1", "SHIRTS", "T-SHIRTS", 1, "White tee"),
  piece("hoodie", "SHIRTS", "HOODIES", 2, "Grey hoodie"),
  piece("tee2", "SHIRTS", "T-SHIRTS", 3, "Navy tee"),
  piece("jeans", "PANTS", "LONG PANTS", 4, "Jeans"),
  piece("shoes", "SHOES", "SNEAKERS", 5, "Gazelle"),
]
const plain = { sort: "RECENTLY_ADDED", grouped: false } as const

describe("the pieces beside one", () => {
  test("are its tab's, in the closet's order", () => {
    expect(inOrder(closet, "hoodie", plain)).toEqual(["tee1", "hoodie", "tee2"])
    expect(inOrder(closet, "hoodie", { ...plain, sort: "NAME" })).toEqual(["hoodie", "tee2", "tee1"])
    // Grouped by type, one type's are together.
    const grouped = inOrder(closet, "hoodie", { ...plain, grouped: true })
    expect(Math.abs(grouped.indexOf("tee1") - grouped.indexOf("tee2"))).toBe(1)
    expect(inOrder(closet, "jeans", plain)).toEqual(["jeans"])
  })

  test("are only what the closet was filtered to, if it's one of those", () => {
    expect(inOrder(closet, "tee2", { ...plain, filter: { type: "T-SHIRTS", search: "" } })).toEqual(["tee1", "tee2"])
    expect(inOrder(closet, "tee2", { ...plain, filter: { type: null, search: "navy" } })).toEqual(["tee2"])
    expect(inOrder(closet, "hoodie", { ...plain, filter: { type: "T-SHIRTS", search: "" } })).toEqual(["tee1", "hoodie", "tee2"])
  })

  test("are the outfit's, opened from one, without any that's gone", () => {
    expect(inOrder(closet, "jeans", { ...plain, outfit: ["tee1", "jeans", "gone", "shoes"] })).toEqual(["tee1", "jeans", "shoes"])
    expect(inOrder(closet, "tee1", { ...plain, outfit: ["jeans"] })).toEqual(["tee1", "hoodie", "tee2"])
  })

  test("are none, until the closet's here", () => {
    expect(inOrder([], "tee1", plain)).toEqual(["tee1"])
  })
})

describe("the outfit a piece was opened from", () => {
  afterEach(() => {
    vi.unstubAllEnvs()
    vi.resetModules()
  })
  async function built(iphone: boolean) {
    vi.stubEnv("NEXT_PUBLIC_IPHONE_APP", iphone ? "1" : "")
    vi.resetModules()
    return (await import("../app/item/[id]/besideOrder")).outfitIn
  }

  test("is in the site's address, and the app's", async () => {
    const site = await built(false)
    expect(site("/outfits/k57abc")).toBe("k57abc")
    expect(site("/outfits/k57abc?from=%2Fprofile#x")).toBe("k57abc")
    for (const other of [null, "/", "/analytics?tab=SHIRTS", "/outfits", "/outfits/new?edit=k57abc", "/item/k57abc", "/profile#post-k57abc", "/outfits/%", "/outfits/a/b"]) expect(site(other)).toBeNull()
    const app = await built(true)
    expect(app("/outfits/one?id=k57abc")).toBe("k57abc")
    for (const other of ["/item?id=k57abc", "/outfits/one", "/u?id=ann", "/outfits/new?edit=1"]) expect(app(other)).toBeNull()
  })
})
