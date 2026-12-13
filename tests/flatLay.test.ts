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
    expect(arrangeFlatLay(everything)).toHaveLength(everything.length)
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
})
