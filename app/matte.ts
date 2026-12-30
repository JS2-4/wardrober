// Repairs to the background-removal model's cut-out, before it's saved
// (app/photoProcessing.worker.ts). Pure arithmetic on RGBA arrays, like
// ./photoMath, so it runs in the worker and is tested on plain arrays.
//
// The model is good at the outline of a piece and less sure inside it. Two
// of its mistakes are fixed here:
//
// GAPS. It sometimes cuts a hole in the middle of a piece: a sneaker's white
// stripes, which it reads as background showing through, or a black stripe
// on a white shoe. A hole that doesn't reach the edge of the photo, whose
// colour isn't the background's, is part of the piece, and it's put back from
// the photo. What can't be told apart is a real gap that shows the backdrop,
// like the inside of a belt loop, and part of the piece that happens to look
// like the backdrop; those stay cut. How sure "isn't the background's" has to
// be depends on the kind of piece (gapRuleFor): a shirt or a sneaker has no
// see-through gaps, so a small difference is enough; a belt, a bag, a ring or
// a sandal does, so it takes a large one.
//
// EDGES. Every pixel used to be snapped to fully there or fully gone at 200
// of 255, so the edge looked cut with scissors (stair-stepped on fur, notched
// on a cuff), and a thin part the model was less sure of, like a drawstring,
// was dropped. The snap was there because a soft edge pixel carries the
// backdrop's colour, a grey halo on a dark card. Now the edge keeps a short
// soft ramp, and each soft pixel takes its colour from the solid piece next to
// it instead of from the photo, so there's no halo to hide.

export type Pixels = { data: Uint8ClampedArray; width: number; height: number }

/** How readily a gap in the cut-out is taken to be part of the piece. */
export type GapRule = "solid" | "open"

// Pieces that can have real see-through gaps: straps, loops, frames, chains.
const OPEN: Record<string, string[]> = {
  SHOES: ["SANDALS", "SLIDES"],
  ACCESSORIES: ["BELTS", "SUNGLASSES", "SCARVES", "JEWELRY", "BAGS", "OTHER"],
}

export function gapRuleFor(category?: string, subcategory?: string): GapRule {
  if (!category) return "open"
  return subcategory && OPEN[category]?.includes(subcategory) ? "open" : "solid"
}

/** Below this the model's pixel is background; above it, inside the piece. */
const CLEAR = 128

// Distance between two colours, 0 to 441.
function distance(r1: number, g1: number, b1: number, r2: number, g2: number, b2: number): number {
  return Math.sqrt((r1 - r2) ** 2 + (g1 - g2) ** 2 + (b1 - b2) ** 2)
}

function median(values: Float32Array): number {
  if (values.length === 0) return 0
  const sorted = Float32Array.from(values).sort()
  return sorted[sorted.length >> 1]
}

function percentile(values: Float32Array, p: number): number {
  if (values.length === 0) return 0
  const sorted = Float32Array.from(values).sort()
  return sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))]
}

/**
 * Labels the connected regions of `inside` (4-neighbour). Returns the label
 * of every pixel (0 outside), and which labels touch the edge of the image.
 */
function regions(inside: Uint8Array, width: number, height: number) {
  const label = new Int32Array(width * height)
  const touchesEdge: boolean[] = [false]
  const stack = new Int32Array(width * height)
  let next = 0
  for (let start = 0; start < inside.length; start++) {
    if (!inside[start] || label[start]) continue
    next++
    let edge = false
    let top = 0
    stack[top++] = start
    label[start] = next
    while (top > 0) {
      const i = stack[--top]
      const x = i % width
      const y = (i - x) / width
      if (x === 0 || y === 0 || x === width - 1 || y === height - 1) edge = true
      const visit = (j: number) => {
        if (!inside[j] || label[j]) return
        label[j] = next
        stack[top++] = j
      }
      if (x > 0) visit(i - 1)
      if (x < width - 1) visit(i + 1)
      if (y > 0) visit(i - width)
      if (y < height - 1) visit(i + width)
    }
    touchesEdge.push(edge)
  }
  return { label, count: next, touchesEdge }
}

/**
 * How far every pixel is from the nearest pixel of `from`, in pixels
 * (chamfer approximation, 1 straight and 1.4 diagonal).
 */
