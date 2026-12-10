// @vitest-environment node
// The server's picture handling for outfit looks (convex/lookImages.ts):
// reading every kind of PNG, cropping cut-outs to the piece, laying pieces
// out under 512px, and the builder's drawing it's all posed on.
import { readFileSync } from "node:fs"
import { describe, expect, test } from "vitest"
import {
  contentBox,
  cutout,
  decodePng,
  encodePng,
  layOut,
  MAX_SIDE,
  outfitModelSketch,
  shrinkOnWhite,
} from "../convex/lookImages"
import { OUTFIT_MODEL_LAYERS } from "../convex/outfitModel"

const fixture = (name: string) => new Uint8Array(readFileSync(`tests/fixtures/${name}`))

describe("reading PNGs", () => {
  // Made with Pillow, which also decoded them for the expected pixels.
  const expected: Record<string, number[]> = JSON.parse(readFileSync("tests/fixtures/codec-expected.json", "utf8"))

  test.each(Object.keys(expected))("%s comes out pixel for pixel", (name) => {
    const image = decodePng(fixture(`codec-${name}.png`))
    expect([image.width, image.height]).toEqual([37, 23])
    expect(Array.from(image.data)).toEqual(expected[name])
  })

  test("what a browser's canvas writes, which is every photo in the closet", () => {
    const tee = decodePng(fixture("tee.png"))
    expect([tee.width, tee.height]).toEqual([1400, 1300])
    // The corner is the transparent margin; the middle is the shirt.
    expect(tee.data[3]).toBe(0)
    const middle = (650 * tee.width + 700) * 4
    expect(Array.from(tee.data.slice(middle, middle + 4))).toEqual([29, 31, 36, 255])
  })

  test("what it writes reads back the same", () => {
    const image = { width: 5, height: 3, data: new Uint8Array(45).map((_, i) => (i * 37) % 256) }
    const back = decodePng(encodePng(image))
    expect([back.width, back.height]).toEqual([5, 3])
    for (let i = 0; i < 15; i++) {
      expect(Array.from(back.data.slice(i * 4, i * 4 + 4))).toEqual([...image.data.slice(i * 3, i * 3 + 3), 255])
    }
  })

  test("anything else is turned away with a reason", () => {
    expect(() => decodePng(new Uint8Array([1, 2, 3]))).toThrow("isn't a PNG")
    const cut = fixture("tee.png").slice(0, 2000)
    expect(() => decodePng(cut)).toThrow()
  })
})

describe("cut-outs", () => {
  test("are cropped to the piece, leaving the transparent margin behind", () => {
    const box = contentBox(decodePng(fixture("tee.png")))!
    // The test shirt was drawn into the middle 1/1.24 of its canvas.
    expect(box.width / 1400).toBeCloseTo(1 / 1.24, 1)
    expect(box.height / 1300).toBeCloseTo(1 / 1.24, 1)
    expect(cutout(fixture("tee.png"))!.box).toEqual(box)
  })

  test("a cut-out with nothing in it has nothing to show", () => {
    const empty = encodePng({ width: 4, height: 4, data: new Uint8Array(48).fill(255) })
    // An RGB picture is all opaque, so it's all piece.
    expect(cutout(empty)!.box).toEqual({ x: 0, y: 0, width: 4, height: 4 })
    expect(contentBox({ width: 2, height: 2, data: new Uint8Array(16) })).toBeNull()
  })

  test("go onto white, transparent parts and all, and shrink by averaging", () => {
    // Half black and opaque, half fully transparent.
    const data = new Uint8Array(4 * 4 * 4)
    for (let i = 0; i < 16; i++) data.set(i % 4 < 2 ? [0, 0, 0, 255] : [0, 0, 0, 0], i * 4)
    const small = shrinkOnWhite({ width: 4, height: 4, data }, { x: 0, y: 0, width: 4, height: 4 }, 2, 2)
    expect(Array.from(small.data)).toEqual([0, 0, 0, 255, 255, 255, 0, 0, 0, 255, 255, 255])
    const grey = shrinkOnWhite({ width: 4, height: 4, data }, { x: 0, y: 0, width: 4, height: 4 }, 1, 1)
    expect(Array.from(grey.data)).toEqual([128, 128, 128])
  })
})

