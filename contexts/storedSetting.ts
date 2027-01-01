"use client"

import { useSyncExternalStore } from "react"

// A setting kept in this browser, like DARK MODE and GROUP BY TYPE, but read where
// it's used rather than through a provider in app/layout.tsx: whatever
// subscribes to it (useSetting) sees a change from anywhere else at once,
// this tab or another. Made once per setting, at module level:
//
//   const useThing = storedSetting("thing", "DEFAULT", (raw) => ...)
//   const [thing, setThing] = useThing()
//
// `parse` turns what's stored (null if nothing is) into a value, and is the
// guard against a value left by an older version of the app.
export function storedSetting<T extends string | boolean>(
  key: string,
  fallback: T,
  parse: (stored: string | null) => T
): (() => [T, (value: T) => void]) & { read: () => T } {
  const changed = `wardrober:${key}`
  // What was set this visit, for a browser that won't keep it (private
  // browsing): the setting still holds until the page is closed.
  let unsaved: T | null = null

  function read(): T {
    if (unsaved !== null) return unsaved
    try {
      return parse(localStorage.getItem(key))
    } catch {
      return fallback
    }
  }

  function subscribe(onChange: () => void): () => void {
    window.addEventListener(changed, onChange)
    // Changed in another tab.
    window.addEventListener("storage", onChange)
    return () => {
      window.removeEventListener(changed, onChange)
      window.removeEventListener("storage", onChange)
    }
  }

  function set(value: T) {
    try {
      localStorage.setItem(key, String(value))
      unsaved = null
    } catch {
      unsaved = value
    }
    window.dispatchEvent(new Event(changed))
  }

  // The server has no storage, and renders the fallback.
  function useSetting(): [T, (value: T) => void] {
    return [useSyncExternalStore(subscribe, read, () => fallback), set]
  }
  // `read`: what it is this moment, for adding to it after the page was drawn.
  return Object.assign(useSetting, { read })
}

/** Kept while the closet here has an outfit of its own (components/OpensOn.tsx), so let go of with the closet (./device.ts). */
export const OPENS_ON_OUTFITS = "opensOnOutfits"

const subscribeToNothing = () => () => {}

/**
 * False while React hydrates what the server rendered, true from then on. A
 * stored setting reads as its fallback while hydrating (the server can't see
 * storage), so anything that writes a setting onto the page waits for this.
 */
export function useHydrated(): boolean {
  return useSyncExternalStore(subscribeToNothing, () => true, () => false)
}
