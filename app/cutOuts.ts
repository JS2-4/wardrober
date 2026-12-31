// Photos whose background's still being taken out, on pieces that were saved
// without waiting for it (convex/cutOuts.ts). components/Enhancements.tsx does
// them, whatever page is up; this has the photos themselves, for the browser
// they were chosen in, and tells whatever's waiting for one when it's done.

type Side = "front" | "back"
type Waiting = { item: string; side: Side }
const keyOf = (piece: string, side: Side) => `${piece} ${side}`

// By the id of the photo as it was taken: the one that was chosen, so it needn't
// be fetched back.
const files = new Map<string, Blob>()
export const keepFile = (photo: string, file: Blob) => void files.set(photo, file)
export const fileOf = (photo: string) => files.get(photo)
export const dropFile = (photo: string) => void files.delete(photo)

// What the server has waiting: null until it's said, or if it's one from
// before photos were kept as they were taken.
let waiting: Set<string> | null = null
const told = new Map<string, (cut: boolean) => void>()

/** Whether the server keeps photos as they were taken, and pieces can be saved with only that. */
export const keepsTaken = () => waiting !== null

/** What the server has waiting now. One that was, and isn't any more, is done, or isn't wanted. */
export function putCutOuts(now: Waiting[] | null) {
  const before = waiting
  waiting = now && new Set(now.map(({ item, side }) => keyOf(item, side)))
  for (const key of before ?? []) if (waiting && !waiting.has(key)) tell(key, true)
}

function tell(key: string, cut: boolean) {
  const resolve = told.get(key)
  told.delete(key)
  resolve?.(cut)
}

/** Once a piece's photo has been cut out: false if it couldn't be, for now. Asked as soon as the piece is saved. */
export function whenCutOut(piece: string, side: Side): Promise<boolean> {
  const key = keyOf(piece, side)
  // Only one waits: what's asked for now is in place of what was.
  tell(key, false)
  return new Promise((resolve) => told.set(key, resolve))
}

/** Whether something here is waiting for it, and will see to what comes after. */
export const isAwaited = (piece: string, side: Side) => told.has(keyOf(piece, side))

/** It couldn't be, for now: it's tried again later, and nothing should wait for it. */
export const couldntCutOut = (piece: string, side: Side) => tell(keyOf(piece, side), false)
