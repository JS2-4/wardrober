// @vitest-environment node
// Repairs to the background-removal model's cut-out (app/matte.ts), and the
// backdrop a cut-out is cleaned up on (chooseBackdrop in app/photoMath.ts),
// on small made-up photos: a dark "shoe" on a light backdrop, as the
// photos where the model went wrong were.
import { describe, expect, test } from "vitest"
import { clearSlivers, cutOutCleanly, fillGaps, gapRuleFor, softenEdges, type Pixels } from "../app/matte"
import { chooseBackdrop, firmAlpha } from "../app/photoMath"

type RGB = [number, number, number]
const W = 60
const H = 40
const BACKDROP: RGB = [215, 216, 210]
const SHOE: RGB = [25, 25, 25]

const inShoe = (x: number, y: number) => x >= 10 && x < 50 && y >= 10 && y < 30
const inStripe = (x: number, y: number) => x >= 25 && x < 31 && y >= 13 && y < 27

// The photo: the backdrop with a little grain, the shoe, and a stripe of
// `stripe` across the middle of it.
function photo(stripe: RGB): Pixels {
  const data = new Uint8ClampedArray(W * H * 4)
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const grain = (x + y) % 2 === 0 ? 2 : -2
      const [r, g, b] = inStripe(x, y) ? stripe : inShoe(x, y) ? SHOE : BACKDROP.map((c) => c + grain)
      data.set([r, g, b, 255], (y * W + x) * 4)
    }
  }
  return { data, width: W, height: H }
}

// The model's cut-out of it: the shoe kept, the backdrop gone, and the stripe
// cut out as if it were backdrop showing through. Like the model, a pixel
// that's gone has no colour left.
function cutOf(original: Pixels, cutAlso: (x: number, y: number) => boolean = () => false): Pixels {
  const data = new Uint8ClampedArray(original.data.length)
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 4
      if (!inShoe(x, y) || inStripe(x, y) || cutAlso(x, y)) continue
      data.set([original.data[i], original.data[i + 1], original.data[i + 2], 254], i)
    }
  }
  return { data, width: W, height: H }
}

const at = (p: Pixels, x: number, y: number) => Array.from(p.data.subarray((y * W + x) * 4, (y * W + x) * 4 + 4))

describe("a product photo, cut out", () => {
  const picture = photo([200, 202, 205])
  test("is all right with its backdrop gone and the piece there, a little missing or not", () => {
    expect(cutOutCleanly(cutOf(picture), picture)).toBe(true)
    expect(cutOutCleanly(cutOf(picture, (x) => x < 16), picture)).toBe(true)
  })
  test("isn't with half the piece gone, nothing there, or the backdrop still behind it", () => {
    expect(cutOutCleanly(cutOf(picture, (x) => x < 34), picture)).toBe(false)
    expect(cutOutCleanly(cutOf(picture, () => true), picture)).toBe(false)
    expect(cutOutCleanly(picture, picture)).toBe(false)
  })
  test("of a white piece on white is only held to being there", () => {
    const white: Pixels = { data: new Uint8ClampedArray(W * H * 4).fill(250), width: W, height: H }
    expect(cutOutCleanly(cutOf(white), white)).toBe(true)
    expect(cutOutCleanly(cutOf(white, () => true), white)).toBe(false)
  })
})

describe("gaps the model cut inside a piece", () => {
  test("are put back from the photo when they aren't the backdrop's colour", () => {
    const original = photo([200, 202, 205])
    const cut = cutOf(original)
    expect(fillGaps(cut, original, "solid")).toEqual({ filled: 1, left: 0 })
    expect(at(cut, 27, 20)).toEqual([200, 202, 205, 255])
    // The shoe around it is as it was.
    expect(at(cut, 15, 20)).toEqual([25, 25, 25, 254])
  })

  test("stay cut when they show the backdrop, like the inside of a loop", () => {
    const original = photo(BACKDROP)
    const cut = cutOf(original)
    expect(fillGaps(cut, original, "solid")).toEqual({ filled: 0, left: 1 })
    expect(at(cut, 27, 20)[3]).toBe(0)
  })

  test("take a clear difference to be put back on a piece that can have real gaps", () => {
    // A shade off the backdrop: part of a shoe, but on a belt it could be the
    // backdrop in the belt's shadow.
    const shade: RGB = [195, 196, 192]
    const forShoe = photo(shade)
    const shoeCut = cutOf(forShoe)
    expect(fillGaps(shoeCut, forShoe, "solid").filled).toBe(1)
    const forBelt = photo(shade)
    const beltCut = cutOf(forBelt)
    expect(fillGaps(beltCut, forBelt, "open")).toEqual({ filled: 0, left: 1 })
    // A clearly different colour goes back on either.
    const black = photo([0, 0, 0])
    const blackCut = cutOf(black)
    expect(fillGaps(blackCut, black, "open").filled).toBe(1)
  })

  test("that open onto the backdrop around the piece aren't gaps", () => {
    const original = photo([200, 202, 205])
    // The stripe's cut runs out to the shoe's top edge.
    const cut = cutOf(original, (x, y) => x >= 25 && x < 31 && y < 13)
    expect(fillGaps(cut, original, "solid")).toEqual({ filled: 0, left: 0 })
    expect(at(cut, 27, 20)[3]).toBe(0)
  })

  test("are put back with the soft rim the model left around them", () => {
    const original = photo([200, 202, 205])
    const cut = cutOf(original)
    // A soft pixel at the edge of the cut stripe.
    cut.data.set([30, 30, 30, 150], (20 * W + 24) * 4)
    fillGaps(cut, original, "solid")
    expect(at(cut, 24, 20)).toEqual([25, 25, 25, 255])
  })

  test("are taken readily on most pieces, and only when clear on ones with straps, loops or frames", () => {
    expect(gapRuleFor("SHOES", "SNEAKERS")).toBe("solid")
    expect(gapRuleFor("SHIRTS", "T-SHIRTS")).toBe("solid")
    expect(gapRuleFor("OUTERWEAR", "JACKETS")).toBe("solid")
    expect(gapRuleFor("ACCESSORIES", "HATS")).toBe("solid")
    expect(gapRuleFor("SHOES", "SANDALS")).toBe("open")
    expect(gapRuleFor("ACCESSORIES", "BELTS")).toBe("open")
    expect(gapRuleFor("ACCESSORIES", "JEWELRY")).toBe("open")
    expect(gapRuleFor(undefined, undefined)).toBe("open")
  })
})

