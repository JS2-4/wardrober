// @vitest-environment node
// An outfit laid out flat (app/outfits/flatLay.ts): its pieces' photos placed
// as if worn, the rest beside, all on the board.
import { describe, expect, test } from "vitest"
import { arrangeFlatLay, type FlatLayPiece } from "../app/outfits/flatLay"

const piece = (id: string, slot: string, subcategory: string, category = ""): FlatLayPiece => ({
  id,
  url: `/${id}.png`,
  slot,
  subcategory,
  category,
})
const shirt = piece("shirt", "SHIRT", "T-SHIRTS")
const pants = piece("pants", "PANTS", "LONG PANTS")
const shorts = piece("shorts", "PANTS", "SHORTS")
const shoes = piece("shoes", "FOOTWEAR", "SNEAKERS")
const hoodie = piece("hoodie", "OUTERWEAR 1", "HOODIES")
const jacket = piece("jacket", "OUTERWEAR 2", "JACKETS")
const hat = piece("hat", "ACCESSORY", "HATS")
const bag = piece("bag", "ACCESSORY", "BAGS")
const chain = piece("chain", "ACCESSORY", "JEWELRY")
const glasses = piece("glasses", "ACCESSORY", "SUNGLASSES")
const scent = piece("scent", "ACCESSORY", "FRAGRANCES")

const byId = (placed: ReturnType<typeof arrangeFlatLay>) => Object.fromEntries(placed.map((p) => [p.id, p]))
const middle = (p: { left: number; width: number }) => p.left + p.width / 2

