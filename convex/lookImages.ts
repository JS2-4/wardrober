"use node"

// The picture side of an outfit's look (convex/look.ts), done on the server:
// reading the closet's cut-outs, cropping and shrinking them onto white, and
// laying them out as the reference pictures the image model is shown.
//
// The Convex runtime has no canvas, so this is plain code over node:zlib. It
// only ever needs to read PNGs (every photo in the closet comes out of the
// browser's pipeline as one, app/photoProcessing.worker.ts) and to write
// them.

import { Buffer } from "node:buffer"
import { deflateSync, inflateSync } from "node:zlib"
import { OUTFIT_MODEL_BARE_HEAD, OUTFIT_MODEL_LAYERS, OUTFIT_MODEL_NO_BAG, OUTFIT_MODEL_NO_BAG_ERASE } from "./outfitModel"

/** 8 bits a channel, four channels a pixel, rows top to bottom. */
export type Rgba = { width: number; height: number; data: Uint8Array }
/** The same with no alpha: three channels a pixel, already on white. */
export type Rgb = { width: number; height: number; data: Uint8Array }
export type Box = { x: number; y: number; width: number; height: number }

const SIGNATURE = [137, 80, 78, 71, 13, 10, 26, 10]

export function isPng(bytes: Uint8Array): boolean {
  return bytes.length > 8 && SIGNATURE.every((byte, i) => bytes[i] === byte)
}

// ---------------------------------------------------------------------------
// Reading PNGs

const CHANNELS: Record<number, number> = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }

/** Any non-interlaced PNG, as RGBA. */
export function decodePng(bytes: Uint8Array): Rgba {
  if (!isPng(bytes)) throw new Error("That picture isn't a PNG")
  let width = 0
  let height = 0
  let depth = 0
  let colorType = -1
  let interlaced = false
  let palette: Uint8Array | undefined
  let transparency: Uint8Array | undefined
  const compressed: Uint8Array[] = []

  for (let at = 8; at + 12 <= bytes.length; ) {
    const length = new DataView(bytes.buffer, bytes.byteOffset + at, 4).getUint32(0)
    const type = String.fromCharCode(bytes[at + 4], bytes[at + 5], bytes[at + 6], bytes[at + 7])
    const body = bytes.subarray(at + 8, at + 8 + length)
    at += 12 + length
    if (type === "IHDR") {
      const header = new DataView(body.buffer, body.byteOffset, body.byteLength)
      width = header.getUint32(0)
      height = header.getUint32(4)
      depth = body[8]
      colorType = body[9]
      interlaced = body[12] !== 0
    } else if (type === "PLTE") {
      palette = body
    } else if (type === "tRNS") {
      transparency = body
    } else if (type === "IDAT") {
      compressed.push(body)
    } else if (type === "IEND") {
      break
    }
  }

  const channels = CHANNELS[colorType]
  if (!width || !height || !channels || ![1, 2, 4, 8, 16].includes(depth)) {
    throw new Error("That PNG's header doesn't make sense")
  }
  if (interlaced) throw new Error("Interlaced PNGs aren't supported")
  if (colorType === 3 && !palette) throw new Error("That PNG has no palette")

  const bitsPerPixel = channels * depth
  const stride = Math.ceil((width * bitsPerPixel) / 8)
  const lines = unfilter(inflateSync(Buffer.concat(compressed)), stride, height, Math.max(1, bitsPerPixel >> 3))
  const data = new Uint8Array(width * height * 4)

  // The usual case, and the only one big enough to matter for speed: what a
  // browser's canvas writes, 8-bit RGBA.
  if (colorType === 6 && depth === 8) {
    data.set(lines)
    return { width, height, data }
  }

  // Everything else, a sample at a time. sample(x, c) is channel c of pixel x
  // on the current line, scaled to 0-255.
  const maxValue = (1 << Math.min(depth, 8)) - 1
  let line = 0
  const raw = (x: number, c: number): number => {
    const index = x * channels + c
    if (depth === 16) return lines[line + index * 2]
    if (depth === 8) return lines[line + index]
    const bit = index * depth
    return (lines[line + (bit >> 3)] >> (8 - depth - (bit & 7))) & maxValue
  }
  const sample = (x: number, c: number): number =>
    depth >= 8 ? raw(x, c) : Math.round((raw(x, c) * 255) / maxValue)

  for (let y = 0; y < height; y++) {
    line = y * stride
    for (let x = 0; x < width; x++) {
      const out = (y * width + x) * 4
      if (colorType === 3) {
        const index = raw(x, 0)
        data[out] = palette![index * 3] ?? 0
        data[out + 1] = palette![index * 3 + 1] ?? 0
        data[out + 2] = palette![index * 3 + 2] ?? 0
        data[out + 3] = transparency && index < transparency.length ? transparency[index] : 255
      } else if (colorType === 0 || colorType === 4) {
        const gray = sample(x, 0)
        data[out] = data[out + 1] = data[out + 2] = gray
        data[out + 3] = colorType === 4 ? sample(x, 1) : 255
      } else {
        data[out] = sample(x, 0)
        data[out + 1] = sample(x, 1)
        data[out + 2] = sample(x, 2)
        data[out + 3] = colorType === 6 ? sample(x, 3) : 255
      }
    }
  }
  return { width, height, data }
}

