"use client"

import { useSyncExternalStore } from "react"
import { currentHash, HASH_CHANGED, pageAddress, subscribeToHash } from "../item/[id]/detailsNav"

// The post that's open on a profile is in the address (#post-…), as a piece's
// details are (app/item/[id]/detailsNav.ts), so the back button closes it
// rather than leaving the profile.
const PREFIX = "post-"

/** What of an address has a profile open at a post. */
export const postAddress = (id: string) => `#${PREFIX}${id}`

export function useOpenPost(): string | null {
  const hash = useSyncExternalStore(subscribeToHash, currentHash, () => "")
  return hash.startsWith(PREFIX) ? hash.slice(PREFIX.length) : null
}

// When one was last opened from a tile, or a notification over the profile:
// it comes in from there. One the address had already is just there.
let opened = -Infinity
export const justOpened = () => performance.now() - opened < 700

export function openPost(id: string) {
  opened = performance.now()
  window.history.pushState({ profilePost: true }, "", `${pageAddress()}${postAddress(id)}`)
  window.dispatchEvent(new Event(HASH_CHANGED))
}

/** Gone down to from another, one after the other: it's the one to come back to. */
export function movePost(id: string) {
  if (window.location.hash === postAddress(id)) return
  window.history.replaceState({ profilePost: window.history.state?.profilePost === true }, "", `${pageAddress()}${postAddress(id)}`)
}

// On its way back already: twice would leave the profile too.
let closing = false

export function closePost() {
  if (closing) return
  if (window.history.state?.profilePost === true) {
    closing = true
    window.addEventListener("popstate", () => (closing = false), { once: true })
    window.history.back()
    return
  }
  window.history.replaceState({}, "", pageAddress())
  window.dispatchEvent(new Event(HASH_CHANGED))
}