function distanceFrom(from: Uint8Array, width: number, height: number): Float32Array {
  const far = width + height
  const d = new Float32Array(width * height)
  for (let i = 0; i < d.length; i++) d[i] = from[i] ? 0 : far
  const D = Math.SQRT2
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x
      if (x > 0) d[i] = Math.min(d[i], d[i - 1] + 1)
      if (y > 0) {
        d[i] = Math.min(d[i], d[i - width] + 1)
        if (x > 0) d[i] = Math.min(d[i], d[i - width - 1] + D)
        if (x < width - 1) d[i] = Math.min(d[i], d[i - width + 1] + D)
      }
    }
  }
  for (let y = height - 1; y >= 0; y--) {
    for (let x = width - 1; x >= 0; x--) {
      const i = y * width + x
      if (x < width - 1) d[i] = Math.min(d[i], d[i + 1] + 1)
      if (y < height - 1) {
        d[i] = Math.min(d[i], d[i + width] + 1)
        if (x < width - 1) d[i] = Math.min(d[i], d[i + width + 1] + D)
        if (x > 0) d[i] = Math.min(d[i], d[i + width - 1] + D)
      }
    }
  }
  return d
}

export type GapReport = {
  /** Gaps put back, as part of the piece. */
  filled: number
  /** Gaps left cut, as the backdrop showing through. */
  left: number
}

/**
 * Puts back the gaps in `cut` that are part of the piece, from `photo` (the
 * photo the cut-out was made from, at the same size). Changes `cut` in place.
 */
export function fillGaps(cut: Pixels, photo: Pixels, rule: GapRule): GapReport {
  const { width, height } = cut
  const n = width * height
  const a = cut.data
  const p = photo.data
  const clear = new Uint8Array(n)
  const solid = new Uint8Array(n)
  for (let i = 0; i < n; i++) {
    clear[i] = a[i * 4 + 3] < CLEAR ? 1 : 0
    solid[i] = a[i * 4 + 3] >= 16 ? 1 : 0
  }
  const { label, count, touchesEdge } = regions(clear, width, height)
  const gaps = []
  for (let l = 1; l <= count; l++) if (!touchesEdge[l]) gaps.push(l)
  if (gaps.length === 0) return { filled: 0, left: 0 }

  // The backdrop, read from the photo just outside the piece: past the
  // model's soft edge, which is part piece, and not so far out that the
  // room's corners count.
  const reach = distanceFrom(solid, width, height)
  const near = Math.max(3, Math.round(0.006 * Math.max(width, height)))
  const far = Math.max(8, Math.round(0.03 * Math.max(width, height)))
  const sample: number[] = []
  for (let i = 0; i < n; i++) {
    if (clear[i] && touchesEdge[label[i]] && reach[i] >= near && reach[i] <= far) sample.push(i)
  }
  if (sample.length < 16) return { filled: 0, left: gaps.length }
  const channel = (c: number) => median(Float32Array.from(sample, (i) => p[i * 4 + c]))
  const [br, bg, bb] = [channel(0), channel(1), channel(2)]
  const spread = Float32Array.from(sample, (i) => distance(p[i * 4], p[i * 4 + 1], p[i * 4 + 2], br, bg, bb))
  // How different a gap has to be from the backdrop to be part of the piece.
  // "solid" goes by the backdrop's usual variation, "open" by its widest,
  // shadows included, since a real gap is often in the piece's shadow.
  const needed = rule === "solid" ? Math.max(8, 1.5 * percentile(spread, 0.75)) : Math.max(40, 1.5 * percentile(spread, 0.9))

  // Each gap's pixels, grouped, to take each gap's median difference.
  const size = new Int32Array(count + 1)
  for (let i = 0; i < n; i++) if (clear[i]) size[label[i]]++
  const start = new Int32Array(count + 2)
  for (let l = 1; l <= count; l++) start[l + 1] = start[l] + size[l]
  const fillAt = start.slice()
  const differences = new Float32Array(start[count + 1])
  for (let i = 0; i < n; i++) {
    if (!clear[i]) continue
    const l = label[i]
    differences[fillAt[l]++] = distance(p[i * 4], p[i * 4 + 1], p[i * 4 + 2], br, bg, bb)
  }

  const back = new Uint8Array(count + 1)
  let filled = 0
  for (const l of gaps) {
    if (median(differences.subarray(start[l], start[l + 1])) > needed) {
      back[l] = 1
      filled++
    }
  }
  if (filled === 0) return { filled: 0, left: gaps.length }

  // A gap goes back with the soft rim the model left around it, which would
  // otherwise stay a faint outline of the hole.
  const gap = new Uint8Array(n)
  for (let i = 0; i < n; i++) if (clear[i] && back[label[i]]) gap[i] = 1
  const rim = distanceFrom(gap, width, height)
  for (let i = 0; i < n; i++) {
    if (rim[i] > 2 || a[i * 4 + 3] === 255) continue
    a[i * 4] = p[i * 4]
    a[i * 4 + 1] = p[i * 4 + 1]
    a[i * 4 + 2] = p[i * 4 + 2]
    a[i * 4 + 3] = 255
  }
  return { filled, left: gaps.length - filled }
}

