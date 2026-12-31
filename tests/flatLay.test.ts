// @vitest-environment node
// An outfit laid out flat (app/outfits/flatLay.ts): its pieces' photos placed
// as if worn, the rest beside, all on the board.
import { describe, expect, test } from "vitest"
import { arrangeFlatLay, pieceAt, turnsOf, type FlatLayPiece, type Placed, type PhotoShape } from "../app/outfits/flatLay"

const piece = (id: string, slot: string, subcategory: string, category = ""): FlatLayPiece => ({
  id,
  url: `/${id}.png`,
  slot,
  subcategory,
  category,
})
const shirt = piece("shirt", "SHIRT", "T-SHIRTS")
const longSleeve = piece("longSleeve", "LONG SLEEVE", "LONG SLEEVE")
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
      expect(at[id].left).toBeGreaterThanOrEqual(50)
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

  test("over a long sleeve, the shirt's worn and the long sleeve goes beside it, last of the layers", () => {
    const at = byId(arrangeFlatLay([shirt, longSleeve, pants, shoes, jacket, bag]))
    expect(at.shirt.role).toBe("top")
    for (const id of ["jacket", "longSleeve", "bag"]) expect(at[id].left).toBeGreaterThanOrEqual(45)
    expect(at.jacket.top).toBeLessThan(at.longSleeve.top)
    expect(at.longSleeve.top).toBeLessThan(at.bag.top)
    // On its own it's the outfit's shirt; without one over it any more, too.
    expect(byId(arrangeFlatLay([longSleeve, pants, shoes])).longSleeve.role).toBe("top")
  })

  test("everything stays on the board, however much there is", () => {
    const everything = [shirt, longSleeve, pants, shoes, hoodie, jacket, hat, bag, chain, glasses, scent, piece("belt", "ACCESSORY", "BELTS")]
    for (let n = 1; n <= everything.length; n++) {
      for (const p of arrangeFlatLay(everything.slice(0, n))) {
        expect(p.left).toBeGreaterThanOrEqual(-0.01)
        expect(p.top).toBeGreaterThanOrEqual(-0.01)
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
    const column = arrangeFlatLay([shirt, pants, shoes, scent, chain, bag, glasses]).filter((p) => p.left > 50)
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

  // How a measured garment comes out, as percentages of the board. Each
  // photo framed the standard way, its garment `aspect` wide to tall.
  const shaped = (p: FlatLayPiece, aspect: number): FlatLayPiece => ({
    ...p,
    bounds: { left: 0.12 / 1.24, top: 0.12 / 1.24, right: 1.12 / 1.24, bottom: 1.12 / 1.24, aspect },
  })
  const garment = (p: ReturnType<typeof arrangeFlatLay>[number]) => {
    const { left, top, width, height } = p.image!
    const margin = 0.12 / 1.24
    return { left: left + margin * width, right: left + (1 - margin) * width, top: top + margin * height, bottom: top + (1 - margin) * height }
  }
  const garments = (pieces: FlatLayPiece[]) =>
    Object.fromEntries(arrangeFlatLay(pieces).map((p) => [p.id, garment(p)]))
  const wide = (g: ReturnType<typeof garment>) => g.right - g.left
  const tall = (g: ReturnType<typeof garment>) => g.bottom - g.top

  const worn = [shaped(shirt, 1.24), shaped(hoodie, 0.86), shaped(jacket, 0.93), shaped(pants, 0.63), shaped(shoes, 2.05), shaped(hat, 1.05)]
  const things = [bag, piece("belt", "ACCESSORY", "BELTS"), chain, glasses, piece("ring", "ACCESSORY", "JEWELRY"), scent].map((p) => shaped(p, 1))

  test("accessories don't make the jacket and the shirt beside smaller", () => {
    const without = garments(worn)
    for (let n = 1; n <= things.length; n++) {
      const withThem = garments([...worn, ...things.slice(0, n)])
      for (const id of ["jacket", "shirt", "hoodie", "pants"]) {
        expect(wide(withThem[id])).toBeCloseTo(wide(without[id]), 5)
        expect(tall(withThem[id])).toBeCloseTo(tall(without[id]), 5)
      }
    }
  })

  test("the accessories are in two columns, from under the shirt, a fragrance last", () => {
    const at = garments([...worn, ...things])
    const [x1, x2] = [at.bag, at.belt].map((g) => (g.left + g.right) / 2)
    expect(x2 - x1).toBeGreaterThan(15)
    for (const [i, thing] of things.entries()) {
      expect((at[thing.id].left + at[thing.id].right) / 2).toBeCloseTo(i % 2 === 0 ? x1 : x2, 5)
      expect(at[thing.id].top).toBeGreaterThan(at.shirt.bottom)
      // The fragrance in the last row.
      expect(at[thing.id].top + at[thing.id].bottom).toBeLessThanOrEqual(at.scent.top + at.scent.bottom + 0.01)
    }
    // Two of them side by side; one on its own under the middle of the shirt.
    const three = garments([...worn, ...things.slice(0, 3)])
    expect((three.chain.left + three.chain.right) / 2).toBeCloseTo((three.shirt.left + three.shirt.right) / 2, 5)
    // With no layer to be under, a few are one column, as big as they'd be.
    const plain = arrangeFlatLay([shirt, pants, shoes, bag, chain, glasses]).filter((p) => p.left > 50)
    expect(new Set(plain.map((p) => middle(p).toFixed(3))).size).toBe(1)
  })

  test("a scarf's up by the neck, over everything else beside, and near a shirt's length", () => {
    const scarf = shaped(piece("scarf", "ACCESSORY", "SCARVES"), 0.35)
    const [tee, legs, feet] = [worn[0], worn[3], worn[4]]
    // On its own beside, or with a few things, level with the shirt's neck.
    for (const rest of [[], [things[5]], things.slice(0, 3)]) {
      const at = garments([tee, legs, feet, scarf, ...rest])
      expect(Math.abs(at.scarf.top - at.shirt.top)).toBeLessThan(6)
      expect(at.scarf.left).toBeGreaterThan(at.shirt.right)
      expect(tall(at.scarf) / tall(at.shirt)).toBeGreaterThan(0.8)
      expect(tall(at.scarf) / tall(at.shirt)).toBeLessThan(1.3)
      for (const thing of rest) expect(at[thing.id].top).toBeGreaterThan(at.scarf.bottom)
    }
    // Over a jacket and a shirt, neither made smaller for it.
    const without = garments(worn)
    for (const rest of [[], things.slice(0, 2), things]) {
      const at = garments([...worn, scarf, ...rest])
      expect(at.scarf.bottom).toBeLessThan(at.jacket.top)
      expect(at.scarf.top).toBeGreaterThanOrEqual(0)
      if (rest.length < 3) expect(tall(at.jacket)).toBeCloseTo(tall(without.jacket), 5)
      for (const thing of rest) expect(at[thing.id].top).toBeGreaterThan(at.shirt.bottom)
    }
  })

  test("a jacket's very slightly bigger than the hoodie under it, whatever shape its photo is", () => {
    const over = (a: ReturnType<typeof garment>, b: ReturnType<typeof garment>) => Math.sqrt((wide(a) * tall(a)) / (wide(b) * tall(b)))
    // Sleeves down or spread wide, the hoodie's and the jacket's.
    for (const [h, j] of [0.7, 0.86, 1, 1.2, 1.4].flatMap((h) => [0.7, 0.86, 0.93, 1.1, 1.3].map((j) => [h, j]))) {
      const at = garments([shaped(hoodie, h), shaped(jacket, j), ...worn.filter((p) => p !== worn[1] && p !== worn[2])])
      // But for one so narrow it'd be over a fifth taller than the hoodie.
      if (h / j <= 1.38) expect(over(at.jacket, at.hoodie)).toBeCloseTo(1.02, 5)
      expect(tall(at.jacket) / tall(at.hoodie)).toBeLessThanOrEqual(1.2001)
      // Not over the hoodie, and all on the board.
      expect(at.jacket.left).toBeGreaterThan(at.hoodie.right)
      for (const g of Object.values(at)) {
        expect(g.left).toBeGreaterThanOrEqual(0)
        expect(g.right).toBeLessThanOrEqual(100)
      }
    }
  })

  test("nothing's lost or off the board with as many accessories as an outfit can have", () => {
    const many = Array.from({ length: 20 }, (_, i) => shaped(piece(`thing${i}`, "ACCESSORY", ["JEWELRY", "BAGS", "BELTS"][i % 3]), 1))
    const placed = arrangeFlatLay([...worn, ...many])
    expect(placed).toHaveLength(worn.length + 1 + many.length)
    for (const g of placed.map(garment)) {
      expect(g.top).toBeGreaterThanOrEqual(0)
      expect(g.bottom).toBeLessThanOrEqual(100)
      expect(wide(g)).toBeGreaterThan(2)
    }
  })

  test("small things are on the same scale as what's worn: sunglasses under a third of the top", () => {
    for (const pieces of [[shirt, pants, shoes, jacket, glasses], [shirt, pants, glasses]]) {
      const at = byId(arrangeFlatLay(pieces))
      expect(at.glasses.width / at.shirt.width).toBeGreaterThan(0.25)
      expect(at.glasses.width / at.shirt.width).toBeLessThan(0.35)
    }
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

describe("which piece is tapped", () => {
  const BOARD = { width: 400, height: 500 }
  const placed = (id: string, more: Partial<Placed> = {}): Placed => ({ id, url: id, role: "top", left: 0, top: 0, width: 50, height: 40, z: 1, rotate: 0, position: "50% 50%", flip: false, ...more })
  // A photo that's the garment only where it says, and see-through elsewhere.
  const shape = (width: number, height: number, solid: (x: number, y: number) => boolean): PhotoShape => ({
    width,
    height,
    alpha: Uint8Array.from({ length: width * height }, (_, i) => (solid(i % width, Math.floor(i / width)) ? 255 : 0)),
  })
  const tap = (pieces: Placed[], shapes: Record<string, PhotoShape | null>, x: number, y: number) => pieceAt(pieces, (url) => shapes[url], x, y, BOARD)

  test("is the one on top there, and none where there's none", () => {
    const pieces = [placed("jacket", { z: 3 }), placed("shirt", { left: 25, z: 1 })]
    const shapes = { jacket: shape(100, 100, () => true), shirt: shape(100, 100, () => true) }
    expect(tap(pieces, shapes, 150, 100)).toBe("jacket")
    expect(tap(pieces, shapes, 250, 100)).toBe("shirt")
    expect(tap(pieces, shapes, 390, 490)).toBeNull()
  })

  test("goes by the garment, not the empty corner of a photo lying over it", () => {
    const pieces = [placed("jacket", { z: 3 }), placed("shirt", { z: 1 })]
    // The jacket's only the left half of its photo.
    const shapes = { jacket: shape(100, 100, (x) => x < 50), shirt: shape(100, 100, () => true) }
    expect(tap(pieces, shapes, 60, 100)).toBe("jacket")
    expect(tap(pieces, shapes, 150, 100)).toBe("shirt")
    // Mirrored, it's the right half.
    const turned = [placed("jacket", { z: 3, flip: true }), pieces[1]]
    expect(tap(turned, shapes, 60, 100)).toBe("shirt")
    expect(tap(turned, shapes, 150, 100)).toBe("jacket")
  })

  test("a thin one can be missed by a finger's width, but not over another", () => {
    const chain = placed("chain", { z: 5, left: 60, width: 20, height: 40 })
    const shapes = { chain: shape(100, 100, (x) => x >= 48 && x < 52), shirt: shape(100, 100, () => true) }
    // It's at 280, two pixels or so wide.
    expect(tap([chain], shapes, 280, 100)).toBe("chain")
    expect(tap([chain], shapes, 294, 100)).toBe("chain")
    expect(tap([chain], shapes, 330, 100)).toBeNull()
    expect(tap([chain, placed("shirt", { left: 60, width: 40 })], shapes, 294, 100)).toBe("shirt")
  })

  test("where a photo's fitted in its box, or drawn whole, and turned", () => {
    const wide = { bag: shape(200, 100, () => true) }
    // 200 x 200 on the board, the photo 200 x 100 along its bottom.
    const bag = placed("bag", { position: "50% 100%" })
    expect(tap([bag], wide, 100, 150)).toBe("bag")
    expect(tap([bag], wide, 100, 50)).toBeNull()
    expect(tap([{ ...bag, image: { left: 0, top: 0, width: 50, height: 20 } }], wide, 100, 50)).toBe("bag")
    // On its end, a quarter turn about its middle.
    const strap = { bag: shape(200, 200, (_, y) => y >= 90 && y < 110) }
    expect(tap([placed("bag")], strap, 20, 100)).toBe("bag")
    expect(tap([placed("bag", { rotate: 90 })], strap, 20, 100)).toBeNull()
    expect(tap([placed("bag", { rotate: 90 })], strap, 100, 20)).toBe("bag")
  })

  test("one whose photo can't be read is taken for its box, and two of a pair are the one", () => {
    expect(tap([placed("hat")], { hat: null }, 100, 100)).toBe("hat")
    const pair = arrangeFlatLay([shoes])
    expect(pair).toHaveLength(2)
    for (const one of pair) expect(tap(pair, {}, ((one.left + one.width / 2) / 100) * 400, ((one.top + one.height / 2) / 100) * 500)).toBe("shoes")
  })
})

describe("going through them one at a time", () => {
  const order = (pieces: FlatLayPiece[]) => [...turnsOf(arrangeFlatLay(pieces))].sort((a, b) => a[1] - b[1])

  test("down what's worn, then what's beside it", () => {
    const [hat, bag] = [piece("hat", "ACCESSORY", "HATS", "ACCESSORIES"), piece("bag", "ACCESSORY", "BAGS", "ACCESSORIES")]
    expect(order([bag, shoes, pants, hoodie, shirt, hat]).map(([id]) => id)).toEqual(["hat", "hoodie", "pants", "shoes", "shirt", "bag"])
  })

  test("a pair of shoes goes together, and none's left out", () => {
    expect(order([shirt, pants, shoes])).toEqual([
      ["shirt", 0],
      ["pants", 1],
      ["shoes", 2],
    ])
    expect(turnsOf([]).size).toBe(0)
  })
})
