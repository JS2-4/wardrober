// What everything that's swiped across to another has in common: a page's tabs
// (./SwipeTabs.tsx) and a profile's months (app/outfits/Months.tsx). How far
// it has to go, how it gives past the last one, and how it slides to its place
// once it's let go of.

/** How far, before it's a swipe and not a tap or a scroll. */
export const SLOP = 9
/** In a browser, how near the screen's edge is for the browser's own swipe. */
export const BROWSER_EDGE = 26
// How far across, or how fast (pixels a millisecond), it has to be let go.
const FAR = 0.33
const FAST = 0.3

/** Where the finger's been lately. */
export type Past = { x: number; at: number }[]

export const quiet = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches

/** Where it was a moment ago, and where it is now. */
export const since = (past: Past, event: TouchEvent): Past => [...past.filter(({ at }) => event.timeStamp - at < 90), { x: event.touches[0].clientX, at: event.timeStamp }]

/** How fast the finger was going as it was let go of, in pixels a millisecond: to the left, it's less than none. */
export function speedOf(past: Past, event: TouchEvent): number {
  const [first, last] = [past[0], past.at(-1)!]
  return event.timeStamp - last.at > 60 ? 0 : (last.x - first.x) / Math.max(1, last.at - first.at)
}

/** Whether it was let go of far enough across, or with enough of a flick, to go. */
export function goesFrom(dx: number, width: number, speed: number): boolean {
  // How fast it's going the way it's been moved.
  const along = speed * Math.sign(dx)
  return Math.abs(dx) > width * FAR ? along > -FAST : along > FAST && Math.abs(dx) > 16
}

/** How far it goes with the finger where there's nothing to go to: less and less. */
export const pastTheLast = (dx: number, width: number) => Math.sign(dx) * width * (1 - 1 / ((Math.abs(dx) * 0.35) / width + 1))

/** Sliding the rest of the way, `by` pixels: it carries on at the speed the finger had, and slows to its place. */
export function slideHome(by: number, speed: number): { ms: number; easing: string } {
  const rest = Math.abs(by)
  const pace = Math.max(0, speed * Math.sign(by))
  const ms = quiet() ? 0 : Math.round(Math.min(360, Math.max(200, (rest * 2.2) / Math.max(0.9, pace))))
  const start = Math.min(3.4, Math.max(1.2, (pace * ms) / Math.max(1, rest)))
  return { ms, easing: `cubic-bezier(0.25, ${(0.25 * start).toFixed(3)}, 0.3, 1)` }
}
