// The browser side of the photo pipeline, shared by the closet's Add Item form
// (app/page.tsx) and the item page's edit menu (app/item/[id]/page.tsx). Both
// used to carry their own copy of the worker plumbing, kept in sync by hand.
//
// It starts on a photo as soon as it's picked (useHeadStart), since that's a
// few seconds of work and there's a name and a type to fill in meanwhile: by
// the time it's saved, most of the wait is over. One that's taken out of the
// form again is let go of.
//
// A photo goes through, in order:
//
//   1. app/photoProcessing.worker.ts — background removal, the free colour
//      clean-up (app/photoMath.ts), resize, edge hardening and framing. All on
//      the device; nothing leaves it. In the iPhone app, iOS takes the
//      background out where it can (./byPhone.ts), and the rest is the same.
//   2. Optionally, the AI clean-up (convex/enhance.ts): the photo as it was
//      taken goes to Google's Nano Banana 3, which redraws it as
//      the product photo a store would show of that side of the piece (laid
//      flat, front or back up), and the result comes back through the worker
//      to be cut out and framed like any other photo.
//
// With step 2, the piece is saved with only the photo as it was taken, so that
// the two go on at once, whatever's on the screen (components/Enhancements.tsx,
// app/cutOuts.ts), and it has its loading silhouette till the photo it's to
// show is there. Without, it's cut out first and saved with that.
//
// The photo as it was taken is kept with the piece, for enhancing it later or
// again (asTaken), and nobody but its owner is ever given it.
//
// The plain cut-out from step 1 is always kept. The AI step is allowed to fail
// — not set up, the day's photos used up (convex/aiBudget.ts), a picture that won't cut out
// — and when it does, the piece simply keeps its plain cut-out.

import { useEffect } from "react"
import { ConvexError } from "convex/values"
import type { Id } from "../convex/_generated/dataModel"
import { maskByPhone, phoneCutsOut } from "./byPhone"
import { type Backdrop, TAKEN_MAX_SIDE } from "./photoMath"

// Where the background-removal model's files are served from. Self-hosted in
// public/bg-removal so the model loads from this origin rather than a CDN.
export const BG_REMOVAL_PUBLIC_PATH = "/bg-removal/"

type Shape = { coverage: number; aspect: number }
type AiInput = { blob: Blob; backdrop: Backdrop }
type WorkerReply = { blob?: Blob; shape?: Shape; clean?: boolean; byPhone?: boolean; aiInput?: AiInput; error?: string; toCutOut?: Blob }

// Spins up a fresh worker per call (rather than one shared worker) so
// concurrent uploads — e.g. submitting a second Add Item while an earlier one
// is still processing, which the pendingUploads list explicitly supports —
// can never cross-talk with each other's postMessage responses. Worker
// start-up cost is negligible next to the model inference it's about to run.
function runPhotoTask(message: Record<string, unknown>, notWanted?: AbortSignal): Promise<WorkerReply> {
  return new Promise((resolve, reject) => {
    if (notWanted?.aborted) return reject(new NotWanted())
    const worker = new Worker(new URL("./photoProcessing.worker.ts", import.meta.url), {
      type: "module",
    })
    const stop = (why: Error) => {
      worker.terminate()
      clearTimeout(lost)
      reject(why)
    }
    const lost = setTimeout(() => stop(new Error("It took too long")), LOST_MS)
    notWanted?.addEventListener("abort", () => stop(new NotWanted()), { once: true })
    worker.onmessage = (event: MessageEvent<WorkerReply>) => {
      // Something for the phone to do, which only the page can ask it.
      if (event.data?.toCutOut) {
        void maskByPhone(event.data.toCutOut).then((mask) => worker.postMessage({ mask }, mask ? [mask.alpha.buffer] : []))
        return
      }
      worker.terminate()
      clearTimeout(lost)
      if (event.data?.error) reject(new Error(event.data.error))
      else resolve(event.data)
    }
    worker.onerror = (event: ErrorEvent) => stop(event.error ?? new Error(event.message))
    worker.postMessage(message)
  })
}

