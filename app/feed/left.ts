import { useEffect, useState } from "react"

// How the feed was left, for coming back to it from a profile or another
// section: each page is put up afresh, so without this it'd be back at its
// top. Only for this visit; and a closet that's changed reloads the page,
// which forgets it (contexts/device.ts).

// Posts shown at first, and how many more each time the end's near.
export const PAGE = 10

export const left = {
  // The post at the top of the screen, and how far down from the top of the
  // feed's own part of it that is: null is at the very top. By the post rather
  // than how far it's scrolled, since newer ones may have come in above.
  // And side by side, how far across it the first that's in sight is.
  posts: { limit: PAGE, at: null as { id: string; from: number } | null, across: null as { id: string; from: number } | null },
  people: { typed: "", list: "following" as "following" | "followers", top: 0 },
}

// What was last shown, by what it was: put straight back up on returning,
// while what it is now is on its way.
const shown = new Map<string, unknown>()

/** What's just been given, or what was there before it. */
export function useLastShown<T>(what: string, fresh: T | undefined): T | undefined {
  const [last, setLast] = useState(() => shown.get(what) as T | undefined)
  if (fresh !== undefined && fresh !== last) setLast(fresh)
  useEffect(() => {
    if (fresh !== undefined) shown.set(what, fresh)
  }, [what, fresh])
  return fresh === undefined ? last : fresh
}