// Undoes PNG's per-line filters. Each line of `raw` is a filter byte and then
// `stride` bytes; `step` is how far back "the pixel to the left" is.
function unfilter(raw: Uint8Array, stride: number, height: number, step: number): Uint8Array {
  if (raw.length < (stride + 1) * height) throw new Error("That PNG is cut short")
  const lines = new Uint8Array(stride * height)
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)]
    const from = y * (stride + 1) + 1
    const to = y * stride
    const up = to - stride
    if (filter === 0) {
      lines.set(raw.subarray(from, from + stride), to)
    } else if (filter === 1) {
      for (let i = 0; i < stride; i++) {
        lines[to + i] = (raw[from + i] + (i >= step ? lines[to + i - step] : 0)) & 255
      }
    } else if (filter === 2) {
      for (let i = 0; i < stride; i++) {
        lines[to + i] = (raw[from + i] + (y > 0 ? lines[up + i] : 0)) & 255
      }
    } else if (filter === 3) {
      for (let i = 0; i < stride; i++) {
        const left = i >= step ? lines[to + i - step] : 0
        const above = y > 0 ? lines[up + i] : 0
        lines[to + i] = (raw[from + i] + ((left + above) >> 1)) & 255
      }
    } else if (filter === 4) {
      for (let i = 0; i < stride; i++) {
        const a = i >= step ? lines[to + i - step] : 0
        const b = y > 0 ? lines[up + i] : 0
        const c = i >= step && y > 0 ? lines[up + i - step] : 0
        const p = a + b - c
        const pa = Math.abs(p - a)
        const pb = Math.abs(p - b)
        const pc = Math.abs(p - c)
        lines[to + i] = (raw[from + i] + (pa <= pb && pa <= pc ? a : pb <= pc ? b : c)) & 255
      }
    } else {
      throw new Error(`That PNG uses an unknown filter (${filter})`)
    }
  }
  return lines
}

// ---------------------------------------------------------------------------
// Writing PNGs

const CRC_TABLE = (() => {
  const table = new Uint32Array(256)
  for (let n = 0; n < 256; n++) {
    let c = n
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    table[n] = c >>> 0
  }
  return table
})()

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff
  for (let i = 0; i < bytes.length; i++) crc = CRC_TABLE[(crc ^ bytes[i]) & 255] ^ (crc >>> 8)
  return (crc ^ 0xffffffff) >>> 0
}

function chunk(type: string, body: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + body.length)
  const view = new DataView(out.buffer)
  view.setUint32(0, body.length)
  for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i)
  out.set(body, 8)
  view.setUint32(8 + body.length, crc32(out.subarray(4, 8 + body.length)))
  return out
}

/** An RGB picture as an 8-bit PNG. */
// ---------------------------------------------------------------------------
// How light a piece is

// sRGB to perceived lightness (CIELAB L*, 0 black to 100 white), by table:
// one per channel value, so a photo costs a lookup a pixel.
const LINEAR = Array.from({ length: 256 }, (_, v) => {
  const c = v / 255
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
})

/**
 * How light the piece in a cut-out reads, 0 (black) to 100 (white): the
 * average perceived lightness (CIELAB L*) of the piece itself, its solid
 * pixels, so the see-through background around it doesn't count. Null when
 * there's no piece in it. For the closet's COLOR sort, lightest first.
 */
