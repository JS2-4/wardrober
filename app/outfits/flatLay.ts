// An outfit laid out flat, the way outfits are shown on resale apps: its
// pieces' own photos arranged as if worn, with a cap on top, the top under
// it, the pants a little below, and a pair of the shoes over their hems
// (the closet has a photo of one shoe, so it's shown twice, one behind the
// other); and what isn't worn that way beside it: a second layer or two, as
// big as they'd be worn, and under them the accessories (a bag, the smaller
// things, a fragrance last of all) in two columns, sharing the room that's
// left. All but a scarf, which goes over them all, up by the neck. Only arranged, nothing drawn or generated: it's the closet's own
// photos, placed. components/FlatLay.tsx draws it, and
// app/smallPhotos.worker.ts into one picture: after changing how anything's
// placed here, add one to PICTURE_VERSION in convex/outfits.ts.
//
// Worked out on a 100 x 125 board (the outfit picture's 4:5), then handed
// back as percentages of it.

export type FlatLayPiece = {
  id: string
  url: string
  category?: string | null
  subcategory?: string | null
  // What it's worn as in the outfit (convex/outfits.ts piecesOf): SHIRT,
  // LONG SLEEVE (one under that), PANTS, FOOTWEAR, OUTERWEAR 1 (the inner layer), OUTERWEAR 2, ACCESSORY.
  slot?: string | null
  // A shoe photographed pointing left, which the closet turns to point
  // right (items' needsFlip), as it is here.
  flip?: boolean | null
  // Where the garment itself is in its photo (its opaque pixels, as
  // fractions of the photo), and the photo's width over its height, when
  // they've been measured (components/photoBounds.ts). Photos aren't all
  // framed alike: some have far more empty margin than the 12% every new
  // one gets, which made their garment look small beside the rest. With
  // these, each is drawn as if framed the standard way.
  bounds?: PhotoBounds | null
}

export type PhotoBounds = { left: number; top: number; right: number; bottom: number; aspect: number }

// Opaque enough to count as the garment, not a soft edge or a shadow.
const SOLID = 64
// How wide a copy of a photo its bounds are read off.
export const BOUNDS_READ_AT = 160

/**
 * The box round a photo's opaque pixels, read off a small copy of it
 * (`aspect` is the photo's own). null for one with nothing in it, or that's
 * opaque to its edges, with no cut-out to go by.
 */
export function boundsIn(data: Uint8ClampedArray, width: number, height: number, aspect: number): PhotoBounds | null {
  let [left, top, right, bottom] = [width, height, -1, -1]
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (data[(y * width + x) * 4 + 3] <= SOLID) continue
      if (x < left) left = x
      if (x > right) right = x
      if (y < top) top = y
      if (y > bottom) bottom = y
    }
  }
  if (right < 0) return null
  const bounds = { left: left / width, top: top / height, right: (right + 1) / width, bottom: (bottom + 1) / height, aspect }
  return bounds.left === 0 && bounds.top === 0 && bounds.right === 1 && bounds.bottom === 1 ? null : bounds
}

export type Placed = {
  id: string
  url: string
  role: Role
  // Percentages of the board.
  left: number
  top: number
  width: number
  height: number
  z: number
  // Degrees, for a little of a laid-out look.
  rotate: number
  // Where the photo sits in its box (CSS object-position), so pieces that
  // meet (a top's hem over the pants' waist, shoes over the hems) meet
  // whatever shape their photo is.
  position: string
  // Mirrored, so it points the way the closet shows it.
  flip: boolean
  // The far shoe of a pair, a shade darker, as it's further away.
  behind?: boolean
  // With the garment's bounds known: where to draw the whole photo
  // (percentages of the board, may reach past its edge with empty margin)
  // so the garment fills the box above as a standard-framed photo would.
  // Drawn as it is, not fitted. Without, the photo's fitted into the box.
  image?: { left: number; top: number; width: number; height: number }
}

type Role = "hat" | "top" | "pants" | "shoes" | "layer" | "bag" | "small"

// Down what's worn, then what's beside it.
const IN_TURN: Role[] = ["hat", "top", "pants", "shoes", "layer", "bag", "small"]