describe("the backdrop left between a belt's two turns", () => {
  // A dark belt, 200 by 100, on a plain backdrop, with whatever's put on it.
  type Box = { x: number; y: number; w: number; h: number; is: RGB }
  const [w, h] = [260, 160]
  const LEATHER: RGB = [30, 28, 32]
  function belt(boxes: Box[], backdrop: RGB = [255, 255, 255]): { cut: Pixels; photo: Pixels } {
    const data = new Uint8ClampedArray(w * h * 4)
    const cut = new Uint8ClampedArray(w * h * 4)
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const on = x >= 30 && x < 230 && y >= 30 && y < 130
        const box = boxes.filter((one) => x >= one.x && x < one.x + one.w && y >= one.y && y < one.y + one.h).at(-1)
        const colour = on ? (box?.is ?? LEATHER) : backdrop
        data.set([...colour, 255], (y * w + x) * 4)
        if (on) cut.set([...colour, 255], (y * w + x) * 4)
      }
    }
    return { cut: { data: cut, width: w, height: h }, photo: { data, width: w, height: h } }
  }
  const pixel = (p: Pixels, x: number, y: number) => Array.from(p.data.subarray((y * w + x) * 4, (y * w + x) * 4 + 4))
  const WHITE: RGB = [252, 252, 252]

  test("is shaded in where it's thin, and cut where there's any width to it", () => {
    const { cut, photo } = belt([{ x: 60, y: 94, w: 30, h: 2, is: WHITE }, { x: 150, y: 90, w: 40, h: 6, is: WHITE }])
    expect(clearSlivers(cut, photo)).toBe(2)
    expect(pixel(cut, 70, 94)).toEqual([...LEATHER, 255])
    expect(pixel(cut, 170, 93)[3]).toBe(0)
    // And only that.
    expect(pixel(cut, 170, 80)).toEqual([...LEATHER, 255])
  })

  test("is followed to where it narrows, and not into the buckle", () => {
    const STEEL: RGB = [170, 170, 170]
    const { cut, photo } = belt([{ x: 100, y: 40, w: 40, h: 60, is: STEEL }, { x: 70, y: 94, w: 30, h: 2, is: WHITE }, { x: 66, y: 94, w: 4, h: 1, is: [160, 160, 160] }])
    expect(clearSlivers(cut, photo)).toBe(1)
    expect(pixel(cut, 67, 94)).toEqual([...LEATHER, 255])
    expect(pixel(cut, 120, 94)).toEqual([...STEEL, 255])
  })

  test("isn't taken for the belt's own white: stitches, letters, a buckle, a stripe, a pattern, or the shine at the top of the buckle", () => {
    const left = (boxes: Box[], backdrop?: RGB) => {
      const { cut, photo } = belt(boxes, backdrop)
      const before = cut.data.slice()
      expect(clearSlivers(cut, photo)).toBe(0)
      expect(cut.data).toEqual(before)
    }
    left([{ x: 60, y: 94, w: 3, h: 1, is: WHITE }])
    left([{ x: 60, y: 86, w: 10, h: 10, is: WHITE }])
    left([{ x: 90, y: 70, w: 70, h: 32, is: WHITE }])
    left([{ x: 40, y: 94, w: 180, h: 3, is: WHITE }])
    left(Array.from({ length: 9 }, (_, i) => ({ x: 36 + i * 20, y: 94, w: 12, h: 4, is: WHITE })))
    left([{ x: 100, y: 44, w: 50, h: 2, is: WHITE }])
    // Nor on a grey backdrop, which a metal buckle can be the colour of.
    left([{ x: 60, y: 94, w: 30, h: 3, is: [140, 140, 140] }], [140, 140, 140])
  })
})