export function lightness(image: Rgba): number | null {
  const { width, height, data } = image
  // Every pixel of a small photo, every other row and column of a big one:
  // an average doesn't need them all.
  const step = width * height > 400_000 ? 2 : 1
  let total = 0
  let count = 0
  for (let y = 0; y < height; y += step) {
    for (let x = 0; x < width; x += step) {
      const i = (y * width + x) * 4
      if (data[i + 3] < 200) continue
      const luminance = 0.2126 * LINEAR[data[i]] + 0.7152 * LINEAR[data[i + 1]] + 0.0722 * LINEAR[data[i + 2]]
      total += luminance > 216 / 24389 ? 116 * Math.cbrt(luminance) - 16 : (24389 / 27) * luminance
      count++
    }
  }
  return count === 0 ? null : Math.round((total / count) * 10) / 10
}

export function encodePng(image: Rgb): Uint8Array {
  const { width, height, data } = image
  const stride = width * 3
  // Every line Paeth-filtered: the filter that does best on photos.
  const raw = new Uint8Array((stride + 1) * height)
  for (let y = 0; y < height; y++) {
    const to = y * (stride + 1)
    raw[to] = 4
    for (let i = 0; i < stride; i++) {
      const at = y * stride + i
      const a = i >= 3 ? data[at - 3] : 0
      const b = y > 0 ? data[at - stride] : 0
      const c = i >= 3 && y > 0 ? data[at - stride - 3] : 0
      const p = a + b - c
      const pa = Math.abs(p - a)
      const pb = Math.abs(p - b)
      const pc = Math.abs(p - c)
      raw[to + 1 + i] = (data[at] - (pa <= pb && pa <= pc ? a : pb <= pc ? b : c)) & 255
    }
  }
  const header = new Uint8Array(13)
  const view = new DataView(header.buffer)
  view.setUint32(0, width)
  view.setUint32(4, height)
  header[8] = 8 // bits a channel
  header[9] = 2 // RGB
  const parts = [
    new Uint8Array(SIGNATURE),
    chunk("IHDR", header),
    chunk("IDAT", new Uint8Array(deflateSync(raw))),
    chunk("IEND", new Uint8Array(0)),
  ]
  const out = new Uint8Array(parts.reduce((total, part) => total + part.length, 0))
  let offset = 0
  for (const part of parts) {
    out.set(part, offset)
    offset += part.length
  }
  return out
}

// ---------------------------------------------------------------------------
// Cropping, shrinking, laying out

/**
 * The box around everything at least a little opaque: a cut-out without the
 * transparent margin the pipeline frames it with. null if it's all clear.
 */
export function contentBox(image: Rgba, threshold = 16): Box | null {
  const { width, height, data } = image
  let left = width
  let top = height
  let right = -1
  let bottom = -1
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (data[(y * width + x) * 4 + 3] > threshold) {
        if (x < left) left = x
        if (x > right) right = x
        if (y < top) top = y
        if (y > bottom) bottom = y
      }
    }
  }
  if (right < 0) return null
  return { x: left, y: top, width: right - left + 1, height: bottom - top + 1 }
}

// For each of `to` pixels along one side, which of `from` pixels cover it and
// by how much: an average over the stretch of the original each new pixel
// stands for, which is what keeps fine detail from turning to noise.
function spans(from: number, to: number): { first: number; weights: number[] }[] {
  const scale = from / to
  const result: { first: number; weights: number[] }[] = []
  for (let j = 0; j < to; j++) {
    const start = j * scale
    const end = Math.min(from, (j + 1) * scale)
    const first = Math.floor(start)
    const weights: number[] = []
    for (let i = first; i < end; i++) {
      weights.push((Math.min(i + 1, end) - Math.max(i, start)) / (end - start))
    }
    result.push({ first, weights })
  }
  return result
}

/**
 * The part of `image` inside `box`, on white, scaled to width x height.
 * Meant for shrinking; it works the other way too, but blockily.
 */