/** The model's alpha below this is background, above it solid piece. */
const EDGE_LOW = 64
const EDGE_HIGH = 224
/** How deep the edge band is whose colour comes from further in, in pixels. */
const BAND = 2

/**
 * Turns the model's soft edge into a short clean ramp, and gives the edge,
 * soft pixels and the outermost solid ones, the colour of the piece just
 * inside it. The model counts a pixel at the very edge as solid when it's
 * mostly piece, so those carry the backdrop too: white specks along fur on a
 * white backdrop.
 *
 * Only the edge is soft. A pixel the model was unsure of well inside the
 * piece, away from anything cut, is the piece: left half see-through, it
 * shows as a grey smear, like the rim of a gap put back by fillGaps. Changes
 * `cut` in place.
 */
export function softenEdges(cut: Pixels): void {
  const { width, height, data } = cut
  const n = width * height
  const cutAway = new Uint8Array(n)
  for (let i = 0; i < n; i++) cutAway[i] = data[i * 4 + 3] < EDGE_LOW ? 1 : 0
  const fromCut = distanceFrom(cutAway, width, height)
  // Deep enough in to be inside the piece rather than its edge: past a fuzzy
  // edge like fur, where the backdrop shows between the hairs. The photo's
  // own edges count as cut, for a piece that runs off the photo.
  const inside = Math.max(2 * BAND + 2, Math.round(0.015 * Math.max(width, height)))
  const notSolid = new Uint8Array(n)
  for (let i = 0; i < n; i++) {
    const alpha = data[i * 4 + 3]
    const x = i % width
    const y = (i - x) / width
    const depth = Math.min(fromCut[i], x + 1, y + 1, width - x, height - y)
    if (alpha >= EDGE_HIGH || (alpha >= EDGE_LOW && depth > inside)) {
      data[i * 4 + 3] = 255
    } else {
      notSolid[i] = 1
      data[i * 4 + 3] = alpha < EDGE_LOW ? 0 : Math.round(((alpha - EDGE_LOW) * 255) / (EDGE_HIGH - EDGE_LOW))
    }
  }
  // How far in from the edge each pixel is.
  const depth = distanceFrom(notSolid, width, height)
  const source = new Uint8Array(n)
  for (let i = 0; i < n; i++) source[i] = depth[i] > BAND ? 1 : 0
  const colour = data.slice()
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x
      if (data[i * 4 + 3] === 0 || source[i]) continue
      // The piece's colour just inside: within 3, else within 6. A part too
      // thin to have an inside (a drawstring) keeps its own.
      for (const radius of [BAND + 1, 2 * BAND + 2]) {
        let r = 0
        let g = 0
        let b = 0
        let found = 0
        for (let dy = -radius; dy <= radius; dy++) {
          const yy = y + dy
          if (yy < 0 || yy >= height) continue
          for (let dx = -radius; dx <= radius; dx++) {
            const xx = x + dx
            if (xx < 0 || xx >= width) continue
            const j = yy * width + xx
            if (!source[j]) continue
            r += colour[j * 4]
            g += colour[j * 4 + 1]
            b += colour[j * 4 + 2]
            found++
          }
        }
        if (found > 0) {
          data[i * 4] = Math.round(r / found)
          data[i * 4 + 1] = Math.round(g / found)
          data[i * 4 + 2] = Math.round(b / found)
          break
        }
      }
    }
  }
}
