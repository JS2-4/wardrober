/// <reference lib="webworker" />

// This worker exists so background removal — and the resize/edge-cleanup/
// crop steps that follow it — never run on the main thread at all.
//
// Without this, @imgly/background-removal blocks the main thread by
// default: its own worker-proxying option (proxyToWorker) only actually
// takes effect when device is set to "gpu" AND the browser supports
// WebGPU (confirmed by reading the library's own source — proxyToWorker
// is silently ignored on the default "cpu" device). On CPU, or in any
// browser without WebGPU, its model inference always runs synchronously
// wherever it's called from — which is exactly what was freezing the page
// for a few seconds per upload even after the self-hosted-assets fix.
// Running the whole pipeline inside this dedicated worker instead
// guarantees the page stays clickable and animations keep running during
// every upload, regardless of GPU/WebGPU support.
//
// The library itself is worker-safe: its internal createCanvas() helper
// prefers OffscreenCanvas whenever it's available (which it is, inside a
// worker) and only falls back to document.createElement("canvas") — which
// would fail here — when OffscreenCanvas is missing. Same for
// createImageBitmap, fetch, and navigator.gpu/navigator.hardwareConcurrency
// — all available in a worker's global scope, so no code here needs any
// window/document-only API.
//
// Four jobs come through here (see app/photoPipeline.ts for the callers):
//
//   cut      a new photo: cut-out and resize, which is nearly all of the
//            wait, and the same whatever kind of piece it's of, so it can
//            start before anyone's said
//   process  and what comes after, which isn't: gaps put back, free colour
//            clean-up, edges, crop — and, when the AI clean-up is on, the
//            small copy it's sent
//   finish   the AI's cleaned-up picture: cut out and framed like any other
//   prepare  an already-saved cut-out, turned into that small copy, for
//            cleaning up a piece from before its photos were kept as taken

import type { Mask } from "./byPhone"
import {
  AI_INPUT_FALLBACK_SIDE,
  AI_INPUT_MAX_SIDE,
  type Backdrop,
  applyWhiteBalance,
  chooseBackdrop,
  estimateWhiteBalance,
  firmAlpha,
  fitWithin,
  unsharpMask,
} from "./photoMath"
import { clearSlivers, cutOutCleanly, fillGaps, gapRuleFor, softenEdges } from "./matte"

// Same idea as the resize/edge-cleanup/crop helpers that used to live
// directly in app/page.tsx and app/item/[id]/page.web.tsx — identical logic,
// just built on OffscreenCanvas instead of a real <canvas> element, since
// document doesn't exist in a worker.

// Claude's vision API (convex/analyze.ts) caps images at 10MB, and a
// transparent PNG straight off a phone camera can blow past that easily.
// Shrinks so the longest edge is at most maxDimension; never enlarges.
const CUT_OUT_SIDE = 1568
async function resizeImage(blob: Blob, maxDimension = CUT_OUT_SIDE): Promise<Blob> {
  const bitmap = await createImageBitmap(blob)
  const scale = Math.min(1, maxDimension / Math.max(bitmap.width, bitmap.height))
  if (scale >= 1) {
    bitmap.close()
    return blob
  }
  const width = Math.round(bitmap.width * scale)
  const height = Math.round(bitmap.height * scale)
  const canvas = new OffscreenCanvas(width, height)
  const ctx = canvas.getContext("2d") as OffscreenCanvasRenderingContext2D
  ctx.drawImage(bitmap, 0, 0, width, height)
  bitmap.close()
  return await canvas.convertToBlob({ type: "image/png" })
}

// A photo with its background taken out, no bigger than CUT_OUT_SIDE. By the
// phone, where it's asked to and can (./byPhone.ts), or by the model.
async function cutOut(photo: Blob, { publicPath, byPhone }: { publicPath: string; byPhone?: boolean }): Promise<{ blob: Blob; byPhone: boolean }> {
  const quick = byPhone ? await cutOutByPhone(photo) : null
  if (quick) return { blob: quick, byPhone: true }
  // Only loaded when it's needed: the phone's has no use for it.
  const { removeBackground } = await import("@imgly/background-removal")
  const removedBgBlob = await removeBackground(photo, { publicPath, output: { format: "image/png" } })
  return { blob: await resizeImage(removedBgBlob), byPhone: false }
}