export function shrinkOnWhite(image: Rgba, box: Box, width: number, height: number): Rgb {
  const across = spans(box.width, width)
  const down = spans(box.height, height)
  // First along each line, putting each pixel on white as it's read...
  const half = new Float32Array(box.height * width * 3)
  for (let y = 0; y < box.height; y++) {
    const row = ((box.y + y) * image.width + box.x) * 4
    for (let j = 0; j < width; j++) {
      const { first, weights } = across[j]
      let r = 0
      let g = 0
      let b = 0
      for (let k = 0; k < weights.length; k++) {
        const at = row + (first + k) * 4
        const alpha = image.data[at + 3] / 255
        const white = 255 * (1 - alpha)
        r += (image.data[at] * alpha + white) * weights[k]
        g += (image.data[at + 1] * alpha + white) * weights[k]
        b += (image.data[at + 2] * alpha + white) * weights[k]
      }
      const out = (y * width + j) * 3
      half[out] = r
      half[out + 1] = g
      half[out + 2] = b
    }
  }
  // ...then down each column.
  const data = new Uint8Array(width * height * 3)
  for (let j = 0; j < height; j++) {
    const { first, weights } = down[j]
    for (let x = 0; x < width; x++) {
      let r = 0
      let g = 0
      let b = 0
      for (let k = 0; k < weights.length; k++) {
        const at = ((first + k) * width + x) * 3
        r += half[at] * weights[k]
        g += half[at + 1] * weights[k]
        b += half[at + 2] * weights[k]
      }
      const out = (j * width + x) * 3
      data[out] = Math.round(r)
      data[out + 1] = Math.round(g)
      data[out + 2] = Math.round(b)
    }
  }
  return { width, height, data }
}

function white(width: number, height: number): Rgb {
  return { width, height, data: new Uint8Array(width * height * 3).fill(255) }
}

function paste(onto: Rgb, image: Rgb, left: number, top: number): void {
  for (let y = 0; y < image.height; y++) {
    const from = y * image.width * 3
    onto.data.set(image.data.subarray(from, from + image.width * 3), ((top + y) * onto.width + left) * 3)
  }
}

// The model takes pictures smaller than 512x512 (Cloudflare's docs).
export const MAX_SIDE = 511
const MARGIN = 16
const GAP = 20

/** A piece of an outfit, ready to lay out: its cut-out and where in it the piece is. */
export type Cutout = { image: Rgba; box: Box }

/** A cut-out from the closet, cropped to the piece. null if there's nothing in it. */
export function cutout(png: Uint8Array): Cutout | null {
  const image = decodePng(png)
  const box = contentBox(image)
  return box ? { image, box } : null
}

const sum = (values: number[]) => values.reduce((total, value) => total + value, 0)

// How a grid of pieces comes out: each piece's size, and each column's width
// and row's height (the biggest piece in it). In whole pixels, or `exactly`.
function grid(pieces: Cutout[], columns: number, rows: number, scales: number[], exactly = false) {
  const round = (value: number) => (exactly ? value : Math.max(1, Math.floor(value)))
  const sizes = pieces.map(({ box }, i) => ({
    width: round(box.width * scales[i]),
    height: round(box.height * scales[i]),
  }))
  const columnWidths = Array.from({ length: columns }, (_, c) =>
    Math.max(0, ...sizes.filter((_, i) => i % columns === c).map((size) => size.width))
  )
  const rowHeights = Array.from({ length: rows }, (_, r) =>
    Math.max(0, ...sizes.filter((_, i) => Math.floor(i / columns) === r).map((size) => size.height))
  )
  return { sizes, columnWidths, rowHeights }
}

// Where a piece is in a grid, in words: "on the left", "at the top", "bottom
// right".
function place(index: number, columns: number, rows: number): string {
  const ordinal = (n: number) => `${n}${n === 1 ? "st" : n === 2 ? "nd" : n === 3 ? "rd" : "th"}`
  const column = index % columns
  const row = Math.floor(index / columns)
  const across =
    columns === 2 ? ["left", "right"][column] : columns === 3 ? ["left", "middle", "right"][column] : `${ordinal(column + 1)} from the left`
  const down =
    rows === 2 ? ["top", "bottom"][row] : rows === 3 ? ["top", "middle", "bottom"][row] : `${ordinal(row + 1)} row`
  if (rows === 1) return across === "middle" ? "in the middle" : columns <= 3 ? `on the ${across}` : across
  if (columns === 1) return down === "middle" ? "in the middle" : rows <= 3 ? `at the ${down}` : `in the ${down}`
  if (columns <= 3 && rows <= 3) return across === "middle" && down === "middle" ? "in the centre" : `${down} ${across}`
  return `${down}, ${across}`
}

/**
 * Several pieces in one picture under 512px: side by side, one above
 * another, or in a grid, whichever shows the smallest of them biggest. Never
 * enlarged past their own size. With where each one ended up, in words, for
 * the prompt to point at.
 */
