"use client"

import { useEffect, useState, useSyncExternalStore } from "react"

// The screen the app opens on: the Wardrober app icon, as it is on a home
// screen (an inverted copy in LIGHT MODE), alone in the middle of the page's own
// colour (white in LIGHT MODE, near-black otherwise), like a phone app's
// launch screen. It's in the root layout (app/layout.tsx), so it's there in
// the very first paint, before any script has run, and it isn't drawn again
// when moving between pages, which keep the layout.
//
// Once per visit: the script in the layout's <head> notes in sessionStorage
// that it's been shown, and on a reload in the same tab marks the page
// no-splash, which hides it before it's ever painted (app/globals.css). A
// new tab, a new window, or the app opened from a phone's home screen is a
// new visit, and shows it again.
//
// It stays at least LEAST_MS from when the page started loading, so it
// doesn't just flicker, and goes once the page has loaded, or after
// MOST_MS whatever's still loading, fading out over FADE_MS.
const LEAST_MS = 900
const MOST_MS = 2000
const FADE_MS = 300

// Whether the splash has gone this visit (or was never shown), for what
// should come after it rather than appear behind it: the demo mode question
// (components/DemoModePrompt.tsx).
let gone = false
const watchers = new Set<() => void>()
function markGone() {
  gone = true
  for (const watcher of watchers) watcher()
}
export function useSplashGone(): boolean {
  return useSyncExternalStore(
    (onChange) => {
      watchers.add(onChange)
      return () => watchers.delete(onChange)
    },
    () => gone,
    () => false
  )
}

export function SplashScreen() {
  const [phase, setPhase] = useState<"shown" | "fading" | "gone">("shown")

  useEffect(() => {
    const timers: number[] = []
    const later = (ms: number, then: () => void) => timers.push(window.setTimeout(then, ms))
    if (document.documentElement.classList.contains("no-splash")) {
      later(0, () => {
        setPhase("gone")
        markGone()
      })
      return () => timers.forEach(clearTimeout)
    }
    let leaving = false
    const leave = () => {
      if (leaving) return
      leaving = true
      later(Math.max(0, LEAST_MS - performance.now()), () => {
        setPhase("fading")
        later(FADE_MS, () => {
          setPhase("gone")
          markGone()
        })
      })
    }
    if (document.readyState === "complete") leave()
    else window.addEventListener("load", leave, { once: true })
    later(Math.max(0, MOST_MS - performance.now()), leave)
    return () => {
      window.removeEventListener("load", leave)
      timers.forEach(clearTimeout)
    }
  }, [])

  if (phase === "gone") return null
  return (
    <div
      id="splash"
      aria-hidden
      className={`fixed inset-0 z-[100] flex items-center justify-center bg-white transition-opacity ease-out motion-reduce:transition-none dark:bg-neutral-950 ${
        phase === "fading" ? "pointer-events-none opacity-0" : "opacity-100"
      }`}
      style={{ transitionDuration: `${FADE_MS}ms` }}
    >
      {/* The icon's own picture, rounded corners and all (the same artwork
          as app/icon.png and the home-screen icons). In LIGHT MODE it's the
          inverted version, a light tile with a solid black hanger, to sit on
          the white (public/icon-512-light.png, made from the icon rather than
          inverted in CSS, which would leave the hanger a blue-grey). */}
      <img
        src="/icon-512-light.png"
        alt=""
        width={512}
        height={512}
        draggable={false}
        className="h-24 w-24 select-none sm:h-28 sm:w-28 dark:hidden"
      />
      <img
        src="/icon-512.png"
        alt=""
        width={512}
        height={512}
        draggable={false}
        className="hidden h-24 w-24 select-none sm:h-28 sm:w-28 dark:block"
      />
    </div>
  )
}