// The photo as it is, with how much of each pixel the phone says is the piece
// as how solid it is: what the model's would be, so all that comes after is
// the same for both. null for the model to do it: there's no answer, or it's
// that nothing is the piece, or everything.
async function cutOutByPhone(photo: Blob): Promise<Blob | null> {
  const bitmap = await createImageBitmap(photo)
  const { width, height } = fitWithin(bitmap.width, bitmap.height, CUT_OUT_SIDE)
  const canvas = new OffscreenCanvas(width, height)
  const ctx = canvas.getContext("2d", { willReadFrequently: true }) as OffscreenCanvasRenderingContext2D
  ctx.imageSmoothingQuality = "high"
  ctx.drawImage(bitmap, 0, 0, width, height)
  bitmap.close()
  const mask = await askThePhone(await canvas.convertToBlob({ type: "image/jpeg", quality: 0.92 }))
  if (!mask) return null
  const alpha = mask.width === width && mask.height === height ? mask.alpha : resizeMask(mask, width, height)
  const image = ctx.getImageData(0, 0, width, height)
  let piece = 0
  for (let i = 0; i < alpha.length; i++) {
    image.data[i * 4 + 3] = alpha[i]
    if (alpha[i] >= 128) piece++
  }
  const share = piece / alpha.length
  return share > LEAST_PIECE && share < MOST_PIECE ? await toPng(image) : null
}
const LEAST_PIECE = 0.005
const MOST_PIECE = 0.97

function resizeMask(mask: Mask, width: number, height: number): Uint8Array {
  const from = new OffscreenCanvas(mask.width, mask.height)
  const pixels = new ImageData(mask.width, mask.height)
  for (let i = 0; i < mask.alpha.length; i++) pixels.data[i * 4 + 3] = mask.alpha[i]
  ;(from.getContext("2d") as OffscreenCanvasRenderingContext2D).putImageData(pixels, 0, 0)
  const to = new OffscreenCanvas(width, height).getContext("2d", { willReadFrequently: true }) as OffscreenCanvasRenderingContext2D
  to.imageSmoothingQuality = "high"
  to.drawImage(from, 0, 0, width, height)
  const { data } = to.getImageData(0, 0, width, height)
  return Uint8Array.from({ length: width * height }, (_, i) => data[i * 4 + 3])
}

// Only the page can ask the phone anything, so it's asked for this, and sends
// the answer back (runPhotoTask in ./photoPipeline.ts).
let answered: (mask: Mask | null) => void = () => {}
function askThePhone(toCutOut: Blob): Promise<Mask | null> {
  return new Promise((resolve) => {
    answered = resolve
    self.postMessage({ toCutOut })
  })
}

// The model's edge, made a short clean ramp with the piece's own colour
// (softenEdges in ./matte). Every pixel used to be snapped to fully there or
// fully gone at 200, to keep the backdrop's grey out of the soft edge; that
// cut edges like scissors and dropped thin parts the model was less sure of.
async function cleanEdges(blob: Blob): Promise<Blob> {
  const image = await readPixels(blob)
  softenEdges(image)
  return await toPng(image)
}

// The gaps the model cut inside a piece, put back from the photo where
// they're the piece rather than the backdrop (fillGaps in ./matte), and the
// backdrop it left between a belt's two turns taken out (clearSlivers).
// `photo` is what the model was given, drawn at the cut-out's size.
async function repairGaps(cutout: Blob, photo: Blob, { category, subcategory }: { category?: string; subcategory?: string }): Promise<Blob> {
  const image = await readPixels(cutout)
  const original = await readPixels(photo, image)
  const { filled } = fillGaps(image, original, gapRuleFor(category, subcategory))
  const cleared = subcategory === "BELTS" ? clearSlivers(image, original) : 0
  return filled + cleared > 0 ? await toPng(image) : cutout
}

