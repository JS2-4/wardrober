"use client"

import { useEffect, useRef, useState, useSyncExternalStore } from "react"
import { IPHONE_APP } from "@/app/address"

// The screen the app opens on: the Wardrober app icon, black with its white
// hanger, as it is on a home screen, alone in the middle of the page's own
// colour (white, or near-black in DARK MODE), like a phone app's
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
// The icon pops, bigger and back to its own size, once, as it opens (icon-pops in
// app/globals.css). On the site that starts with the first paint. In the
// iPhone app the launch picture is over the page until the page is up, with
// the same icon in the same place, so it starts once that's gone.
//
// It stays at least LEAST_MS from when the page started loading, so it
// doesn't just flicker, and goes once the page has loaded and the icon's been
// back at its size for REST_MS, or after MOST_MS whatever's still loading, fading out over
// FADE_MS. And not while the app's still on its way to the page it opens on
// (components/OpensOn.tsx).
const LEAST_MS = 930
const REST_MS = 150
const MOST_MS = 2000
const FADE_MS = 300
// The longest the icon's waited for: to start, in the app, and to finish.
const START_MS = 700
const POP_MS = 1000

/** Said on the window once the iPhone app's launch picture is off the page (contexts/ThemeContext.tsx). */
export const LAUNCH_PICTURE_GONE = "wardrober:launch-picture-gone"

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

// Up until it starts to fade, and what it's being kept up for, if anything.
let up = true
let keptFor: Promise<void> | null = null

/** Keeps it up until then, so that something's done by the time it goes. False if it's going already. */
export function keepSplash(until: Promise<void>): boolean {
  if (!up) return false
  keptFor = until
  return true
}

export function SplashScreen() {
  const [phase, setPhase] = useState<"shown" | "fading" | "gone">("shown")
  const icon = useRef<HTMLImageElement>(null)

  useEffect(() => {
    const timers: number[] = []
    const later = (ms: number, then: () => void) => timers.push(window.setTimeout(then, ms))
    if (document.documentElement.classList.contains("no-splash")) {
      up = false
      later(0, () => {
        setPhase("gone")
        markGone()
      })
      return () => timers.forEach(clearTimeout)
    }
    let fading = false
    const fade = () => {
      if (fading) return
      fading = true
      up = false
      setPhase("fading")
      later(FADE_MS, () => {
        setPhase("gone")
        markGone()
      })
    }
    // On the page from the first paint, or put there now.
    let start = () => {}
    const started = IPHONE_APP ? new Promise<void>((resolve) => (start = resolve)) : Promise.resolve()
    const pop = () => {
      icon.current?.classList.add("icon-pops")
      start()
    }
    if (IPHONE_APP) {
      window.addEventListener(LAUNCH_PICTURE_GONE, pop, { once: true })
      later(START_MS, pop)
    }
    const rested = started
      .then(() => Promise.allSettled((icon.current?.getAnimations() ?? []).map(({ finished }) => finished)))
      .then(() => new Promise<void>((resolve) => later(REST_MS, resolve)))
    let leaving = false
    const leave = () => {
      if (leaving) return
      leaving = true
      later(Math.max(0, LEAST_MS - performance.now()), () => {
        const seen = Promise.race([rested, new Promise<void>((resolve) => later(START_MS + POP_MS, resolve))])
        void seen.then(() => keptFor).then(fade)
      })
    }
    if (document.readyState === "complete") leave()
    else window.addEventListener("load", leave, { once: true })
    later(Math.max(0, MOST_MS - performance.now()), leave)
    return () => {
      window.removeEventListener("load", leave)
      window.removeEventListener(LAUNCH_PICTURE_GONE, pop)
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
          as app/icon.png and the home-screen icons), the same in both
          modes: the icon people tap, not an inverted copy of it. */}
      <img
        ref={icon}
        src="/icon-512.png"
        alt=""
        width={512}
        height={512}
        draggable={false}
        className={`h-24 w-24 select-none sm:h-28 sm:w-28 ${IPHONE_APP ? "" : "icon-pops"}`}
      />
    </div>
  )
}