describe("the edge of a cut-out", () => {
  // A dark square on nothing, 20 by 20, with the model's soft edge around it.
  function square(edge: (x: number, y: number) => [RGB, number] | null): Pixels {
    const size = 40
    const data = new Uint8ClampedArray(size * size * 4)
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const inside = x >= 10 && x < 30 && y >= 10 && y < 30
        const soft = edge(x, y)
        if (soft) data.set([...soft[0], soft[1]], (y * size + x) * 4)
        else if (inside) data.set([20, 20, 20, 250], (y * size + x) * 4)
      }
    }
    return { data, width: size, height: size }
  }
  const pixel = (p: Pixels, x: number, y: number) => Array.from(p.data.subarray((y * p.width + x) * 4, (y * p.width + x) * 4 + 4))

  test("is a short ramp: faint pixels go, nearly solid ones are solid", () => {
    const cut = square((x, y) => (y === 20 && x === 9 ? [[20, 20, 20], 150] : y === 20 && x === 8 ? [[20, 20, 20], 30] : null))
    softenEdges(cut)
    expect(pixel(cut, 20, 20)[3]).toBe(255)
    expect(pixel(cut, 8, 20)[3]).toBe(0)
    const soft = pixel(cut, 9, 20)[3]
    expect(soft).toBeGreaterThan(0)
    expect(soft).toBeLessThan(255)
  })

  test("takes the piece's colour, not the backdrop's, so there's no light fringe", () => {
    // The backdrop's white in a soft pixel and in the outermost solid one.
    const white: RGB = [250, 250, 250]
    const cut = square((x, y) => (y === 20 && x === 9 ? [white, 150] : y === 20 && x === 10 ? [white, 240] : null))
    softenEdges(cut)
    expect(pixel(cut, 9, 20).slice(0, 3)).toEqual([20, 20, 20])
    expect(pixel(cut, 10, 20)).toEqual([20, 20, 20, 255])
  })

  test("doesn't reach inside the piece: an unsure patch there is solid, in its own colour", () => {
    const cut = square((x, y) => (x >= 18 && x < 22 && y >= 18 && y < 22 ? [[200, 30, 30], 150] : null))
    softenEdges(cut)
    expect(pixel(cut, 20, 20)).toEqual([200, 30, 30, 255])
  })

  test("counts the photo's own edge as an edge, for a piece that runs off it", () => {
    const size = 40
    const data = new Uint8ClampedArray(size * size * 4)
    for (let y = 0; y < 20; y++) for (let x = 10; x < 30; x++) data.set([20, 20, 20, y === 0 ? 150 : 250], (y * size + x) * 4)
    const cut = { data, width: size, height: size }
    softenEdges(cut)
    expect(cut.data[(0 * size + 20) * 4 + 3]).toBeLessThan(255)
  })
})

describe("the backdrop a cut-out is cleaned up on", () => {
  // A cut-out made of the given colours, in the given shares of 100 pixels,
  // with some see-through pixels that don't count.
  function piece(...parts: [RGB, number][]): Uint8ClampedArray {
    const pixels: number[] = []
    for (const [colour, share] of parts) for (let i = 0; i < share; i++) pixels.push(...colour, 255)
    for (let i = 0; i < 50; i++) pixels.push(255, 255, 255, 0)
    return new Uint8ClampedArray(pixels)
  }

  test("is grey for a white sneaker with black stripes and a gum sole, which averages out darker", () => {
    expect(chooseBackdrop(piece([[245, 245, 245], 55], [[20, 20, 20], 30], [[200, 150, 90], 15]))).toBe("GREY")
  })

  test("is grey for a white tee, and white for a black jacket with a small white logo", () => {
    expect(chooseBackdrop(piece([[240, 240, 238], 100]))).toBe("GREY")
    expect(chooseBackdrop(piece([[15, 15, 15], 99], [[250, 250, 250], 1]))).toBe("WHITE")
  })

  test("is white for a mid-grey piece, which would vanish on the grey", () => {
    expect(chooseBackdrop(piece([[140, 140, 140], 100]))).toBe("WHITE")
  })
})

// What the AI clean-up is sent (makeAiInput in app/photoProcessing.worker.ts):
// see-through edges firmed up, so a wide soft edge isn't read as a stripe.
describe("firming up see-through edges for the AI", () => {
  const alphas = (...values: number[]) => {
    const rgba = new Uint8ClampedArray(values.length * 4)
    values.forEach((alpha, i) => rgba.set([20, 20, 20, alpha], i * 4))
    return rgba
  }
  const after = (rgba: Uint8ClampedArray) => Array.from(rgba.filter((_, i) => i % 4 === 3))

  test("mostly there is fully there, barely there is gone, a thin ramp between", () => {
    const rgba = alphas(0, 20, 32, 56, 80, 128, 200, 255)
    firmAlpha(rgba)
    expect(after(rgba)).toEqual([0, 0, 0, 128, 255, 255, 255, 255])
  })

  test("leaves the colour alone", () => {
    const rgba = alphas(100)
    firmAlpha(rgba)
    expect(Array.from(rgba)).toEqual([20, 20, 20, 255])
  })
})