async function toPng(image: ImageData): Promise<Blob> {
  const canvas = new OffscreenCanvas(image.width, image.height)
  const ctx = canvas.getContext("2d") as OffscreenCanvasRenderingContext2D
  ctx.putImageData(image, 0, 0)
  return await canvas.convertToBlob({ type: "image/png" })
}

// The model only reads PNG, JPEG and WebP, and fails on anything else with
// "Invalid format" (an AVIF saved from a shop's site, say). Anything else
// the browser can open is handed over as a PNG.
const MODEL_READS = new Set(["image/png", "image/jpeg", "image/jpg", "image/webp"])
async function readable(file: Blob): Promise<Blob> {
  if (MODEL_READS.has(file.type)) return file
  const bitmap = await createImageBitmap(file)
  const canvas = new OffscreenCanvas(bitmap.width, bitmap.height)
  const ctx = canvas.getContext("2d") as OffscreenCanvasRenderingContext2D
  ctx.drawImage(bitmap, 0, 0)
  bitmap.close()
  return await canvas.convertToBlob({ type: "image/png" })
}

// After background removal, the garment often sits in the middle of a huge
// transparent canvas. This scans the alpha channel for the bounding box of
// actual (non-transparent) content and re-frames the image to that box plus a
// fixed margin, so every processed photo ends up with its garment occupying
// the SAME fraction of its canvas — which is what makes tiles in the grid
// render at consistent sizes.
//
// That guarantee is the point, and it's what the previous version got wrong.
// It padded by widening the crop rectangle read out of the SOURCE photo, then
// clamped that rectangle to the source's edges:
//
//     symPadX = Math.min(padX, leftRoom, rightRoom)
//
// So the padding was best-effort. A photo shot with lots of whitespace had
// room to give and got the full 12%; a photo shot tight had none and got ~0.
// Measured on the two extremes, the first ends up with the garment filling
// 80.7% of its canvas and the second 99.2% — so two pieces in the same
// category, at the same scale value, render ~24% different in size. That was
// the cause of one tile in a row looking bigger than its neighbours, not
// anything about the category or the garment's shape.
//
// The fix is to stop treating padding as something that has to be found in
// the source. The output canvas is simply built larger than the content and
// the content drawn into the middle of it; the margin is transparent pixels
// that never needed to exist in the original. Centred by construction on both
// axes, so the old off-centre correction isn't needed either.
async function cropToContent(blob: Blob, paddingPercent = 0.12): Promise<Blob> {
  const bitmap = await createImageBitmap(blob)
  const width = bitmap.width
  const height = bitmap.height
  const canvas = new OffscreenCanvas(width, height)
  const ctx = canvas.getContext("2d") as OffscreenCanvasRenderingContext2D
  ctx.drawImage(bitmap, 0, 0)
  bitmap.close()

  const { data } = ctx.getImageData(0, 0, width, height)

  let minX = width
  let minY = height
  let maxX = 0
  let maxY = 0

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const alpha = data[(y * width + x) * 4 + 3]
      if (alpha > 0) {
        if (x < minX) minX = x
        if (x > maxX) maxX = x
        if (y < minY) minY = y
        if (y > maxY) maxY = y
      }
    }
  }

  // Fully transparent image (background removal found nothing) — bail out
  // and leave the image as-is rather than crashing on an invalid crop.
  if (minX > maxX || minY > maxY) {
    return await canvas.convertToBlob({ type: "image/png" })
  }

  const contentWidth = maxX - minX + 1
  const contentHeight = maxY - minY + 1
  const padX = Math.round(contentWidth * paddingPercent)
  const padY = Math.round(contentHeight * paddingPercent)

  // Output is exactly the content plus a full margin on all four sides, every
  // time — never clamped to what the source happened to have spare. At the
  // default 12% that fixes the garment at 1 / 1.24 = 80.6% of the canvas on
  // both axes for every photo that passes through here.
  const cropWidth = contentWidth + padX * 2
  const cropHeight = contentHeight + padY * 2

  const cropCanvas = new OffscreenCanvas(cropWidth, cropHeight)
  const cropCtx = cropCanvas.getContext("2d") as OffscreenCanvasRenderingContext2D
  // Source rect is the content box exactly; destination is inset by the
  // margin. Everything outside stays as the canvas was born — transparent.
  cropCtx.drawImage(
    canvas,
    minX,
    minY,
    contentWidth,
    contentHeight,
    padX,
    padY,
    contentWidth,
    contentHeight
  )

  return await cropCanvas.convertToBlob({ type: "image/png" })
}