describe("laying pieces out", () => {
  const pieces = Object.fromEntries(
    ["tee", "jeans", "shoes", "hat", "chain", "bag"].map((name) => [name, cutout(fixture(`${name}.png`))!])
  )

  test.each([
    ["one piece", ["tee"], [""]],
    ["two tops", ["tee", "tee"], ["at the top", "at the bottom"]],
    ["three tops, in a square", ["tee", "tee", "tee"], ["top left", "top right", "bottom left"]],
    ["footwear and a hat", ["shoes", "hat"], ["at the top", "at the bottom"]],
    ["footwear and three accessories", ["shoes", "hat", "chain", "bag"], ["top left", "top right", "bottom left", "bottom right"]],
  ])("%s fit under 512px, each placed in words", (_, names, positions) => {
    const laid = layOut(names.map((name) => pieces[name]))
    expect(laid.image.width).toBeLessThanOrEqual(MAX_SIDE)
    expect(laid.image.height).toBeLessThanOrEqual(MAX_SIDE)
    expect(laid.positions).toEqual(positions)
  })

  test("fill the picture one way or the other", () => {
    for (const set of [["tee"], ["jeans"], ["tee", "tee", "tee"], ["shoes", "hat", "chain", "bag"]]) {
      const { image } = layOut(set.map((name) => pieces[name]))
      expect(Math.max(image.width, image.height)).toBeGreaterThanOrEqual(MAX_SIDE - 2)
    }
  })

  test("are never blown up past their own size", () => {
    const tiny = cutout(encodePng({ width: 30, height: 20, data: new Uint8Array(1800).fill(40) }))!
    const { image } = layOut([tiny])
    // 30x20 and a 16px margin all round.
    expect([image.width, image.height]).toEqual([62, 52])
  })

  test("on white, with the pieces' own colours", () => {
    const { image } = layOut([pieces.tee])
    expect(Array.from(image.data.slice(0, 3))).toEqual([255, 255, 255])
    const middle = (Math.floor(image.height / 2) * image.width + Math.floor(image.width / 2)) * 3
    expect(Array.from(image.data.slice(middle, middle + 3))).toEqual([29, 31, 36])
  })
})

