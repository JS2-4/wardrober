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
//      to be cut out and framed like any other photo. The piece is saved with
//      its plain cut-out first, and this comes after, whatever's on the screen
//      (components/Enhancements.tsx).
//
// The plain cut-out from step 1 is always kept. The AI step is allowed to fail
// — not set up, the day's photos used up (convex/aiBudget.ts), a picture that won't cut out
// — and when it does, the piece simply keeps its plain cut-out.

import { ConvexError } from "convex/values"
import type { Id } from "@/convex/_generated/dataModel"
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
// already enhanced can be switched back and forth either way.
export const ENHANCE_ENABLED = true

export type GenerateUploadUrl = () => Promise<string>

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
//
// A belt's is only held to being something: laid out straight, or in a heap,
// in the photo, it's wound round twice in what comes back, which is nothing
// like the shape.
export function plausibleCutout(original: Shape, cleaned: Shape, subcategory?: string): boolean {
  const coverage = cleaned.coverage / original.coverage
  const aspect = cleaned.aspect / original.aspect
  if (subcategory === "BELTS") return coverage >= 0.15 && coverage <= 12 && cleaned.coverage < 0.9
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

/** What came back can't be used, however often it's tried. */
export class CantUse extends Error {}

/** Cuts out a new photo and uploads it, for a piece to be saved with. */
export async function cutOutPhoto(file: File, { category, subcategory, generateUploadUrl }: { category: string; subcategory?: string; generateUploadUrl: GenerateUploadUrl }): Promise<Id<"_storage">> {
  const { blob } = await runPhotoTask({ task: "process", file, publicPath: bgRemovalPath(), category, subcategory })
  if (!blob) throw new Error("Photo processing returned nothing")
  return await uploadImage(generateUploadUrl, blob)
}

async function photoAt(url: string): Promise<Blob> {
  const response = await fetch(url)
  if (response.status === 404) throw new CantUse("The photo isn't there any more")
  if (!response.ok) throw new Error(`Couldn't load the photo (HTTP ${response.status})`)
  return await response.blob()
}

/** A saved cut-out as it's sent to be enhanced: on a backdrop, with the shape of it. */
export async function photoForAi(url: string): Promise<AiInput & { shape: Shape }> {
  const { aiInput, shape } = await runPhotoTask({ task: "prepare", file: await photoAt(url) })
  if (!aiInput || !shape) throw new Error("The photo couldn't be prepared")
  return { ...aiInput, shape }
}

/** What came back, cut out and framed like any other photo, if it still looks like the piece it's `original` of. */
export async function finishedPhoto(url: string, original: Shape | null, { category, subcategory }: { category: string; subcategory?: string }): Promise<Blob> {
  const finished = await runPhotoTask({ task: "finish", file: await photoAt(url), publicPath: bgRemovalPath(), category, subcategory })
  if (!finished.blob || !finished.shape) throw new Error("The cleaned-up photo couldn't be processed")
  if (original && !plausibleCutout(original, finished.shape, subcategory)) {
    throw new CantUse("The cleaned-up photo didn't cut out cleanly, so the original was kept")
  }
  return finished.blob
}