/** Which piece comes first, second and so on, for going through them one at a time. A pair of shoes is one. */
export function turnsOf(placed: Pick<Placed, "id" | "role" | "top" | "left">[]): Map<string, number> {
  const inTurn = [...placed].sort((a, b) => IN_TURN.indexOf(a.role) - IN_TURN.indexOf(b.role) || a.top - b.top || a.left - b.left)
  return new Map([...new Set(inTurn.map(({ id }) => id))].map((id, turn) => [id, turn]))
}

const BOARD_W = 100
const BOARD_H = 125
// Room kept clear around the edge.
const EDGE = 3

// Each box is the photo's, which has the garment in its middle 80% or so
// (the 12% margin app/photoProcessing.worker.ts gives every photo), so the
// overlaps below are larger than how much the garments themselves overlap.
type Box = { w: number; h: number }

// A jacket very slightly bigger than a hoodie, as it goes over one. (Once
// it's measured, by how much of the picture it covers: jacketOver below.)
const SHIRT: Box = { w: 60, h: 48 }
const HOODIE: Box = { w: 66, h: 54 }
const JACKET: Box = { w: 67, h: 55 }
const LONG_PANTS: Box = { w: 46, h: 70 }
const SHORTS: Box = { w: 46, h: 38 }
// The pair: each shoe this much of the pair's box, the far one up and to
// the right of the near one.
const SHOES: Box = { w: 44, h: 26 }
const SHOE_OF_PAIR = { w: 0.74, h: 0.8 }
const HAT: Box = { w: 32, h: 20 }

// How far each piece in the worn column reaches up under or over the one
// above it. The top and the pants are boxes that overlap by less than their
// photos' margins add up to, so there's a little space between the two.
const HAT_INTO_TOP = 9
const TOP_INTO_PANTS = 8
const PANTS_INTO_SHOES = 14
const SHORTS_TO_SHOES = -4

// Beside: the layers that aren't what's worn, then a bag and the smaller
// things. In the same units as the worn column, and on the same scale as
// it, so each is the right size beside the rest: a jacket very slightly
// bigger than the hoodie it goes over, sunglasses under a third of it.
// The layers are never made smaller for the accessories; the accessories
// share what room the layers leave.
const BAG: Box = { w: 30, h: 28 }
const SMALL: Record<string, Box> = {
  SUNGLASSES: { w: 18, h: 11 },
  JEWELRY: { w: 18, h: 18 },
  BELTS: { w: 22, h: 16 },
  FRAGRANCES: { w: 12, h: 18 },
  HATS: { w: 22, h: 14 },
  BAGS: { w: 22, h: 20 },
}
const SMALL_DEFAULT: Box = { w: 18, h: 16 }
// A scarf, folded once: most of a shirt's length. Short of room, it shrinks
// less than the smaller things do, by this much.
const SCARF: Box = { w: 32, h: 44 }
const SCARF_KEEPS = 1.3

// The worn column's middle, and the span of what's beside it, when there's
// anything beside; the worn column is centred when there isn't.
const WORN_CENTER_WITH_SIDE = 31
const SIDE_LEFT = 50
const SIDE_RIGHT = BOARD_W - EDGE
// What's beside is spaced by the garments themselves, not their boxes: their
// photos' margins would leave wide gaps, and there's a lot to fit. The first
// starts a little way down, clear of the corner an outfit's card has its •••
// menu in.
const SIDE_TOP = 10
const SIDE_BOTTOM = BOARD_H - 4
// The least room between one garment and the next, and the most: so two
// things aren't pushed to the corners.
const SIDE_GAP = 3
const SIDE_GAP_MOST = 15
// Between the accessories' two columns.
const COLUMN_GAP = 2
// The accessories get no smaller than this for the layers' sake: past about
// eight of them, the layers give up some of their room after all.
const SMALLEST = 0.4

// A garment's photo in its box, by the garment's measured bounds: fitted as
// a photo framed the standard way would be (the garment with a margin of
// 12% of its size all round: cropToContent in app/photoProcessing.worker.ts),
// placed by `position` as object-position places a photo, and given back
// as where the whole photo goes.
const MARGIN = 0.12
const FRAMED = 1 + 2 * MARGIN

