// Makes the small pictures the app shows in its grids (app/smallPhotos.ts):
// a small copy of a piece's photo, and an outfit's pieces laid out flat as
// one picture. A worker, so the page stays smooth meanwhile.
//
// They're WebP, which keeps a cut-out's see-through background at a tenth of
// a PNG's size. Chrome and Firefox save one themselves; Safari can't, so
// there the encoder in public/webp does (public/webp/LICENSE.txt).

import { arrangeFlatLay, BOUNDS_READ_AT, boundsIn, type FlatLayPiece } from "./outfits/flatLay"

// A closet tile is about 170 points across on a phone, which is 510 pixels,
// and its photo's drawn up to a third bigger than the tile.
const COPY_SIDE = 720
const COPY_QUALITY = 0.82
// An outfit's page shows it about 320 points across.
const PICTURE = { width: 960, height: 1200 }
const PICTURE_QUALITY = 0.86

export type PieceToLay = Omit<FlatLayPiece, "url" | "bounds"> & { photo: Blob }
export type SmallPhotoRequest = { task: "copy"; photo: Blob } | { task: "lay"; pieces: PieceToLay[] }
export type SmallPhotoReply = { picture: Blob } | { error: string }

function board(width: number, height: number) {
  const canvas = new OffscreenCanvas(width, height)
  const context = canvas.getContext("2d")
  if (!context) throw new Error("This browser can't draw pictures in the background")
  context.imageSmoothingEnabled = true
  context.imageSmoothingQuality = "high"
  return { canvas, context }
}

type Encoder = { encode(data: Uint8ClampedArray, width: number, height: number, options: object): Uint8Array | null }
let encoder: Promise<Encoder> | null = null

async function loadEncoder(): Promise<Encoder> {
  const address = new URL("/webp/webp_enc.js", self.location.origin).href
  // A file of its own rather than part of the app's code, so that only a
  // browser that needs it downloads it.
  const { default: start } = await import(/* webpackIgnore: true */ /* turbopackIgnore: true */ address)
  return await start({ noInitialRun: true })
}

// Every setting has to be given; all but the quality are libwebp's own.
const SETTINGS = {
  target_size: 0, target_PSNR: 0, method: 4, sns_strength: 50, filter_strength: 60, filter_sharpness: 0,
  filter_type: 1, partitions: 0, segments: 4, pass: 1, show_compressed: 0, preprocessing: 0, autofilter: 0,
  partition_limit: 0, alpha_compression: 1, alpha_filtering: 1, alpha_quality: 100, lossless: 0, exact: 0,
  image_hint: 0, emulate_jpeg_size: 0, thread_level: 0, low_memory: 0, near_lossless: 100, use_delta_palette: 0,
  use_sharp_yuv: 0,
}

async function asWebp({ canvas, context }: ReturnType<typeof board>, quality: number): Promise<Blob> {
  const blob = await canvas.convertToBlob({ type: "image/webp", quality })
  // Safari hands back a PNG, whatever it's asked for.
  if (blob.type === "image/webp") return blob
  encoder ??= loadEncoder()
  const { data, width, height } = context.getImageData(0, 0, canvas.width, canvas.height)
  const bytes = (await encoder).encode(data, width, height, { ...SETTINGS, quality: quality * 100 })
  if (!bytes) throw new Error("The picture couldn't be made any smaller")
  return new Blob([new Uint8Array(bytes)], { type: "image/webp" })
}

async function copy(photo: Blob): Promise<Blob> {
  const bitmap = await createImageBitmap(photo)
  const scale = Math.min(1, COPY_SIDE / Math.max(bitmap.width, bitmap.height))
  const made = board(Math.max(1, Math.round(bitmap.width * scale)), Math.max(1, Math.round(bitmap.height * scale)))
  made.context.drawImage(bitmap, 0, 0, made.canvas.width, made.canvas.height)
  bitmap.close()
  return await asWebp(made, COPY_QUALITY)
}