// A phone can stop a page's work without saying so. One that takes longer than
// this has been lost, and mustn't hold up the rest.
const LOST_MS = 150_000
class NotWanted extends Error {}

// What takes the cut-out model is done one at a time, whoever asks: a phone
// hasn't the memory for two of it, and they'd each take twice as long. What's
// been saved goes ahead of what's only been picked.
const line: { saved: () => boolean; start: () => Promise<void> }[] = []
let working = false
function inTurn<T>(saved: () => boolean, work: () => Promise<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    line.push({ saved, start: () => work().then(resolve, reject) })
    nextInLine()
  })
}
function nextInLine() {
  if (working || line.length === 0) return
  const [next] = line.splice(Math.max(0, line.findIndex(({ saved }) => saved())), 1)
  working = true
  void next.start().finally(() => {
    working = false
    nextInLine()
  })
}

// Photos being cut out, or that have been and aren't saved yet, by the photo.
type CutOut = { saved: boolean; stop: () => void; picture: Promise<Blob> }
const cutOuts = new WeakMap<Blob, CutOut>()

function cutOutOf(file: Blob): CutOut {
  const known = cutOuts.get(file)
  if (known) return known
  const notWanted = new AbortController()
  const one = { saved: false, stop: () => notWanted.abort() } as CutOut
  one.picture = inTurn(
    () => one.saved,
    async () => {
      const { blob } = await runPhotoTask({ task: "cut", file, publicPath: bgRemovalPath(), byPhone: phoneCutsOut() }, notWanted.signal)
      if (!blob) throw new Error("Photo processing returned nothing")
      return blob
    }
  )
  cutOuts.set(file, one)
  // If it didn't work out, whoever asks next has it tried again.
  one.picture.catch(() => cutOuts.get(file) === one && cutOuts.delete(file))
  return one
}

/** It's being saved: cut out for that, ahead of any that aren't, and not let go of with the form. */
export function keepCutOut(file: Blob | null) {
  const one = file && cutOuts.get(file)
  if (one) one.saved = true
}

/** Starts on one that's only been picked. */
export const startCutOut = (file: Blob) => void cutOutOf(file)

/** It isn't wanted after all, unless it's been saved. */
export function dropCutOut(file: Blob) {
  const one = cutOuts.get(file)
  if (!one || one.saved) return
  cutOuts.delete(file)
  one.stop()
}

/** Starts on a photo while it's still in a form, and lets go of it if it's taken out or changed without being saved. */
export function useHeadStart(file: File | null) {
  useEffect(() => {
    if (!file) return
    startCutOut(file)
    return () => dropCutOut(file)
  }, [file])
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
 * A photo as it was taken, to be kept with the piece and enhanced from: the
 * background and all, without what a camera writes into one.
 */
export async function asTaken(file: Blob): Promise<Blob> {
  return await smallCopy(file, TAKEN_MAX_SIDE, "image/jpeg", 0.9)
}

/**
 * A small JPEG copy of a photo, for a quick look by AI before anything is
 * saved: the Add Item form's category check (checkCategory in
 * convex/analyze.ts). On white, in case the photo has transparent parts.
 */
export async function smallJpeg(file: Blob, maxSide = 640): Promise<Blob> {
  return await smallCopy(file, maxSide, "image/jpeg")
}

async function smallCopy(file: Blob, maxSide: number, type: "image/jpeg" | "image/png", quality?: number): Promise<Blob> {
  const bitmap = await createImageBitmap(file)
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height))
  const canvas = document.createElement("canvas")
  canvas.width = Math.max(1, Math.round(bitmap.width * scale))
  canvas.height = Math.max(1, Math.round(bitmap.height * scale))
  const context = canvas.getContext("2d")
  if (!context) throw new Error("This browser can't draw the photo")
  context.fillStyle = "#ffffff"
  context.fillRect(0, 0, canvas.width, canvas.height)
  context.imageSmoothingQuality = "high"
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  bitmap.close()
  return await toBlob(canvas, type, quality)
}