export function layOut(pieces: Cutout[]): { image: Rgb; positions: string[] } {
  if (pieces.length === 0) throw new Error("Nothing to lay out")
  let best: { columns: number; rows: number; scales: number[]; score: number } | null = null
  for (let columns = 1; columns <= pieces.length; columns++) {
    const rows = Math.ceil(pieces.length / columns)
    // A grid of equal cells first...
    const cellWidth = (MAX_SIDE - 2 * MARGIN - (columns - 1) * GAP) / columns
    const cellHeight = (MAX_SIDE - 2 * MARGIN - (rows - 1) * GAP) / rows
    let scales = pieces.map(({ box }) => Math.min(1, cellWidth / box.width, cellHeight / box.height))
    // ...then, as columns and rows only need to be as big as what's in them,
    // everything bigger until the picture is full one way or the other.
    const { columnWidths, rowHeights } = grid(pieces, columns, rows, scales, true)
    const grow = Math.min(
      (MAX_SIDE - 2 * MARGIN - (columns - 1) * GAP) / sum(columnWidths),
      (MAX_SIDE - 2 * MARGIN - (rows - 1) * GAP) / sum(rowHeights)
    )
    if (grow > 1) scales = scales.map((scale) => Math.min(1, scale * grow))
    const score = Math.min(...pieces.map(({ box }, i) => scales[i] ** 2 * box.width * box.height))
    if (!best || score > best.score) best = { columns, rows, scales, score }
  }
  const { columns, rows, scales } = best!
  const { sizes, columnWidths, rowHeights } = grid(pieces, columns, rows, scales)

  const image = white(
    2 * MARGIN + sum(columnWidths) + (columns - 1) * GAP,
    2 * MARGIN + sum(rowHeights) + (rows - 1) * GAP
  )
  pieces.forEach((piece, i) => {
    const column = i % columns
    const row = Math.floor(i / columns)
    const left = MARGIN + sum(columnWidths.slice(0, column)) + column * GAP
    const top = MARGIN + sum(rowHeights.slice(0, row)) + row * GAP
    const { width, height } = sizes[i]
    paste(
      image,
      shrinkOnWhite(piece.image, piece.box, width, height),
      left + Math.floor((columnWidths[column] - width) / 2),
      top + Math.floor((rowHeights[row] - height) / 2)
    )
  })

  return {
    image,
    positions: pieces.map((_, i) => (pieces.length === 1 ? "" : place(i, columns, rows))),
  }
}

/** Which of the drawing's accessories to show: the ones the outfit has. */
export type Accessories = { hat: boolean; bag: boolean; chain: boolean }

/**
 * The outfit builder's line drawing (components/OutfitModel.tsx) as the
 * builder shows it in the dark: its layers stacked in order, drawn as white
 * lines with a soft glow on black (.dark .model-lit in app/globals.css). On a
 * canvas of `width` x `height`, as tall as `fill` of it, centred. The body
 * and pose an outfit's picture is made in, on a canvas the same shape as the
 * picture, so that the drawing is the picture's layout as well as its pose.
 *
 * Only the accessories in `accessories` are drawn: told to leave off a cap
 * that was drawn, the image model drew it anyway. With no hat the head gets
 * its own top, which the cap covers in the builder (and loses a mark at the
 * cap's edge that the face layer has); with no bag, the lines
 * the bag covers (the shoulder, the hood's edge, the underside of the forearm
 * and the side of the body), as with gaps there the model guessed at the arm,
 * and without the strap's edge, a line from the shoulder to the fist that
 * gave the model a second way down the arm, and a picture a third arm.
 */