// How big a garment comes out in a box this size: the box but for the
// photo's margin, one way or the other, whichever its shape fills first.
function garmentIn(box: Box, bounds?: PhotoBounds | null): Box {
  if (!bounds) return { w: box.w / FRAMED, h: box.h / FRAMED }
  const aspect = (bounds.aspect * (bounds.right - bounds.left)) / (bounds.bottom - bounds.top)
  const h = Math.min(box.h, box.w / aspect) / FRAMED
  return { w: h * aspect, h }
}

function framed(
  box: { x: number; y: number; w: number; h: number },
  position: string,
  bounds: PhotoBounds
): { left: number; top: number; width: number; height: number } {
  const gw = bounds.right - bounds.left
  const gh = bounds.bottom - bounds.top
  // The standard frame round the garment, in fractions of its photo.
  const x0 = bounds.left - MARGIN * gw
  const y0 = bounds.top - MARGIN * gh
  const fw = gw * FRAMED
  const fh = gh * FRAMED
  const aspect = (bounds.aspect * fw) / fh
  const [w, h] = aspect > box.w / box.h ? [box.w, box.w / aspect] : [box.h * aspect, box.h]
  const [px, py] = position.split(" ").map((part) => parseFloat(part) / 100)
  const left = box.x + (box.w - w) * px
  const top = box.y + (box.h - h) * py
  const width = w / fw
  const height = h / fh
  return { left: left - x0 * width, top: top - y0 * height, width, height }
}

function kindOf(piece: FlatLayPiece): "shirt" | "under" | "inner" | "outer" | "pants" | "shoes" | "accessory" {
  switch (piece.slot) {
    case "SHIRT":
      return "shirt"
    case "LONG SLEEVE":
      return "under"
    case "PANTS":
      return "pants"
    case "FOOTWEAR":
      return "shoes"
    case "OUTERWEAR 1":
      return "inner"
    case "OUTERWEAR 2":
      return "outer"
    case "ACCESSORY":
      return "accessory"
  }
  // No slot (shouldn't happen): by its category.
  switch (piece.category) {
    case "SHIRTS":
      return "shirt"
    case "PANTS":
      return "pants"
    case "SHOES":
      return "shoes"
    case "OUTERWEAR":
      return "inner"
    default:
      return "accessory"
  }
}

function layerSize(piece: FlatLayPiece): Box {
  switch (kindOf(piece)) {
    case "outer":
      return JACKET
    case "inner":
      return HOODIE
    default:
      return SHIRT
  }
}

// A jacket's box beside the hoodie it goes over (or beside a usual one, when
// there's no hoodie): very slightly bigger over all, whatever shape the two
// are. Going by height alone, a jacket came out a good deal bigger, as a
// hood is a fair part of a hoodie's height.
const JACKET_OVER_HOODIE = 1.02
const HOODIE_ASPECT = 0.86
// A long coat's taller than a hoodie, but no more than this.
const COAT_MOST = 1.2
function jacketOver(jacket: FlatLayPiece, hoodie?: FlatLayPiece): Box {
  if (!jacket.bounds) return JACKET
  const under = hoodie?.bounds
    ? garmentIn(HOODIE, hoodie.bounds)
    : { w: (HOODIE.h / FRAMED) * HOODIE_ASPECT, h: HOODIE.h / FRAMED }
  const { left, top, right, bottom, aspect } = jacket.bounds
  const shape = (aspect * (right - left)) / (bottom - top)
  const h = Math.min(JACKET_OVER_HOODIE * Math.sqrt((under.w * under.h) / shape), COAT_MOST * under.h)
  return { w: h * shape * FRAMED, h: h * FRAMED }
}

type Beside = { piece: FlatLayPiece; role: Role; box: Box }
// Things side by side, centred on a line, each in its box at the size it's
// drawn; and how tall the tallest of the garments is.
type Row = { items: (Beside & { x: number })[]; height: number }

// Where what's beside goes: the line it's centred on, and how wide a box
// it has room for.
type Column = { middle: number; width: number }

