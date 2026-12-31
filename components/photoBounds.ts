"use client"

import { useEffect, useSyncExternalStore } from "react"
import { BOUNDS_READ_AT, boundsIn, type PhotoBounds, type PhotoShape } from "@/app/outfits/flatLay"

// Where the garment is in each photo a flat lay shows (app/outfits/flatLay.ts
// sizes pieces by it), measured here in the browser: the box round the
// photo's opaque pixels, read off a small copy of it. Photos aren't all
// framed alike, so a garment's photo alone doesn't say how big it is.
//
// Measured once per photo, and kept in this browser (localStorage) so an
// outfit's card is laid out right straight away the next time. A photo that
// can't be read (offline, or no transparency to go by) is null, and the
// flat lay fits it as it is.

const KEPT = "photoBounds"
const MOST_KEPT = 600

// undefined: not measured yet; null: can't be.
const known = new Map<string, PhotoBounds | null>()
const asked = new Set<string>()
const watchers = new Set<() => void>()
let version = 0

const valid = (bounds: unknown): bounds is PhotoBounds =>
  typeof bounds === "object" &&
  bounds !== null &&
  ["left", "top", "right", "bottom", "aspect"].every((key) => typeof (bounds as Record<string, unknown>)[key] === "number")

if (typeof window !== "undefined") {
  try {
    const kept: unknown = JSON.parse(localStorage.getItem(KEPT) ?? "{}")
    if (kept && typeof kept === "object") {
      for (const [url, bounds] of Object.entries(kept)) if (valid(bounds)) known.set(url, bounds)
    }
  } catch {
    // Nothing kept, or storage's blocked: they're measured again.
  }
}

let keepTimer: ReturnType<typeof setTimeout> | null = null
function keepSoon() {
  if (keepTimer) return
  keepTimer = setTimeout(() => {
    keepTimer = null
    try {
      const entries = [...known].filter(([, bounds]) => bounds !== null).slice(-MOST_KEPT)
      localStorage.setItem(KEPT, JSON.stringify(Object.fromEntries(entries)))
    } catch {
      // Storage full or blocked: they're kept for this visit only.
    }
  }, 800)
}

/** A photo's pixels, in a small copy of it, and its own width over its height. null if it can't be read. */
async function read(url: string): Promise<{ data: Uint8ClampedArray; width: number; height: number; aspect: number } | null> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 8000)
  try {
    const response = await fetch(url, { signal: controller.signal })
    if (!response.ok) return null
    const photo = await createImageBitmap(await response.blob())
    const aspect = photo.width / photo.height
    const width = Math.max(1, Math.min(BOUNDS_READ_AT, photo.width))
    const height = Math.max(1, Math.round(width / aspect))
    const canvas = document.createElement("canvas")
    canvas.width = width
    canvas.height = height
    const context = canvas.getContext("2d", { willReadFrequently: true })
    if (!context) return null
    context.drawImage(photo, 0, 0, width, height)
    photo.close()
    const { data } = context.getImageData(0, 0, width, height)
    return { data, width, height, aspect }
  } catch {
    return null
  } finally {
    clearTimeout(timer)
  }
}

function ask(url: string) {
  if (known.has(url) || asked.has(url)) return
  asked.add(url)
  void read(url).then((photo) => {
    const bounds = photo && boundsIn(photo.data, photo.width, photo.height, photo.aspect)
    known.set(url, bounds)
    version++
    for (const watcher of watchers) watcher()
    if (bounds) keepSoon()
  })
}

function subscribe(onChange: () => void): () => void {
  watchers.add(onChange)
  return () => watchers.delete(onChange)
}

/**
 * The measured bounds of each photo: undefined while it's being measured,
 * null if it can't be. Asks for any not measured yet.
 */
export function usePhotoBounds(urls: string[]): (url: string) => PhotoBounds | null | undefined {
  // On the server, and while the page takes over, nothing's measured.
  const seen = useSyncExternalStore(
    subscribe,
    () => version,
    () => -1
  )
  const key = urls.join("\n")
  useEffect(() => {
    for (const url of key.split("\n")) if (url) ask(url)
  }, [key])
  return (url) => (seen === -1 ? undefined : known.get(url))
}

// The outline of each photo that can be tapped (pieceAt, app/outfits/flatLay.ts),
// kept for the visit. null: it can't be read; missing: not yet.
const shapes = new Map<string, PhotoShape | null>()
const shapesAsked = new Set<string>()

/** Reads the outlines of these photos, for a tap to be told by. What it gives says what's known when it's asked. */
export function usePhotoShapes(urls: string[]): (url: string) => PhotoShape | null | undefined {
  const key = urls.join("\n")
  useEffect(() => {
    for (const url of key.split("\n")) {
      if (!url || shapesAsked.has(url)) continue
      shapesAsked.add(url)
      void read(url).then((photo) => {
        shapes.set(url, photo && { width: photo.width, height: photo.height, alpha: Uint8Array.from({ length: photo.width * photo.height }, (_, i) => photo.data[i * 4 + 3]) })
      })
    }
  }, [key])
  return shapeOf
}
const shapeOf = (url: string) => shapes.get(url)
