// The browser side of the photo pipeline, shared by the closet's Add Item form
// (app/page.tsx) and the item page's edit menu (app/item/[id]/page.tsx). Both
// used to carry their own copy of the worker plumbing, kept in sync by hand.
//
// A photo goes through, in order:
//
//   1. app/photoProcessing.worker.ts — background removal, the free colour
//      clean-up (app/photoMath.ts), resize, edge hardening and framing. All on
//      the device; nothing leaves it.
//   2. Optionally, the AI clean-up (convex/enhance.ts): a small copy of the
//      cut-out goes to Google's Nano Banana 3, which redraws it as
//      the product photo a store would show of that side of the piece (laid
//      flat, front or back up), and the result comes back through the worker
//      to be cut out and framed like any other photo.
//
// The plain cut-out from step 1 is always kept. The AI step is allowed to fail
// — not set up, the day's photos used up (convex/aiBudget.ts), a picture that won't cut out
// — and when it does, the piece simply keeps its plain cut-out.

import { ConvexError } from "convex/values"
import type { Id } from "@/convex/_generated/dataModel"
import type { PhotoSide } from "@/convex/enhance"
import type { Backdrop } from "./photoMath"

// Where the background-removal model's files are served from. Self-hosted in
// public/bg-removal so the model loads from this origin rather than a CDN.
export const BG_REMOVAL_PUBLIC_PATH = "/bg-removal/"

type Shape = { coverage: number; aspect: number }
type AiInput = { blob: Blob; backdrop: Backdrop }
type WorkerReply = { blob?: Blob; shape?: Shape; aiInput?: AiInput; error?: string }

// Spins up a fresh worker per call (rather than one shared worker) so
// concurrent uploads — e.g. submitting a second Add Item while an earlier one
// is still processing, which the pendingUploads list explicitly supports —
// can never cross-talk with each other's postMessage responses. Worker
// start-up cost is negligible next to the model inference it's about to run.
function runPhotoTask(message: Record<string, unknown>): Promise<WorkerReply> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL("./photoProcessing.worker.ts", import.meta.url), {
      type: "module",
    })
    worker.onmessage = (event: MessageEvent<WorkerReply>) => {
      worker.terminate()
      if (event.data?.error) reject(new Error(event.data.error))
      else resolve(event.data)
    }
    worker.onerror = (event: ErrorEvent) => {
      worker.terminate()
      reject(event.error ?? new Error(event.message))
    }
    worker.postMessage(message)
  })
}

// Only ever read inside a function: this module is imported by pages that
// also render on the server, where `window` doesn't exist.
function bgRemovalPath(): string {
  return `${window.location.origin}${BG_REMOVAL_PUBLIC_PATH}`
}

/**
 * A picture as it's to be kept, without what a camera writes into one: where
 * it was taken, and on what. For the ones that aren't cut out, which leaves
 * that behind anyway: a photo of a size chart. A PNG, most likely a
 * screenshot, stays one, so its small print stays sharp.
 */
export async function withoutCameraData(file: Blob): Promise<Blob> {
  return await smallCopy(file, 3000, file.type === "image/png" ? "image/png" : "image/jpeg")
}

/**
 * A small JPEG copy of a photo, for a quick look by AI before anything is
 * saved: the Add Item form's category check (checkCategory in
 * convex/analyze.ts). On white, in case the photo has transparent parts.
 */
export async function smallJpeg(file: Blob, maxSide = 640): Promise<Blob> {
  return await smallCopy(file, maxSide, "image/jpeg")
}

async function smallCopy(file: Blob, maxSide: number, type: "image/jpeg" | "image/png"): Promise<Blob> {
  const bitmap = await createImageBitmap(file)
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height))
  const canvas = document.createElement("canvas")
  canvas.width = Math.max(1, Math.round(bitmap.width * scale))
  canvas.height = Math.max(1, Math.round(bitmap.height * scale))
  const context = canvas.getContext("2d")
  if (!context) throw new Error("This browser can't draw the photo")
  context.fillStyle = "#ffffff"
  context.fillRect(0, 0, canvas.width, canvas.height)
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  bitmap.close()
  return await toBlob(canvas, type)
}