// Things in rows of one or two, each at this scale, or as big as its column
// is wide.
function inRows(things: Beside[], columns: 1 | 2, scale: number, column: Column): Row[] {
  const width = (column.width - (columns - 1) * COLUMN_GAP) / columns
  const rows: Row[] = []
  for (let i = 0; i < things.length; i += columns) {
    const items = things.slice(i, i + columns).map((thing, n, row) => ({
      ...thing,
      box: { w: Math.min(thing.box.w * scale, width), h: thing.box.h * scale },
      // One on its own in a row goes in the middle.
      x: row.length === 1 ? column.middle : column.middle + (n === 0 ? -1 : 1) * ((width + COLUMN_GAP) / 2),
    }))
    rows.push({ items, height: Math.max(...items.map((item) => garmentIn(item.box, item.piece.bounds).h)) })
  }
  return rows
}

const heightOf = (rows: Row[]) => rows.reduce((sum, row) => sum + row.height, 0) + SIDE_GAP * Math.max(0, rows.length - 1)

// Things in rows, and any scarf in its own, as big as fits this height, up
// to `most`.
type Fitted = { high: Row[]; rows: Row[]; scale: number }
function fitted(scarves: Beside[], things: Beside[], columns: 1 | 2, height: number, most: number, column: Column): Fitted {
  for (let scale = most; ; scale *= 0.98) {
    const high = inRows(scarves, 1, Math.min(most, scale * SCARF_KEEPS), column)
    const rows = inRows(things, columns, scale, column)
    if (heightOf([...high, ...rows]) <= height || scale <= 0.1) return { high, rows, scale }
  }
}