export function outfitModelSketch(
  width: number,
  height: number,
  accessories: Accessories = { hat: true, bag: true, chain: true },
  fill = 0.9
): Rgb {
  if (width > MAX_SIDE || height > MAX_SIDE) throw new Error("The drawing's canvas has to be under 512px")
  const drawing = stackedDrawing(accessories)
  const scale = Math.min((height * fill) / drawing.height, (width * fill) / drawing.width)
  const drawnWidth = Math.max(1, Math.round(drawing.width * scale))
  const drawnHeight = Math.max(1, Math.round(drawing.height * scale))
  const left = Math.floor((width - drawnWidth) / 2)
  const top = Math.floor((height - drawnHeight) / 2)

  // How much line covers each pixel of the canvas, 0 to 1: the drawing's
  // alpha, shrunk (as black on white, then read back).
  const lines = new Uint8Array(drawing.width * drawing.height * 4)
  for (let i = 3; i < lines.length; i += 4) lines[i] = drawing.data[i]
  const shrunk = shrinkOnWhite(
    { width: drawing.width, height: drawing.height, data: lines },
    { x: 0, y: 0, width: drawing.width, height: drawing.height },
    drawnWidth,
    drawnHeight
  )
  const ink = new Float32Array(width * height)
  for (let y = 0; y < drawnHeight; y++) {
    for (let x = 0; x < drawnWidth; x++) {
      ink[(top + y) * width + left + x] = 1 - shrunk.data[(y * drawnWidth + x) * 3] / 255
    }
  }

  // The builder's glow: a tight one and a wide one, as its two drop-shadows.
  const tight = blur(ink, width, height, 1)
  const wide = blur(ink, width, height, 5)
  const canvas: Rgb = { width, height, data: new Uint8Array(width * height * 3) }
  for (let i = 0; i < width * height; i++) {
    const value = Math.round(255 * Math.min(1, ink[i] + 0.35 * tight[i] + 0.3 * wide[i]))
    canvas.data[i * 3] = canvas.data[i * 3 + 1] = canvas.data[i * 3 + 2] = value
  }
  return canvas
}

// A soft blur of a one-channel picture: three box blurs of `radius`, which
// come out close to a Gaussian.
function blur(values: Float32Array, width: number, height: number, radius: number): Float32Array {
  let current = values
  for (let pass = 0; pass < 3; pass++) {
    const across = new Float32Array(width * height)
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        let sum = 0
        let count = 0
        for (let k = -radius; k <= radius; k++) {
          const xx = x + k
          if (xx >= 0 && xx < width) {
            sum += current[y * width + xx]
            count++
          }
        }
        across[y * width + x] = sum / count
      }
    }
    const down = new Float32Array(width * height)
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        let sum = 0
        let count = 0
        for (let k = -radius; k <= radius; k++) {
          const yy = y + k
          if (yy >= 0 && yy < height) {
            sum += across[yy * width + x]
            count++
          }
        }
        down[y * width + x] = sum / count
      }
    }
    current = down
  }
  return current
}

// The drawing's layers, stacked bottom to top: all but the accessories not
// worn, a whole bare head for the face when there's no hat, and the lines
// under the bag when there's no bag. With every accessory it's the builder's
// drawing exactly.
function stackedDrawing(accessories: Accessories): Rgba {
  const read = (png: string) => decodePng(new Uint8Array(Buffer.from(png, "base64")))
  const shown = OUTFIT_MODEL_LAYERS.flatMap((layer) => {
    if (layer.name === "face") return [accessories.hat ? layer.png : OUTFIT_MODEL_BARE_HEAD]
    if (layer.name === "hat" || layer.name === "bag" || layer.name === "chain") return accessories[layer.name] ? [layer.png] : []
    return [layer.png]
  })
  if (!accessories.bag) shown.push(OUTFIT_MODEL_NO_BAG)
  const layers = shown.map(read)
  // No bag: the jacket without the strap's edge.
  if (!accessories.bag) {
    const jacket = layers[shown.indexOf(OUTFIT_MODEL_LAYERS.find((layer) => layer.name === "jacket")!.png)]
    const erase = read(OUTFIT_MODEL_NO_BAG_ERASE)
    for (let i = 3; i < jacket.data.length; i += 4) {
      jacket.data[i] = Math.round(jacket.data[i] * (1 - erase.data[i] / 255))
    }
  }
  const { width, height } = layers[0]
  const stacked: Rgba = { width, height, data: new Uint8Array(width * height * 4) }
  for (const layer of layers) {
    if (layer.width !== width || layer.height !== height) throw new Error("The drawing's layers don't line up")
    for (let i = 0; i < width * height * 4; i += 4) {
      const alpha = layer.data[i + 3] / 255
      const under = stacked.data[i + 3] / 255
      const out = alpha + under * (1 - alpha)
      for (let c = 0; c < 3; c++) {
        stacked.data[i + c] =
          out === 0 ? 0 : Math.round((layer.data[i + c] * alpha + stacked.data[i + c] * under * (1 - alpha)) / out)
      }
      stacked.data[i + 3] = Math.round(out * 255)
    }
  }
  return stacked
}
