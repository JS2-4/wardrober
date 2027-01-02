// What's said to something over a page that moves in a way of its own as it's
// swiped back from: `data-swipe="own"` (./SwipeBack.tsx). As events on it, in
// place of it being moved.
export const SWIPE = { begins: "swipe-begins", moves: "swipe-moves", ends: "swipe-ends" } as const

/** Where on the screen the finger is. */
export type SwipeBegins = { x: number; y: number }
/** How far it's gone since. */
export type SwipeMoves = { dx: number; dy: number }
/** Whether it was let go of far enough across, or with a flick, to go. */
export type SwipeEnds = { goes: boolean }