describe("laying an outfit out flat", () => {
  test("worn top to bottom: the hat over the top, the top over the pants, the shoes over the hems", () => {
    const at = byId(arrangeFlatLay([shirt, pants, shoes, hat]))
    expect(at.hat.top).toBeLessThan(at.shirt.top)
    expect(at.shirt.top).toBeLessThan(at.pants.top)
    expect(at.pants.top).toBeLessThan(at.shoes.top)
    // Each reaches into the next.
    expect(at.hat.top + at.hat.height).toBeGreaterThan(at.shirt.top)
    expect(at.shirt.top + at.shirt.height).toBeGreaterThan(at.pants.top)
    expect(at.pants.top + at.pants.height).toBeGreaterThan(at.shoes.top)
    // And over it.
    expect(at.hat.z).toBeGreaterThan(at.shirt.z)
    expect(at.shirt.z).toBeGreaterThan(at.pants.z)
    expect(at.shoes.z).toBeGreaterThan(at.pants.z)
    // Nothing beside, so down the middle.
    expect(middle(at.shirt)).toBeCloseTo(50)
    expect(middle(at.pants)).toBeCloseTo(50)
  })

  test("the hoodie's what's worn; the jacket over it and the shirt under it go beside, with the bag", () => {
    const placed = arrangeFlatLay([shirt, pants, shoes, hoodie, jacket, bag])
    const at = byId(placed)
    expect(at.hoodie.role).toBe("top")
    for (const id of ["jacket", "shirt", "bag"]) {
      expect(at[id].role).not.toBe("top")
      expect(at[id].left).toBeGreaterThan(55)
    }
    // The jacket first, then the shirt, then the bag, down the column.
    expect(at.jacket.top).toBeLessThan(at.shirt.top)
    expect(at.shirt.top).toBeLessThan(at.bag.top)
    // The worn column moves over for them.
    expect(middle(at.hoodie)).toBeLessThan(45)
  })

  test("with no hoodie, the shirt's worn and the jacket goes beside it", () => {
    const at = byId(arrangeFlatLay([shirt, pants, shoes, jacket]))
    expect(at.shirt.role).toBe("top")
    expect(at.jacket.role).toBe("layer")
  })

  test("everything stays on the board, however much there is", () => {
    const everything = [shirt, pants, shoes, hoodie, jacket, hat, bag, chain, glasses, scent, piece("belt", "ACCESSORY", "BELTS")]
    for (let n = 1; n <= everything.length; n++) {
      for (const p of arrangeFlatLay(everything.slice(0, n))) {
        expect(p.left).toBeGreaterThanOrEqual(0)
        expect(p.top).toBeGreaterThanOrEqual(0)
        expect(p.left + p.width).toBeLessThanOrEqual(100.01)
        expect(p.top + p.height).toBeLessThanOrEqual(100.01)
      }
    }
    // Every piece, and the shoes twice, as a pair.
    expect(arrangeFlatLay(everything)).toHaveLength(everything.length + 1)
  })

  test("the top and the pants a little apart: their photos' margins more than their overlap", () => {
    for (const top of [shirt, hoodie]) {
      const at = byId(arrangeFlatLay([top, pants, shoes]))
      const margin = 0.12 / 1.24 // each side of a photo, as a share of it
      const hem = at[top.id].top + at[top.id].height * (1 - margin)
      const waist = at.pants.top + at.pants.height * margin
      expect(waist - hem).toBeGreaterThan(1)
      expect(waist - hem).toBeLessThan(6)
    }
  })

  test("a pair of shoes from the one photo: the far one up, to the right, behind and darker", () => {
    const flipped = { ...shoes, flip: true }
    const pair = arrangeFlatLay([shirt, pants, flipped]).filter((p) => p.role === "shoes")
    expect(pair).toHaveLength(2)
    const [far, near] = pair
    expect(far.behind).toBe(true)
    expect(near.behind).toBeUndefined()
    expect(far.left).toBeGreaterThan(near.left)
    expect(far.top).toBeLessThan(near.top)
    expect(far.z).toBeLessThan(near.z)
    // Both pointing the way the closet shows them.
    expect(pair.every((p) => p.flip && p.url === "/shoes.png")).toBe(true)
  })

  test("a fragrance goes at the very bottom of the column beside", () => {
    const column = arrangeFlatLay([shirt, pants, shoes, scent, chain, bag, glasses]).filter((p) => p.left > 55)
    expect(column.sort((a, b) => a.top - b.top).map((p) => p.id)).toEqual(["bag", "chain", "glasses", "scent"])
  })

  test("shorts sit higher than long pants would, with the shoes below them", () => {
    const long = byId(arrangeFlatLay([shirt, pants, shoes]))
    const short = byId(arrangeFlatLay([shirt, shorts, shoes]))
    expect(short.shorts.height).toBeLessThan(long.pants.height)
    expect(short.shoes.top).toBeGreaterThanOrEqual(short.shorts.top + short.shorts.height)
  })

  test("only accessories: laid out in the middle, nothing to wear them on", () => {
    const placed = arrangeFlatLay([chain, glasses])
    expect(placed).toHaveLength(2)
    for (const p of placed) expect(middle(p)).toBeCloseTo(50)
  })

  test("nothing with a photo, nothing laid out", () => {
    expect(arrangeFlatLay([])).toEqual([])
  })

  test("each beside the rest at its own size: a jacket three quarters of the top, sunglasses under a third", () => {
    const at = byId(arrangeFlatLay([shirt, pants, shoes, jacket, glasses]))
    expect(at.jacket.width / at.shirt.width).toBeGreaterThan(0.68)
    expect(at.jacket.width / at.shirt.width).toBeLessThan(0.8)
    expect(at.glasses.width / at.shirt.width).toBeGreaterThan(0.25)
    expect(at.glasses.width / at.shirt.width).toBeLessThan(0.35)
    // With only small things beside, they aren't blown up past the worn
    // column's scale either.
    const small = byId(arrangeFlatLay([shirt, pants, glasses]))
    expect(small.glasses.width / small.shirt.width).toBeLessThan(0.35)
    // A jacket beside doesn't shrink the outfit much: the top's box at
    // least 90% of the board's worn width it would have anyway.
    expect(at.shirt.width).toBeGreaterThan(0.9 * 60 * 0.975)
  })

  test("a photo with a wide margin is drawn as if framed the standard way", () => {
    // Its garment in the middle 40% of the photo, where a standard photo's
    // is in the middle 80.6%.
    const roomy = { ...jacket, bounds: { left: 0.3, top: 0.3, right: 0.7, bottom: 0.7, aspect: 1 } }
    const standard = { ...jacket, bounds: { left: 0.12 / 1.24, top: 0.12 / 1.24, right: 1.12 / 1.24, bottom: 1.12 / 1.24, aspect: 1 } }
    const a = byId(arrangeFlatLay([shirt, pants, roomy])).jacket
    const b = byId(arrangeFlatLay([shirt, pants, standard])).jacket
    // The same box for both, and their garments drawn the same size and place.
    expect(a.left).toBeCloseTo(b.left)
    expect(a.width).toBeCloseTo(b.width)
    const garment = (p: typeof a, bounds: { left: number; right: number; top: number; bottom: number }) => ({
      left: p.image!.left + bounds.left * p.image!.width,
      width: (bounds.right - bounds.left) * p.image!.width,
      top: p.image!.top + bounds.top * p.image!.height,
      height: (bounds.bottom - bounds.top) * p.image!.height,
    })
    const ga = garment(a, roomy.bounds)
    const gb = garment(b, standard.bounds)
    for (const key of ["left", "width", "top", "height"] as const) expect(ga[key]).toBeCloseTo(gb[key], 5)
    // The roomy photo itself is drawn bigger, its margin reaching past the box.
    expect(a.image!.width).toBeGreaterThan(a.width)
    // A standard photo is drawn just as it would be fitted: square, as big
    // as its box allows (percentages of a 4:5 board, so a height is 1.25
    // times the same length as a width).
    expect(b.image!.width).toBeCloseTo(Math.min(b.width, b.height * 1.25), 5)
    // Unmeasured, it's fitted into the box as before.
    expect(byId(arrangeFlatLay([shirt, pants, jacket])).jacket.image).toBeUndefined()
  })
})