// Where the garment is in its photo, as components/photoBounds.ts reads it.
function measure(photo: ImageBitmap) {
  const aspect = photo.width / photo.height
  const width = Math.max(1, Math.min(BOUNDS_READ_AT, photo.width))
  const height = Math.max(1, Math.round(width / aspect))
  const { context } = board(width, height)
  context.drawImage(photo, 0, 0, width, height)
  return boundsIn(context.getImageData(0, 0, width, height).data, width, height, aspect)
}

// The outfit as components/FlatLay.tsx draws it, bar the shadow round the
// outside, which the page still adds, since it's not the same in the dark.
// Where one piece lies over another, its edge is marked here, with a soft
// shadow and a hair of light that between them show on black and on white.
async function lay(pieces: PieceToLay[]): Promise<Blob> {
  const photos = new Map<string, ImageBitmap>()
  for (const piece of pieces) photos.set(piece.id, await createImageBitmap(piece.photo))
  const placed = arrangeFlatLay(pieces.map(({ photo, ...piece }) => ({ ...piece, url: "", bounds: photo && measure(photos.get(piece.id)!) })))
  const made = board(PICTURE.width, PICTURE.height)
  const { context } = made
  // What a pixel on an outfit's card comes to here.
  const pixel = PICTURE.width / 240

  for (const piece of placed.toSorted((a, b) => a.z - b.z)) {
    const photo = photos.get(piece.id)!
    const box = piece.image ?? piece
    const [boxWidth, boxHeight] = [(box.width / 100) * PICTURE.width, (box.height / 100) * PICTURE.height]
    // Fitted in its box, as object-contain and object-position do.
    const scale = Math.min(boxWidth / photo.width, boxHeight / photo.height)
    const [width, height] = [photo.width * scale, photo.height * scale]
    const [acrossAt, downAt] = (piece.image ? "50% 50%" : piece.position).split(" ").map((part) => parseFloat(part) / 100)
    const [left, top] = [(boxWidth - width) * acrossAt - boxWidth / 2, (boxHeight - height) * downAt - boxHeight / 2]

    context.save()
    context.translate((box.left / 100) * PICTURE.width + boxWidth / 2, (box.top / 100) * PICTURE.height + boxHeight / 2)
    context.rotate((piece.rotate * Math.PI) / 180)
    if (piece.flip) context.scale(-1, 1)
    // Only over what's there already.
    context.globalCompositeOperation = "source-atop"
    context.shadowColor = "rgba(0, 0, 0, 0.34)"
    context.shadowOffsetY = 3 * pixel
    context.shadowBlur = 10 * pixel
    context.drawImage(photo, left, top, width, height)
    context.shadowColor = "rgba(255, 255, 255, 0.24)"
    context.shadowOffsetY = 0
    context.shadowBlur = 1.2 * pixel
    context.drawImage(photo, left, top, width, height)
    context.shadowColor = "transparent"
    context.globalCompositeOperation = "source-over"
    context.drawImage(photo, left, top, width, height)
    if (piece.behind) {
      // The far shoe of a pair, a shade darker: drawn darker over itself.
      const shade = board(PICTURE.width, PICTURE.height)
      shade.context.setTransform(context.getTransform())
      shade.context.drawImage(photo, left, top, width, height)
      shade.context.globalCompositeOperation = "source-in"
      shade.context.fillStyle = "#000"
      shade.context.fillRect(left - 1, top - 1, width + 2, height + 2)
      context.setTransform(1, 0, 0, 1, 0, 0)
      context.globalAlpha = 0.16
      context.drawImage(shade.canvas, 0, 0)
    }
    context.restore()
  }
  for (const photo of photos.values()) photo.close()
  return await asWebp(made, PICTURE_QUALITY)
}

self.onmessage = async (event: MessageEvent<SmallPhotoRequest>) => {
  const request = event.data
  let reply: SmallPhotoReply
  try {
    reply = { picture: request.task === "copy" ? await copy(request.photo) : await lay(request.pieces) }
  } catch (error) {
    reply = { error: error instanceof Error ? error.message : String(error) }
  }
  self.postMessage(reply)
}