// At its own size, or another picture's, to be held up against that.
async function readPixels(blob: Blob, size?: { width: number; height: number }): Promise<ImageData> {
  const bitmap = await createImageBitmap(blob)
  const canvas = new OffscreenCanvas(size?.width ?? bitmap.width, size?.height ?? bitmap.height)
  const ctx = canvas.getContext("2d", { willReadFrequently: true }) as OffscreenCanvasRenderingContext2D
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  bitmap.close()
  return ctx.getImageData(0, 0, canvas.width, canvas.height)
}

// A small copy of the photo as taken, kept for the white balance: background
// removal is about to throw away the surroundings, and the surroundings are
// where the colour of the light shows.
async function surroundings(file: Blob): Promise<{ data: Uint8ClampedArray; width: number; height: number }> {
  const bitmap = await createImageBitmap(file)
  const { width, height } = fitWithin(bitmap.width, bitmap.height, 256)
  const canvas = new OffscreenCanvas(width, height)
  const ctx = canvas.getContext("2d", { willReadFrequently: true }) as OffscreenCanvasRenderingContext2D
  ctx.drawImage(bitmap, 0, 0, width, height)
  bitmap.close()
  return { data: ctx.getImageData(0, 0, width, height).data, width, height }
}

// The free colour pass: white balance (only when the photo proves there's a
// cast to remove — see estimateWhiteBalance in ./photoMath) and a light,
// edge-aware sharpen. Runs before the edges are cleaned up, so the sharpen's
// alpha weighting still sees the soft edge it's designed around.
async function colourCleanup(
  cutout: Blob,
  original: { data: Uint8ClampedArray; width: number; height: number }
): Promise<Blob> {
  const image = await readPixels(cutout)
  const verdict = estimateWhiteBalance(original.data, original.width, original.height, image.data)
  if (verdict.kind === "CORRECT") applyWhiteBalance(image.data, verdict.balance.gains)
  unsharpMask(image.data, image.width, image.height)
  const canvas = new OffscreenCanvas(image.width, image.height)
  const ctx = canvas.getContext("2d") as OffscreenCanvasRenderingContext2D
  ctx.putImageData(image, 0, 0)
  return await canvas.convertToBlob({ type: "image/png" })
}

// How much of the framed picture is the piece, and its shape. Every cut-out
// is framed the same way (cropToContent), so two pictures of the same piece
// should agree on both — which is how a cleaned-up picture that didn't cut
// out properly gets caught before it's saved. See app/photoPipeline.ts.
async function measure(blob: Blob): Promise<{ coverage: number; aspect: number }> {
  const image = await readPixels(blob)
  let opaque = 0
  for (let i = 3; i < image.data.length; i += 4) if (image.data[i] > 0) opaque++
  return { coverage: opaque / (image.width * image.height), aspect: image.width / image.height }
}

