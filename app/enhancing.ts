import { useCallback, useSyncExternalStore } from "react"
import type { Id } from "../convex/_generated/dataModel"

// The photos being enhanced from a piece's page (app/item/[id]/page.web.tsx),
// from its edit menu's ENHANCE PHOTO and REDO, or a new one that's just been
// saved. It takes a while, so it carries on with the menu closed, and with
// the page left: that's why it's kept here rather than on the page, which is
// put up afresh each time. As it goes, its photo is the loading silhouette
// (components/EnhancingPhoto.tsx), there and on its closet tile.

type Side = "front" | "back"
export type Enhancing = { busy: boolean; error: string | null }

const NOT: Enhancing = { busy: false, error: null }
const photos = new Map<string, Enhancing>()
// The latest go at each: one that's been overtaken has nothing more to say.
const latest = new Map<string, object>()
const listeners = new Set<() => void>()

const keyOf = (piece: string, side: Side) => `${piece} ${side}`

function put(key: string, now: Enhancing) {
  if (now.busy || now.error) photos.set(key, now)
  else photos.delete(key)
  for (const listener of listeners) listener()
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => void listeners.delete(listener)
}

/** Whether a piece's photo is being enhanced, and why it last wasn't. */
export const enhancingNow = (piece: string, side: Side): Enhancing => photos.get(keyOf(piece, side)) ?? NOT

export const useEnhancing = (piece: string, side: Side) =>
  useSyncExternalStore(
    subscribe,
    useCallback(() => enhancingNow(piece, side), [piece, side]),
    () => NOT
  )

/**
 * Enhances a piece's photo, whatever's on the screen meanwhile: `make` makes
 * the new one, and `save` puts it on the piece. It isn't saved if something
 * else has happened to that photo since (stopEnhancing). Never throws: what
 * went wrong, in `words`, is in useEnhancing.
 */
export async function enhanceMeanwhile(
  piece: string,
  side: Side,
  { make, save, words }: { make: () => Promise<Id<"_storage">>; save: (photo: Id<"_storage">) => Promise<unknown>; words: (error: unknown) => string }
) {
  const key = keyOf(piece, side)
  const go = {}
  latest.set(key, go)
  put(key, { busy: true, error: null })
  let error: string | null = null
  try {
    const photo = await make()
    if (latest.get(key) === go) await save(photo)
  } catch (thrown) {
    error = words(thrown)
  }
  if (latest.get(key) !== go) return
  latest.delete(key)
  put(key, { busy: false, error })
}

/** A new photo's about to take its place, so what's being made of the old one isn't wanted. */
export function stopEnhancing(piece: string, side: Side) {
  latest.delete(keyOf(piece, side))
  put(keyOf(piece, side), NOT)
}

/** Says what went wrong with a piece's photo, or no longer does: not while it's being enhanced. */
export function sayOfPhoto(piece: string, side: Side, error: string | null) {
  if (enhancingNow(piece, side).busy || enhancingNow(piece, side).error === error) return
  put(keyOf(piece, side), { busy: false, error })
}