const toBlob = (canvas: HTMLCanvasElement, type: "image/jpeg" | "image/png", quality = 0.85): Promise<Blob> =>
  new Promise((resolve, reject) =>
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error("Couldn't make a small copy of the photo"))),
      type,
      quality
    )
  )

/**
 * As much of a photo as there is in a shape (its width over its height), as a
 * JPEG no wider than `most`. `at` is which part, along whichever way there's
 * more of it than that: 0 its top or left, 1 its bottom or right.
 */
async function croppedJpeg(file: Blob, shape: number, most: number, at: number): Promise<Blob> {
  const bitmap = await createImageBitmap(file)
  const width = Math.min(bitmap.width, bitmap.height * shape)
  const height = width / shape
  const canvas = document.createElement("canvas")
  canvas.width = Math.max(1, Math.round(Math.min(most, width)))
  canvas.height = Math.max(1, Math.round(canvas.width / shape))
  const context = canvas.getContext("2d")
  if (!context) throw new Error("This browser can't draw the photo")
  context.fillStyle = "#ffffff"
  context.fillRect(0, 0, canvas.width, canvas.height)
  context.drawImage(bitmap, (bitmap.width - width) * at, (bitmap.height - height) * at, width, height, 0, 0, canvas.width, canvas.height)
  bitmap.close()
  return await toBlob(canvas, "image/jpeg")
}

/** The middle of a photo as a square JPEG: a profile's picture, shown in a circle. */
export const squareJpeg = (file: Blob): Promise<Blob> => croppedJpeg(file, 1, 512, 0.5)

/** A profile's banner is twice as wide as it's tall. */
export const BANNER_SHAPE = 2
/** The part of a photo that was picked for it (app/profile/Banner.tsx), as a JPEG. */
export const bannerJpeg = (file: Blob, at: number): Promise<Blob> => croppedJpeg(file, BANNER_SHAPE, 1500, at)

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

// A cleaned-up picture is only kept if it still cut out like a piece. One made
// from the photo as it was taken is judged by itself (cutOutCleanly in
// ./matte): the plain cut-out may be the one that's missing something. One
// made from the plain cut-out is held up against that, as follows. It's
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

/** Cuts out a new photo and uploads it. */
export async function cutOutPhoto(file: Blob, { category, subcategory, generateUploadUrl }: { category: string; subcategory?: string; generateUploadUrl: GenerateUploadUrl }): Promise<Id<"_storage">> {
  const one = cutOutOf(file)
  one.saved = true
  const { blob } = await runPhotoTask({ task: "process", file, cutout: await one.picture, category, subcategory })
  if (!blob) throw new Error("Photo processing returned nothing")
  const photo = await uploadImage(generateUploadUrl, blob)
  cutOuts.delete(file)
  return photo
}

export async function photoAt(url: string): Promise<Blob> {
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

/**
 * What came back, cut out and framed like any other photo, if it still looks
 * like a piece: the one it's `original` of, if it was made from a cut-out.
 */
export async function finishedPhoto(url: string, original: Shape | null, { category, subcategory }: { category: string; subcategory?: string }): Promise<Blob> {
  const file = await photoAt(url)
  // By the phone, where it can be; and if that won't do, by the model.
  for (const byPhone of phoneCutsOut() ? [true, false] : [false]) {
    const finished = await inTurn(
      () => true,
      () => runPhotoTask({ task: "finish", file, publicPath: bgRemovalPath(), byPhone, category, subcategory })
    )
    if (!finished.blob || !finished.shape) throw new Error("The cleaned-up photo couldn't be processed")
    if (original ? plausibleCutout(original, finished.shape, subcategory) : finished.clean !== false) return finished.blob
    if (!finished.byPhone) break
  }
  throw new CantUse("The cleaned-up photo didn't cut out cleanly, so the original was kept")
}