export function arrangeFlatLay(pieces: FlatLayPiece[]): Placed[] {
  const first = (kind: ReturnType<typeof kindOf>) => pieces.find((piece) => kindOf(piece) === kind)
  const shirt = first("shirt")
  const under = first("under")
  const inner = first("inner")
  const outer = first("outer")
  const pants = first("pants")
  const shoes = first("shoes")
  const accessories = pieces.filter((piece) => kindOf(piece) === "accessory")
  const hat = accessories.find((piece) => piece.subcategory === "HATS")
  const bag = accessories.find((piece) => piece.subcategory === "BAGS")
  // A fragrance goes at the very bottom, after everything else.
  const isFragrance = (piece: FlatLayPiece) => piece.subcategory === "FRAGRANCES"
  const isScarf = (piece: FlatLayPiece) => piece.subcategory === "SCARVES"
  const others = accessories.filter((piece) => piece !== hat && piece !== bag && !isScarf(piece))
  const smalls = [...others.filter((piece) => !isFragrance(piece)), ...others.filter(isFragrance)]

  // Worn: the inner layer if there is one (a hoodie's what shows), else the
  // shirt (over a long sleeve), else the outer layer. Whichever tops that leaves go beside, the
  // outer layer first, as it's what you'd put on over it.
  const top = inner ?? shirt ?? under ?? outer
  const sideLayers = [outer, shirt, under].filter((piece): piece is FlatLayPiece => !!piece && piece !== top)
  const beside: Beside[] = [
    ...accessories.filter(isScarf).map((piece) => ({ piece, role: "small" as Role, box: SCARF })),
    ...sideLayers.map((piece) => ({ piece, role: "layer" as Role, box: piece === outer ? jacketOver(piece, inner) : layerSize(piece) })),
    ...(bag ? [{ piece: bag, role: "bag" as Role, box: BAG }] : []),
    ...smalls.map((piece) => ({ piece, role: "small" as Role, box: SMALL[piece.subcategory ?? ""] ?? SMALL_DEFAULT })),
  ]

  // The worn column, top to bottom: each with its box, how far the next one
  // reaches into it, and where its photo sits in its box.
  const shorts = pants?.subcategory === "SHORTS"
  const worn: { piece: FlatLayPiece; role: Role; box: Box; into: number; position: string }[] = []
  if (hat) worn.push({ piece: hat, role: "hat", box: HAT, into: HAT_INTO_TOP, position: "50% 100%" })
  if (top) {
    worn.push({ piece: top, role: "top", box: layerSize(top), into: TOP_INTO_PANTS, position: "50% 100%" })
  }
  if (pants) {
    worn.push({ piece: pants, role: "pants", box: shorts ? SHORTS : LONG_PANTS, into: shorts ? SHORTS_TO_SHOES : PANTS_INTO_SHOES, position: "50% 0%" })
  }
  if (shoes) worn.push({ piece: shoes, role: "shoes", box: SHOES, into: 0, position: "50% 0%" })
  // A hat with nothing under it doesn't reach into anything.
  if (worn.length > 0) worn[worn.length - 1].into = 0
  // Nothing worn at all (only accessories): they're laid out in the middle
  // instead of beside.
  const side = worn.length > 0 ? beside : []
  const loose = worn.length > 0 ? [] : beside

  const placed: Placed[] = []
  let center = side.length > 0 ? WORN_CENTER_WITH_SIDE : BOARD_W / 2
  const wornWidth = side.length > 0 ? 2 * (center - EDGE) + 6 : BOARD_W - 2 * EDGE

  // The worn column's scale, which the column beside shares, and where the
  // top's neck comes on the board.
  let wornScale = 1
  let neck = 0
  // Where what's beside goes, and a jacket, which may need more (below).
  const sideColumn: Column = { middle: (SIDE_LEFT + SIDE_RIGHT) / 2, width: SIDE_RIGHT - SIDE_LEFT }
  const jacketColumn = { ...sideColumn }
  if (worn.length > 0) {
    const height = worn.reduce((sum, row) => sum + row.box.h - row.into, 0)
    const widest = Math.max(...worn.map((row) => row.box.w))
    // As big as fits, but a few pieces aren't blown up to fill the board.
    let scale = Math.min((BOARD_H - 2 * EDGE) / height, wornWidth / widest, 1.25)
    // A jacket photographed with its sleeves out can be wider than the
    // column beside, and it's to come out bigger than the hoodie, not
    // smaller. So it gets the room it needs: what's free to its right, then
    // the worn column moves over, and only then is the whole outfit smaller.
    const jacket = side.find((item) => item.role === "layer" && item.piece === outer)
    if (jacket?.piece.bounds && worn.every((row) => row.piece.bounds)) {
      const drawn = (row: { box: Box; piece: FlatLayPiece }) =>
        garmentIn({ w: row.box.w * scale, h: row.box.h * scale }, row.piece.bounds).w
      for (; scale > 0.5; scale *= 0.98) {
        const wants = drawn(jacket)
        if (wants <= sideColumn.width / FRAMED) break
        const half = Math.max(...worn.filter((row) => row.role !== "shoes").map((row) => drawn(row) / 2), 0)
        // The shoes are off to the left of the middle.
        const shoesLeft = shoes ? (SHOES.w / 2 + 4) * scale : 0
        const least = EDGE + Math.max(half, shoesLeft)
        const middle = Math.min(center, SIDE_RIGHT - wants - SIDE_GAP - half)
        if (middle < least) continue
        center = middle
        jacketColumn.width = wants * FRAMED
        jacketColumn.middle = Math.min((center + half + BOARD_W) / 2, SIDE_RIGHT - wants / 2)
        break
      }
    }
    wornScale = scale
    let y = (BOARD_H - height * scale) / 2
    worn.forEach((row, i) => {
      const w = row.box.w * scale
      const h = row.box.h * scale
      // The shoes a little off to the side of the hems, as they'd be put
      // down; the rest straight down the middle.
      const x = row.role === "shoes" ? center - w / 2 - 4 * scale : center - w / 2
      const flip = row.piece.flip === true
      if (row.role === "top") neck = y + h - garmentIn({ w, h }, row.piece.bounds).h * (1 + MARGIN)
      if (row.role === "shoes") {
        // A pair: the near shoe down and to the left, the far one up and
        // to the right, behind it.
        const sw = w * SHOE_OF_PAIR.w
        const sh = h * SHOE_OF_PAIR.h
        for (const near of [false, true]) {
          const shoe = { x: near ? x : x + w - sw, y: near ? y + h - sh : y, w: sw, h: sh }
          placed.push({
            id: row.piece.id,
            url: row.piece.url,
            role: "shoes",
            left: shoe.x,
            top: shoe.y,
            width: sw,
            height: sh,
            ...(row.piece.bounds ? { image: framed(shoe, "50% 50%", row.piece.bounds) } : {}),
            z: near ? 4 : 3,
            rotate: -3,
            position: "50% 50%",
            flip,
            ...(near ? {} : { behind: true }),
          })
        }
        y += h - row.into * scale
        return
      }
      placed.push({
        id: row.piece.id,
        url: row.piece.url,
        role: row.role,
        left: x,
        top: y,
        width: w,
        height: h,
        ...(row.piece.bounds ? { image: framed({ x, y, w, h }, row.position, row.piece.bounds) } : {}),
        // The shoes (above) over the pants' hems, the hat over the hood.
        z: { hat: 5, top: 2, pants: 1 }[row.role as "hat" | "top" | "pants"] ?? i,
        rotate: row.role === "hat" ? -6 : 0,
        position: row.position,
        flip,
      })
      y += h - row.into * scale
    })
  }

  const put = (item: Beside, x: number, middle: number, rotate: number) => {
    const box = { x: x - item.box.w / 2, y: middle - item.box.h / 2, w: item.box.w, h: item.box.h }
    placed.push({
      id: item.piece.id,
      url: item.piece.url,
      role: item.role,
      left: box.x,
      top: box.y,
      width: box.w,
      height: box.h,
      ...(item.piece.bounds ? { image: framed(box, "50% 50%", item.piece.bounds) } : {}),
      z: 2,
      rotate,
      position: "50% 50%",
      flip: item.piece.flip === true,
    })
  }

  // Beside it, from the top: the layers, on the worn column's scale, then
  // the accessories, on it too or as big as fits under the layers. A scarf's
  // over them all, level with the neck where there's the room.
  if (side.length > 0) {
    const over = side.filter((item) => item.role === "layer")
    const scarves = side.filter((item) => isScarf(item.piece))
    const things = side.filter((item) => item.role !== "layer" && !isScarf(item.piece))
    const room = SIDE_BOTTOM - SIDE_TOP
    // All down the one line, wherever the jacket has it.
    const column = { ...sideColumn, middle: jacketColumn.middle }
    // The accessories keep to the edge's margin where that's over to the right.
    const below = { ...column, width: Math.min(column.width, 2 * (SIDE_RIGHT - column.middle)) }
    const layersAt = (scale: number) =>
      over.flatMap((item) => inRows([item], 1, scale, item.piece === outer ? jacketColumn : column))
    let layerScale = wornScale
    let layers = layersAt(layerScale)
    const left = () => room - layers.reduce((sum, row) => sum + row.height + SIDE_GAP, 0)
    // In two columns under a layer. With nothing over them they've the whole
    // height, so they're in one, unless there are so many that they'd be
    // bigger in two.
    let two = fitted(scarves, things, 2, left(), wornScale, below)
    while (over.length > 0 && two.scale < SMALLEST && layerScale > wornScale / 2) {
      layerScale *= 0.98
      layers = layersAt(layerScale)
      two = fitted(scarves, things, 2, left(), wornScale, below)
    }
    const one = fitted(scarves, things, 1, left(), wornScale, below)
    const best = over.length > 0 || two.scale > one.scale ? two : one
    const rows = [...best.high, ...layers, ...best.rows]
    const used = rows.reduce((sum, row) => sum + row.height, 0)
    const gap = Math.min(SIDE_GAP_MOST, Math.max(SIDE_GAP, (room - used) / (rows.length + 1)))
    // In the middle of the height, but a scarf's by the neck, and the rest in
    // the middle of what's under it.
    const spare = Math.max(0, room - used - gap * (rows.length - 1))
    const high = best.high.length > 0 ? Math.min(spare, Math.max(0, neck - SIDE_TOP)) : spare / 2
    let y = SIDE_TOP + high
    let n = 0
    for (const [i, row] of rows.entries()) {
      if (i > 0 && i === best.high.length) y += (spare - high) / 2
      // Alternately a touch one way and the other; the layers straight.
      for (const item of row.items) put(item, item.x, y + row.height / 2, item.role === "layer" ? 0 : n++ % 2 === 0 ? 4 : -4)
      y += row.height + gap
    }
  }

  // Only accessories: down the middle, bigger, as there's nothing for them
  // to be in scale with.
  if (loose.length > 0) {
    const room = BOARD_H - 2 * EDGE
    const boxes = loose.reduce((sum, item) => sum + item.box.h, 0)
    const widest = Math.max(...loose.map((item) => item.box.w))
    const scale = Math.min(room / (boxes + 4 * (loose.length - 1)), (BOARD_W - 2 * EDGE) / widest, 2)
    const gap = Math.min(12, Math.max(4 * scale, (room - boxes * scale) / (loose.length + 1)))
    let y = EDGE + Math.max(0, (room - boxes * scale - gap * (loose.length - 1)) / 2)
    loose.forEach((item, i) => {
      const box = { w: item.box.w * scale, h: item.box.h * scale }
      put({ ...item, box }, BOARD_W / 2, y + box.h / 2, item.role === "layer" ? 0 : i % 2 === 0 ? 4 : -4)
      y += box.h + gap
    })
  }

  const percent = (rect: { left: number; top: number; width: number; height: number }) => ({
    left: (rect.left / BOARD_W) * 100,
    top: (rect.top / BOARD_H) * 100,
    width: (rect.width / BOARD_W) * 100,
    height: (rect.height / BOARD_H) * 100,
  })
  return placed.map((piece) => ({ ...piece, ...percent(piece), ...(piece.image ? { image: percent(piece.image) } : {}) }))
}

