import { useCallback, useSyncExternalStore } from "react"

// Which photos are being enhanced, for a piece's page and its closet tile to
// have the loading silhouette in their place (components/EnhancingPhoto.tsx),
// and why one last wasn't. The server has them (convex/enhancements.ts), and
// components/Enhancements.tsx says here what it says, whatever page is up; a
// photo can be held by this browser besides, from as it's asked for, and till
// the new one's loaded. One that's still being cut out, with nothing to show
// yet, has the silhouette too (convex/cutOuts.ts).

type Side = "front" | "back"
/**
 * `aside`: it is, but won't be shown, so the photo that's there stays. `bare`:
 * whether or not it is, there's no photo there yet.
 */
export type Enhancing = { busy: boolean; aside: boolean; bare: boolean; error: string | null }
/** Whether the silhouette's to be there. */
export const isLoading = ({ busy, bare }: Enhancing) => busy || bare
type Job = { item: string; side: Side; step: "asked" | "making" | "made" | "failed"; aside: boolean; error: string | null }

const NOT: Enhancing = { busy: false, aside: false, bare: false, error: null }
const keyOf = (piece: string, side: Side) => `${piece} ${side}`

let jobs = new Map<string, Enhancing>()
let without = new Set<string>()
const held = new Map<string, number>()
// What each last came to, so that one that hasn't changed is the same one.
const said = new Map<string, Enhancing>()
const listeners = new Set<() => void>()
const tell = () => {
  for (const listener of listeners) listener()
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => void listeners.delete(listener)
}

/** Whether a piece's photo is being enhanced, and why it last wasn't. */
export function enhancingNow(piece: string, side: Side): Enhancing {
  const key = keyOf(piece, side)
  const job = held.has(key) ? { ...NOT, busy: true } : (jobs.get(key) ?? NOT)
  const now: Enhancing = without.has(key) ? { ...job, bare: true } : job
  const before = said.get(key) ?? NOT
  if (before.busy === now.busy && before.aside === now.aside && before.bare === now.bare && before.error === now.error) return before
  said.set(key, now)
  return now
}

export const useEnhancing = (piece: string, side: Side) =>
  useSyncExternalStore(
    subscribe,
    useCallback(() => enhancingNow(piece, side), [piece, side]),
    () => NOT
  )

/** What the server has now. */
export function putJobs(now: Job[]) {
  jobs = new Map(
    now.map((job) => [
      keyOf(job.item, job.side),
      job.step === "failed" ? { ...NOT, error: job.error ?? "It didn't work." } : { ...NOT, busy: !job.aside, aside: job.aside },
    ])
  )
  tell()
}

/** The photos there's nothing to show for yet. */
export function putBare(now: { item: string; side: Side }[]) {
  without = new Set(now.map(({ item, side }) => keyOf(item, side)))
  tell()
}

/** Has a photo be as one that's being enhanced, whatever the server says, till it's let go of. */
export function holdPhoto(piece: string, side: Side): () => void {
  const key = keyOf(piece, side)
  held.set(key, (held.get(key) ?? 0) + 1)
  tell()
  let done = false
  return () => {
    if (done) return
    done = true
    const left = (held.get(key) ?? 1) - 1
    if (left > 0) held.set(key, left)
    else held.delete(key)
    tell()
  }
}
