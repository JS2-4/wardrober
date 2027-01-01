"use client"

import { useLayoutEffect, useState, ViewTransition, type ReactNode } from "react"

// A page that's over the one it was opened from, and closed with a × rather
// than gone back from with a ‹: the outfit builder. Closed, it slides down and
// away as a sheet does (ADD ITEM's, in the closet), off the page under it,
// which is just there, as it was left. On a wider screen it fades away, as a
// card there does. (page-closes, in app/globals.css.)
//
// Not when it's swiped back from, which has a way of its own (./SwipeBack.tsx),
// nor in a browser that can't: then the next page comes in as any does.

const CLOSING = "page-closing"

/** Whether a page is on its way down, off the one that's open now. */
export const isClosing = () => document.documentElement.classList.contains(CLOSING)

// Once it's away: till then, the page under it stays as it is.
function away() {
  const going = document.getAnimations().some(({ effect }) => effect instanceof KeyframeEffect && effect.pseudoElement?.startsWith("::view-transition"))
  if (going) window.setTimeout(away, 40)
  else document.documentElement.classList.remove(CLOSING)
}

export function useCloseDown() {
  const [closing, setClosing] = useState(false)
  useLayoutEffect(() => () => void window.setTimeout(away, 120), [])
  return {
    closing,
    /** Said as it's closed, just before the page changes. */
    close() {
      if (typeof document.startViewTransition !== "function") return
      document.documentElement.classList.add(CLOSING)
      setClosing(true)
    },
  }
}

/** Round all of the page: one element. */
export const CloseDown = ({ closing, children }: { closing: boolean; children: ReactNode }) => (
  <ViewTransition exit={closing ? "page-closes" : "none"} default="none">
    {children}
  </ViewTransition>
)
