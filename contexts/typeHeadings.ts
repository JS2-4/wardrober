"use client"

import { useSyncExternalStore } from "react"

// Whether the closet, sorted by TYPE, puts a heading over each type's group of
// pieces. Switched in SETTINGS (TYPE HEADINGS) and kept in this browser like
// DARK MODE and FONT, but read where it's used rather than through a provider
// in app/layout.tsx: the settings and the closet page each subscribe here,
// and a change in one reaches the other at once. On unless it's been
// switched off.
const KEY = "typeHeadings"
const CHANGED = "wardrober:type-headings"

// What was set this visit, for a browser that won't keep it (private
// browsing): the switch still works until the page is closed.
let unsaved: boolean | null = null

function read(): boolean {
  if (unsaved !== null) return unsaved
  try {
    return localStorage.getItem(KEY) !== "false"
  } catch {
    return true
  }
}

function subscribe(onChange: () => void): () => void {
  window.addEventListener(CHANGED, onChange)
  // Switched in another tab.
  window.addEventListener("storage", onChange)
  return () => {
    window.removeEventListener(CHANGED, onChange)
    window.removeEventListener("storage", onChange)
  }
}

function set(on: boolean) {
  try {
    localStorage.setItem(KEY, String(on))
    unsaved = null
  } catch {
    unsaved = on
  }
  window.dispatchEvent(new Event(CHANGED))
}

export function useTypeHeadings(): [boolean, (on: boolean) => void] {
  // The server has no storage, and renders them on.
  return [useSyncExternalStore(subscribe, read, () => true), set]
}