/** How see-through a photo is all over, read off a small copy of it (components/photoBounds.ts), for what's tapped. */
export type PhotoShape = { width: number; height: number; alpha: Uint8Array }

// How far off a piece a tap still means it, in pixels, nearest first: a chain
// is thinner than a finger.
const REACHES = [0, 8, 16, 24]
const AROUND = Array.from({ length: 12 }, (_, i) => [Math.cos((i * Math.PI) / 6), Math.sin((i * Math.PI) / 6)])

/**
 * The piece under a point of the board, or a finger's width from it: the one
 * on top there, by the garment itself and not its photo's empty corners,
 * which lie over whatever's beside it. null where there isn't one.
 */
export function pieceAt(placed: Placed[], shapeOf: (url: string) => PhotoShape | null | undefined, x: number, y: number, board: { width: number; height: number }): string | null {
  const topFirst = placed.map((piece, i) => ({ piece, i })).sort((a, b) => b.piece.z - a.piece.z || b.i - a.i)
  for (const reach of REACHES) {
    for (const { piece } of topFirst) {
      const spots = reach === 0 ? [[0, 0]] : AROUND
      if (spots.some(([dx, dy]) => covers(piece, shapeOf(piece.url), x + dx * reach, y + dy * reach, board))) return piece.id
    }
  }
  return null
}

