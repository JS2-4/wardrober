// An outfit laid out flat, the way outfits are shown on resale apps: its
// pieces' own photos arranged as if worn, with a cap on top, the top under
// it, the pants a little below, and a pair of the shoes over their hems
// (the closet has a photo of one shoe, so it's shown twice, one behind the
// other); and what isn't worn that way (a second layer, a bag, the smaller
// accessories, a fragrance last of all) in a column beside. Only arranged, nothing drawn or generated: it's the closet's own
// photos, placed. components/FlatLay.tsx draws it.
//
// Worked out on a 100 x 125 board (the outfit picture's 4:5), then handed
// back as percentages of it.

export type FlatLayPiece = {
  id: string
  url: string
  category?: string | null
  subcategory?: string | null
  // What it's worn as in the outfit (convex/outfits.ts piecesOf): SHIRT,
  // PANTS, FOOTWEAR, OUTERWEAR 1 (the inner layer), OUTERWEAR 2, ACCESSORY.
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

const BOARD_W = 100
const BOARD_H = 125
// Room kept clear around the edge.
const EDGE = 3

// Each box is the photo's, which has the garment in its middle 80% or so
// (the 12% margin app/photoProcessing.worker.ts gives every photo), so the
// overlaps below are larger than how much the garments themselves overlap.
type Box = { w: number; h: number }

const TOP_SIZE: Record<string, Box> = {
  SHIRT: { w: 60, h: 48 },
  OUTER: { w: 66, h: 54 },
}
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

// The column beside: a second layer, a bag, then the smaller things. In
// the same units as the worn column, and on the same scale as it, so each
// is the right size beside the rest: a jacket about three quarters the
// width of the top, a pair of sunglasses under a third of it. A second
// layer wider than the column has room for shrinks the whole outfit to
// match, rather than being drawn smaller than it is; the columns are set so
// that's no more than about 7%.
const SIDE_LAYER: Box = { w: 44, h: 40 }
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
const SIDE_GAP = 4

// The worn column's middle, and the side column's span, when there's a side
// column; the worn column is centred when there isn't.
const WORN_CENTER_WITH_SIDE = 31
const SIDE_LEFT = 56
const SIDE_RIGHT = BOARD_W - EDGE
// The side column starts a little way down, clear of the corner an outfit's
// card has its ••• menu in.
const SIDE_TOP = 12

// A garment's photo in its box, by the garment's measured bounds: fitted as
// a photo framed the standard way would be (the garment with a margin of
// 12% of its size all round: cropToContent in app/photoProcessing.worker.ts),
// placed by `position` as object-position places a photo, and given back
// as where the whole photo goes.
const MARGIN = 0.12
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
  const fw = gw * (1 + 2 * MARGIN)
  const fh = gh * (1 + 2 * MARGIN)
  const aspect = (bounds.aspect * fw) / fh
  const [w, h] = aspect > box.w / box.h ? [box.w, box.w / aspect] : [box.h * aspect, box.h]
  const [px, py] = position.split(" ").map((part) => parseFloat(part) / 100)
  const left = box.x + (box.w - w) * px
  const top = box.y + (box.h - h) * py
  const width = w / fw
  const height = h / fh
  return { left: left - x0 * width, top: top - y0 * height, width, height }
}