// What the AI clean-up is sent: the finished cut-out on a plain backdrop,
// up to AI_INPUT_MAX_SIDE on either side, its see-through edges firmed up
// first (firmAlpha in ./photoMath) so the AI isn't shown a pale stripe that
// isn't there. The saved cut-out keeps its own edges.
//
// The backdrop is chosen against the piece (chooseBackdrop in ./photoMath),
// because the picture that comes back has to go through background removal
// again, and that needs contrast. A white tee on white is close to invisible
// to it, the commonest piece of clothing there is on the commonest product
// background there is. The final picture is a cut-out either way, so the
// backdrop never shows.
async function makeAiInput(cutout: Blob): Promise<{ blob: Blob; backdrop: Backdrop }> {
  const pixels = await readPixels(cutout)
  const backdrop = chooseBackdrop(pixels.data)
  const light = backdrop === "GREY"
  firmAlpha(pixels.data)
  const firmed = new OffscreenCanvas(pixels.width, pixels.height)
  ;(firmed.getContext("2d") as OffscreenCanvasRenderingContext2D).putImageData(pixels, 0, 0)

  // JPEG: Convex byte arguments have to stay under 1MB. A high-quality JPEG
  // usually fits easily; a very busy photo steps down in quality, and failing
  // that goes smaller.
  async function encode(maxSide: number): Promise<Blob> {
    const { width, height } = fitWithin(pixels.width, pixels.height, maxSide)
    const canvas = new OffscreenCanvas(width, height)
    const ctx = canvas.getContext("2d") as OffscreenCanvasRenderingContext2D
    ctx.fillStyle = light ? "#8c8c8c" : "#ffffff"
    ctx.fillRect(0, 0, width, height)
    ctx.imageSmoothingQuality = "high"
    ctx.drawImage(firmed, 0, 0, width, height)
    let blob = await canvas.convertToBlob({ type: "image/jpeg", quality: 0.92 })
    for (const quality of [0.85, 0.75, 0.6]) {
      if (blob.size < 900_000) break
      blob = await canvas.convertToBlob({ type: "image/jpeg", quality })
    }
    return blob
  }
  let blob = await encode(AI_INPUT_MAX_SIDE)
  if (blob.size >= 900_000) blob = await encode(AI_INPUT_FALLBACK_SIDE)
  return { blob, backdrop }
}

// category and subcategory say what kind of piece it is, for how readily a
// gap inside it is put back (gapRuleFor in ./matte).
type Request =
  | { task: "cut"; file: Blob; publicPath: string; byPhone?: boolean }
  | { task: "process"; file: Blob; cutout: Blob; prepareAiInput?: boolean; category?: string; subcategory?: string }
  | { task: "finish"; file: Blob; publicPath: string; byPhone?: boolean; category?: string; subcategory?: string }
  | { task: "prepare"; file: Blob }

// Each worker handles one request (see runPhotoTask in app/photoPipeline.ts,
// which creates a fresh worker per job — so there's never more than one job in
// flight on a given worker instance, and no request-id bookkeeping is needed
// here). Posts back the result, or { error } on failure; and may ask for the
// phone's answer on the way, which is what comes with a `mask`.
self.onmessage = async (event: MessageEvent) => {
  if ("mask" in event.data) return answered(event.data.mask)
  const request = event.data as Request
  try {
    if (request.task === "prepare") {
      self.postMessage({
        aiInput: await makeAiInput(request.file),
        shape: await measure(request.file),
      })
      return
    }

    if (request.task === "finish") {
      // The model's picture was lit as a product shot already, so it skips
      // the colour pass: white-balancing it again would correct a correction.
      const photo = await readable(request.file)
      const { blob: resizedBlob, byPhone } = await cutOut(photo, request)
      const repairedBlob = await repairGaps(resizedBlob, photo, request)
      const edgedBlob = await cleanEdges(repairedBlob)
      const edged = await readPixels(edgedBlob)
      const clean = cutOutCleanly(edged, await readPixels(photo, edged))
      const finalBlob = await cropToContent(edgedBlob)
      self.postMessage({ blob: finalBlob, shape: await measure(finalBlob), clean, byPhone })
      return
    }

    if (request.task === "cut") {
      self.postMessage(await cutOut(await readable(request.file), request))
      return
    }

    const photo = await readable(request.file)
    const original = await surroundings(photo)
    const repairedBlob = await repairGaps(request.cutout, photo, request)
    const cleanedBlob = await colourCleanup(repairedBlob, original)
    const edgedBlob = await cleanEdges(cleanedBlob)
    const finalBlob = await cropToContent(edgedBlob)
    self.postMessage({
      blob: finalBlob,
      shape: await measure(finalBlob),
      aiInput: request.prepareAiInput ? await makeAiInput(finalBlob) : undefined,
    })
  } catch (err) {
    self.postMessage({ error: err instanceof Error ? err.message : String(err) })
  }
}

export {}
