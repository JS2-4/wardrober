import { useEffect, useState } from "react"

// What a page was showing when it was left, for going back to it: the closet's
// tab, its TYPE filter and what's been searched for, OUTFITS' tab, a calendar's
// month. Each page is put up afresh, so without this it'd be back as it starts.
// How far down it was is ./SwipeBack.tsx's to put back.
//
// Only on going back, with a page's back button or by swiping (./SwipeBack.tsx,
// which says so here), or with the browser's own. Opened any other way, from
// the bar or a link, a page starts as it always has. Only for this visit.

const left = new Map<string, unknown>()
let goingBack = false

/** Said as a page is gone back from, and once the one before it is here. */
export function sayGoingBack(yes: boolean) {
  goingBack = yes
}
export const isGoingBack = () => goingBack

// The browser's own back button, or forward. Listened for as soon as this is
// here, not once a page is: Next.js listens too, and draws the page there and
// then, so it has to be said before that.
if (typeof window !== "undefined") window.addEventListener("popstate", () => sayGoingBack(true))

/**
 * useState, for what a page shows: as it was left when it's gone back to, and
 * `start` otherwise. What the page's address says, if it does, comes first.
 */
export function useAsLeft<T>(what: string, start: T, said?: T) {
  const [value, setValue] = useState<T>(() => said ?? (goingBack && left.has(what) ? (left.get(what) as T) : start))
  useEffect(() => {
    left.set(what, value)
  }, [what, value])
  return [value, setValue] as const
}