const toBlob = (canvas: HTMLCanvasElement, type: "image/jpeg" | "image/png"): Promise<Blob> =>
  new Promise((resolve, reject) =>
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error("Couldn't make a small copy of the photo"))),
      type,
      0.85
    )
  )

/** The middle of a photo as a square JPEG: a profile's picture, shown in a circle. */
export async function squareJpeg(file: Blob, side = 512): Promise<Blob> {
  const bitmap = await createImageBitmap(file)
  const across = Math.min(bitmap.width, bitmap.height)
  const canvas = document.createElement("canvas")
  canvas.width = canvas.height = Math.max(1, Math.min(side, across))
  const context = canvas.getContext("2d")
  if (!context) throw new Error("This browser can't draw the photo")
  context.fillStyle = "#ffffff"
  context.fillRect(0, 0, canvas.width, canvas.height)
  const [left, top] = [(bitmap.width - across) / 2, (bitmap.height - across) / 2]
  context.drawImage(bitmap, left, top, across, across, 0, 0, canvas.width, canvas.height)
  bitmap.close()
  return await toBlob(canvas, "image/jpeg")
}

// The AI clean-up (ENHANCE PHOTOS), on Nano Banana 3 (convex/enhance.ts).
// false hides its switches and buttons and enhances no new photo; photos
// already enhanced keep their ORIGINAL / ENHANCED switch either way.
export const ENHANCE_ENABLED = true

export type GenerateUploadUrl = () => Promise<string>

export type EnhancePhoto = (args: {
  image: ArrayBuffer
  backdrop: Backdrop
  category: string
  subcategory?: string
  side: PhotoSide
}) => Promise<{ url: string }>

type CleanUpOptions = {
  category: string
  subcategory?: string
  // Which side of the piece the photo is of: the clean-up makes the product
  // photo of that side.
  side: PhotoSide
  enhancePhoto: EnhancePhoto
  generateUploadUrl: GenerateUploadUrl
}

export async function uploadImage(
  generateUploadUrl: GenerateUploadUrl,
  blob: Blob
): Promise<Id<"_storage">> {
  const uploadUrl = await generateUploadUrl()
  const result = await fetch(uploadUrl, {
    method: "POST",
    headers: { "Content-Type": blob.type || "image/png" },
    body: blob,
  })
  if (!result.ok) throw new Error(`Upload failed (HTTP ${result.status})`)
  const { storageId } = await result.json()
  return storageId
}

// A cleaned-up picture is only kept if it still cut out like a piece. It's
// laid out anew, as a store's product photo (convex/enhance.ts): a folded
// pair of trousers comes back full length, a crumpled hoodie squared up. So
// its share of its frame and its shape aren't expected to match the photo's,
// only to be in the same range. Every cut-out is framed identically
// (cropToContent in the worker), so the two compare, and a cut-out that lost
// most of the piece, or kept the model's backdrop with it, is a long way out
// on one or the other: then the original is better than half a shirt.
export function plausibleCutout(original: Shape, cleaned: Shape): boolean {
  const coverage = cleaned.coverage / original.coverage
  const aspect = cleaned.aspect / original.aspect
  return coverage >= 0.4 && coverage <= 2.5 && aspect >= 0.33 && aspect <= 3
}

// Why the server wouldn't, in its own words where it gave some (the day's
// enhanced photos are used up, convex/aiBudget.ts).
export const reasonOf = (error: unknown): string =>
  error instanceof ConvexError && typeof error.data === "string"
    ? error.data
    : error instanceof Error
      ? error.message
      : String(error)