describe("the builder's drawing", () => {
  test("is the same drawing the builder shows, layer for layer", () => {
    const order = ["face", "hands", "shirt", "hoodie", "chain", "jacket", "pants", "shoes", "hat", "bag"]
    expect(OUTFIT_MODEL_LAYERS.map((layer) => layer.name)).toEqual(order)
    // Picture for picture, not byte for byte: a PNG can pick up metadata
    // on its way to a computer (a content credentials chunk, say) while
    // its pixels stay just as they were.
    for (const layer of OUTFIT_MODEL_LAYERS) {
      const embedded = decodePng(new Uint8Array(Buffer.from(layer.png, "base64")))
      const shown = decodePng(new Uint8Array(readFileSync(`public/outfit-model/${layer.name}.png`)))
      expect([embedded.width, embedded.height], layer.name).toEqual([shown.width, shown.height])
      expect(Buffer.from(embedded.data).equals(Buffer.from(shown.data)), layer.name).toBe(true)
    }
  })

  test("comes out whole, as the builder shows it in the dark, on a canvas the picture's shape, 90% as tall and centred", () => {
    const sketch = outfitModelSketch(255, 510)
    expect([sketch.width, sketch.height]).toEqual([255, 510])
    // Black round the edges, and grey all through: white lines and their glow.
    expect(Array.from(sketch.data.slice(0, 3))).toEqual([0, 0, 0])
    for (let i = 0; i < sketch.data.length; i += 3) {
      expect(sketch.data[i] === sketch.data[i + 1] && sketch.data[i] === sketch.data[i + 2]).toBe(true)
    }
    // Where the lines are: rows and columns with anything bright.
    const lit = (x: number, y: number) => sketch.data[(y * sketch.width + x) * 3] > 200
    const rows = Array.from({ length: sketch.height }, (_, y) => y).filter((y) => Array.from({ length: sketch.width }, (_, x) => x).some((x) => lit(x, y)))
    const columns = Array.from({ length: sketch.width }, (_, x) => x).filter((x) => rows.some((y) => lit(x, y)))
    const tall = rows.at(-1)! - rows[0] + 1
    expect(tall / 510).toBeGreaterThan(0.85)
    expect(tall / 510).toBeLessThanOrEqual(0.9)
    // Centred: as much room above as below, and either side.
    expect(Math.abs(rows[0] - (509 - rows.at(-1)!))).toBeLessThanOrEqual(8)
    expect(Math.abs(columns[0] - (254 - columns.at(-1)!))).toBeLessThanOrEqual(8)
    // The glow: just off a line, dimmer than the line but not black.
    const glowing = Array.from({ length: sketch.width * sketch.height }, (_, i) => sketch.data[i * 3]).filter((v) => v > 10 && v < 120)
    expect(glowing.length).toBeGreaterThan(1000)
    expect(() => outfitModelSketch(600, 510)).toThrow("under 512px")
  })

  test("shows a hat, bag or chain only when asked, and a head of its own without the hat", () => {
    const lit = (sketch: { width: number; height: number; data: Uint8Array }, x0: number, y0: number, x1: number, y1: number) => {
      let sum = 0
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) sum += sketch.data[(y * sketch.width + x) * 3]
      return sum
    }
    const all = outfitModelSketch(255, 510, { hat: true, bag: true, chain: true })
    const none = outfitModelSketch(255, 510, { hat: false, bag: false, chain: false })
    // The drawing's 330x885 at 459/885 scale, centred on 255x510: x 43-214, y 25-484.
    // The cap's brim sticks out left of the head; without it that's dark.
    expect(lit(all, 85, 66, 100, 76)).toBeGreaterThan(5 * lit(none, 85, 66, 100, 76) + 1000)
    // The bag hangs at the left hip, out past the jacket.
    expect(lit(all, 52, 200, 62, 250)).toBeGreaterThan(5 * lit(none, 52, 200, 62, 250) + 1000)
    // But a bare head still has a top: lines where the cap's crown was.
    expect(lit(none, 100, 45, 160, 60)).toBeGreaterThan(1000)
    // And without the bag the arm is still whole: the underside of the
    // forearm, which the bag's top edge was, runs from the elbow to the fist.
    const forearm = lit(none, 75, 182, 95, 202)
    expect(forearm).toBeGreaterThan(3000)
    expect(forearm).toBeGreaterThan(0.5 * lit(all, 75, 182, 95, 202))
    // A hat with no bag: the cap, and the arm whole too.
    const hatOnly = outfitModelSketch(255, 510, { hat: true, bag: false, chain: false })
    expect(lit(hatOnly, 85, 66, 100, 76)).toBeGreaterThan(5 * lit(none, 85, 66, 100, 76) + 1000)
    expect(lit(hatOnly, 75, 182, 95, 202)).toBe(forearm)
    // But not the strap's edge, from the shoulder down to the fist: without
    // the strap it's a second way down the arm. With the bag it's there.
    const bagOnly = outfitModelSketch(255, 510, { hat: false, bag: true, chain: false })
    expect(lit(bagOnly, 92, 124, 101, 146)).toBeGreaterThan(10000)
    expect(lit(none, 92, 124, 101, 146)).toBeLessThan(1000)
    expect(lit(hatOnly, 92, 124, 101, 146)).toBeLessThan(1000)
  })
})