function kindOf(piece: FlatLayPiece): "shirt" | "inner" | "outer" | "pants" | "shoes" | "accessory" {
  switch (piece.slot) {
    case "SHIRT":
      return "shirt"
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

export function arrangeFlatLay(pieces: FlatLayPiece[]): Placed[] {
  const first = (kind: ReturnType<typeof kindOf>) => pieces.find((piece) => kindOf(piece) === kind)
  const shirt = first("shirt")
  const inner = first("inner")
  const outer = first("outer")
  const pants = first("pants")
  const shoes = first("shoes")
  const accessories = pieces.filter((piece) => kindOf(piece) === "accessory")
  const hat = accessories.find((piece) => piece.subcategory === "HATS")
  const bag = accessories.find((piece) => piece.subcategory === "BAGS")
  // A fragrance goes at the very bottom, after everything else.
  const isFragrance = (piece: FlatLayPiece) => piece.subcategory === "FRAGRANCES"
  const others = accessories.filter((piece) => piece !== hat && piece !== bag)
  const smalls = [...others.filter((piece) => !isFragrance(piece)), ...others.filter(isFragrance)]

  // Worn: the inner layer if there is one (a hoodie's what shows), else the
  // shirt, else the outer layer. Whichever tops that leaves go beside, the
  // outer layer first, as it's what you'd put on over it.
  const top = inner ?? shirt ?? outer
  const sideLayers = [outer, shirt].filter((piece): piece is FlatLayPiece => !!piece && piece !== top)
  const beside: { piece: FlatLayPiece; role: Role; box: Box }[] = [
    ...sideLayers.map((piece) => ({ piece, role: "layer" as Role, box: SIDE_LAYER })),
    ...(bag ? [{ piece: bag, role: "bag" as Role, box: BAG }] : []),
    ...smalls.map((piece) => ({ piece, role: "small" as Role, box: SMALL[piece.subcategory ?? ""] ?? SMALL_DEFAULT })),
  ]

  // The worn column, top to bottom: each with its box, how far the next one
  // reaches into it, and where its photo sits in its box.
  const shorts = pants?.subcategory === "SHORTS"
  const worn: { piece: FlatLayPiece; role: Role; box: Box; into: number; position: string }[] = []
  if (hat) worn.push({ piece: hat, role: "hat", box: HAT, into: HAT_INTO_TOP, position: "50% 100%" })
  if (top) {
    const box = top === shirt ? TOP_SIZE.SHIRT : TOP_SIZE.OUTER
    worn.push({ piece: top, role: "top", box, into: TOP_INTO_PANTS, position: "50% 100%" })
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
  const center = side.length > 0 ? WORN_CENTER_WITH_SIDE : BOARD_W / 2
  const wornWidth = side.length > 0 ? 2 * (center - EDGE) + 6 : BOARD_W - 2 * EDGE

  // The worn column's scale, which the column beside shares.
  let wornScale = 1
  if (worn.length > 0) {
    const height = worn.reduce((sum, row) => sum + row.box.h - row.into, 0)
    const widest = Math.max(...worn.map((row) => row.box.w))
    // As big as fits, but a few pieces aren't blown up to fill the board,
    // and small enough for a second layer beside it to be its own size.
    const layerBeside = side.some((row) => row.role === "layer")
    const scale = Math.min(
      (BOARD_H - 2 * EDGE) / height,
      wornWidth / widest,
      1.25,
      layerBeside ? (SIDE_RIGHT - SIDE_LEFT) / SIDE_LAYER.w : Infinity
    )
    wornScale = scale
    let y = (BOARD_H - height * scale) / 2
    worn.forEach((row, i) => {
      const w = row.box.w * scale
      const h = row.box.h * scale
      // The shoes a little off to the side of the hems, as they'd be put
      // down; the rest straight down the middle.
      const x = row.role === "shoes" ? center - w / 2 - 4 * scale : center - w / 2
      const flip = row.piece.flip === true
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

  // Beside it: one column, spaced out down the board, smaller all round if
  // it wouldn't fit.
  const column = side.length > 0 ? side : loose
  if (column.length > 0) {
    const left = side.length > 0 ? SIDE_LEFT : EDGE
    const right = side.length > 0 ? SIDE_RIGHT : BOARD_W - EDGE
    const span = right - left
    const top = side.length > 0 ? SIDE_TOP : EDGE
    const room = BOARD_H - top - EDGE
    const boxes = column.reduce((sum, row) => sum + row.box.h, 0)
    const widest = Math.max(...column.map((row) => row.box.w))
    const scale = Math.min(
      room / (boxes + SIDE_GAP * (column.length - 1)),
      span / widest,
      // Beside the worn column, on its scale (smaller only if they don't
      // fit); laid out on their own, they can be bigger.
      side.length > 0 ? wornScale : 2,
    )
    // What room's left is shared out between them and above and below, up
    // to a point, so two things aren't pushed to the corners.
    const free = room - boxes * scale
    const gap = Math.min(12, Math.max(SIDE_GAP * scale, free / (column.length + 1)))
    const used = boxes * scale + gap * (column.length - 1)
    let y = top + Math.max(0, (room - used) / 2)
    column.forEach((row, i) => {
      const w = row.box.w * scale
      const h = row.box.h * scale
      const x = left + (span - w) / 2
      placed.push({
        id: row.piece.id,
        url: row.piece.url,
        role: row.role,
        left: x,
        top: y,
        width: w,
        height: h,
        ...(row.piece.bounds ? { image: framed({ x, y, w, h }, "50% 50%", row.piece.bounds) } : {}),
        z: 2,
        // Alternately a touch one way and the other.
        rotate: row.role === "layer" ? 0 : i % 2 === 0 ? 4 : -4,
        position: "50% 50%",
        flip: row.piece.flip === true,
      })
      y += h + gap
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