async function cleanUp(
  aiInput: AiInput,
  original: Shape,
  options: CleanUpOptions
): Promise<Id<"_storage">> {
  const { url } = await options.enhancePhoto({
    image: await aiInput.blob.arrayBuffer(),
    backdrop: aiInput.backdrop,
    category: options.category,
    subcategory: options.subcategory,
    side: options.side,
  })
  const response = await fetch(url)
  if (!response.ok) throw new Error(`Couldn't download the cleaned-up photo (HTTP ${response.status})`)
  const finished = await runPhotoTask({
    task: "finish",
    file: await response.blob(),
    publicPath: bgRemovalPath(),
    category: options.category,
    subcategory: options.subcategory,
  })
  if (!finished.blob || !finished.shape) throw new Error("The cleaned-up photo couldn't be processed")
  if (!plausibleCutout(original, finished.shape)) {
    throw new Error("The cleaned-up photo didn't cut out cleanly, so the original was kept")
  }
  return await uploadImage(options.generateUploadUrl, finished.blob)
}

export type ProcessedPhoto = {
  /** The photo to show — the cleaned-up one when there is one. */
  imageId: Id<"_storage">
  /** Both set only when a cleaned-up version was made. */
  originalImageId?: Id<"_storage">
  enhancedImageId?: Id<"_storage">
  /** Why the clean-up didn't happen, when it was asked for and failed. */
  enhanceError?: string
}

/**
 * Cuts out and uploads a new photo. `enhance`, when it's asked for, then makes
 * the AI clean-up of it: apart, as it takes a good deal longer, for a piece's
 * edit menu to save the photo and close meanwhile.
 */
export async function cutOutPhoto(
  file: File,
  options: CleanUpOptions & { enhance: boolean }
): Promise<{ imageId: Id<"_storage">; enhance: (() => Promise<Id<"_storage">>) | null }> {
  const processed = await runPhotoTask({
    task: "process",
    file,
    publicPath: bgRemovalPath(),
    prepareAiInput: options.enhance,
    category: options.category,
    subcategory: options.subcategory,
  })
  const { blob, aiInput, shape } = processed
  if (!blob) throw new Error("Photo processing returned nothing")
  const imageId = await uploadImage(options.generateUploadUrl, blob)
  return { imageId, enhance: options.enhance && aiInput && shape ? () => cleanUp(aiInput, shape, options) : null }
}

/**
 * Processes and uploads a new photo. With `enhance`, also makes the AI
 * clean-up — and if that fails for any reason, returns the plain cut-out
 * with the reason, rather than failing the upload.
 */
export async function processPhoto(
  file: File,
  options: CleanUpOptions & { enhance: boolean }
): Promise<ProcessedPhoto> {
  const { imageId: originalImageId, enhance } = await cutOutPhoto(file, options)
  if (!enhance) return { imageId: originalImageId }

  try {
    const enhancedImageId = await enhance()
    return { imageId: enhancedImageId, originalImageId, enhancedImageId }
  } catch (err) {
    console.error("Photo clean-up failed; keeping the plain cut-out.", err)
    return {
      imageId: originalImageId,
      enhanceError: reasonOf(err),
    }
  }
}

/**
 * Makes the AI clean-up of a photo that's already saved — its plain cut-out,
 * at `sourceUrl` — and uploads it. Throws with a readable reason on failure;
 * nothing is saved in that case.
 */
export async function enhanceSavedPhoto(
  sourceUrl: string,
  options: CleanUpOptions
): Promise<Id<"_storage">> {
  const response = await fetch(sourceUrl)
  if (!response.ok) throw new Error(`Couldn't load the current photo (HTTP ${response.status})`)
  const prepared = await runPhotoTask({ task: "prepare", file: await response.blob() })
  if (!prepared.aiInput || !prepared.shape) throw new Error("The current photo couldn't be prepared")
  return await cleanUp(prepared.aiInput, prepared.shape, options)
}