// As components/FlatLay.tsx draws it, backwards: where on the photo a point
// of the board is, and whether there's anything of the garment there.
function covers(piece: Placed, shape: PhotoShape | null | undefined, x: number, y: number, board: { width: number; height: number }): boolean {
  const drawn = shape && piece.image ? piece.image : piece
  const [w, h] = [(drawn.width / 100) * board.width, (drawn.height / 100) * board.height]
  const [middleX, middleY] = [(drawn.left / 100) * board.width + w / 2, (drawn.top / 100) * board.height + h / 2]
  const turned = (-piece.rotate * Math.PI) / 180
  const [dx, dy] = [x - middleX, y - middleY]
  const across = (dx * Math.cos(turned) - dy * Math.sin(turned)) * (piece.flip ? -1 : 1) + w / 2
  const down = dx * Math.sin(turned) + dy * Math.cos(turned) + h / 2
  // One that couldn't be read is taken for its box.
  if (!shape) return across >= 0 && across < w && down >= 0 && down < h
  // Fitted into its box, unless its garment's been measured: then it's the
  // whole photo, at its own shape.
  const fit = Math.min(w / shape.width, h / shape.height)
  const [atX, atY] = piece.position.split(" ").map((part) => parseFloat(part) / 100)
  const photoX = Math.floor((across - (piece.image ? 0.5 : atX) * (w - shape.width * fit)) / fit)
  const photoY = Math.floor((down - (piece.image ? 0.5 : atY) * (h - shape.height * fit)) / fit)
  return photoX >= 0 && photoX < shape.width && photoY >= 0 && photoY < shape.height && shape.alpha[photoY * shape.width + photoX] > SOLID
}
