"use client"

import { useSyncExternalStore } from "react"
import { currentHash, HASH_CHANGED, pageAddress, subscribeToHash } from "../item/[id]/detailsNav"

// The post that's open on a profile is in the address (#post-…), as a piece's
// details are (app/item/[id]/detailsNav.ts), so the back button closes it
// rather than leaving the profile.
const PREFIX = "post-"

export function useOpenPost(): string | null {
  const hash = useSyncExternalStore(subscribeToHash, currentHash, () => "")
  return hash.startsWith(PREFIX) ? hash.slice(PREFIX.length) : null
}

export function openPost(id: string) {
  window.history.pushState({ profilePost: true }, "", `${pageAddress()}#${PREFIX}${id}`)
  window.dispatchEvent(new Event(HASH_CHANGED))
}

export function closePost() {
  if (window.history.state?.profilePost === true) {
    window.history.back()
    return
  }
  window.history.replaceState({}, "", pageAddress())
  window.dispatchEvent(new Event(HASH_CHANGED))
}
