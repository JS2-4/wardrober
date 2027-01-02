import { IPHONE_APP } from "./address"

// Cutting a photo out as iOS itself does, for what lifts off when you hold a
// finger on one in Photos (CutOutPlugin in ios/App/App/CapacitorView.swift).
// It takes a moment, where the model the pages have takes many seconds, and
// only the iPhone app can ask for it, from iOS 17. The site, and an older
// iPhone, never have it; and where it finds nothing, or goes wrong, the model
// does it as it always did (./photoProcessing.worker.ts).

/** How much of each pixel is the piece, 0 to 255, row by row from the top. */
export type Mask = { alpha: Uint8Array<ArrayBuffer>; width: number; height: number }

type CutOut = { mask(given: { photo: string }): Promise<{ found: boolean; mask?: string; width?: number; height?: number }> }

// It's a moment's work. One that hasn't answered by now isn't going to.
const ANSWERS_IN_MS = 8_000

/** Whether there's a phone here to ask. The app says so before the page loads. */
export const phoneCutsOut = () => IPHONE_APP && typeof window !== "undefined" && (window as { wardroberCutOut?: boolean }).wardroberCutOut === true

let app: Promise<CutOut> | null = null
function connect(): Promise<CutOut> {
  app ??= import("@capacitor/core").then(({ registerPlugin }) => {
    const plugin = registerPlugin<CutOut>("CutOut")
    // Not the plugin by itself: a promise asks what it's given for `then`,
    // and Capacitor takes that for something to call.
    return { mask: (given) => plugin.mask(given) }
  })
  return app
}

/** What the phone makes of a photo, upright and no bigger than it needs to be; null if it's not going to do. */
export async function maskByPhone(photo: Blob): Promise<Mask | null> {
  if (!phoneCutsOut()) return null
  try {
    const given = toBase64(new Uint8Array(await photo.arrayBuffer()))
    const late = new Promise<never>((_, reject) => setTimeout(() => reject(new Error("It didn't answer")), ANSWERS_IN_MS))
    const { found, mask, width, height } = await Promise.race([connect().then((phone) => phone.mask({ photo: given })), late])
    if (!found || !mask || !width || !height) return null
    const alpha = fromBase64(mask)
    return alpha.length === width * height ? { alpha, width, height } : null
  } catch (error) {
    console.warn("The phone couldn't cut it out, so the model will:", error)
    return null
  }
}

// A few thousand at a time: there's a limit to what a function can be given.
const AT_A_TIME = 0x8000
export function toBase64(bytes: Uint8Array): string {
  const parts: string[] = []
  for (let at = 0; at < bytes.length; at += AT_A_TIME) parts.push(String.fromCharCode(...bytes.subarray(at, at + AT_A_TIME)))
  return btoa(parts.join(""))
}

export function fromBase64(text: string): Uint8Array<ArrayBuffer> {
  const read = atob(text)
  const bytes = new Uint8Array(read.length)
  for (let i = 0; i < read.length; i++) bytes[i] = read.charCodeAt(i)
  return bytes
}
