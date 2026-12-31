"use client"

import { useEffect, useLayoutEffect, useRef, useState, type ReactNode, type Ref } from "react"

// The windows someone meets as they arrive: TRY WARDROBER and LOG IN
// (DemoModePrompt), what signing in came to (AccountSync), and ADD IT TO YOUR
// HOME SCREEN (InstallPrompt). They share how they come and go
// (.popup-ground, .popup-card and .popup-items in app/globals.css): the page
// dims, the card rises, and what's in it follows a line at a time; closed,
// it sinks and fades rather than vanishing. With Reduce Motion on, it only
// fades in, and closes at once.

const LEAVE_MS = 190

/**
 * How a popup closes: `leave(then)` plays its way out, then does `then`,
 * which takes it down. Asked again on its way out, it does nothing.
 */
export function usePopupExit(): [boolean, (then: () => void) => void] {
  const [leaving, setLeaving] = useState(false)
  const timer = useRef<number | null>(null)
  useEffect(
    () => () => {
      if (timer.current !== null) window.clearTimeout(timer.current)
    },
    []
  )
  function leave(then: () => void) {
    if (timer.current !== null) return
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return then()
    setLeaving(true)
    timer.current = window.setTimeout(() => {
      timer.current = null
      setLeaving(false)
      then()
    }, LEAVE_MS)
  }
  return [leaving, leave]
}

/** Still there for a moment after `on` goes, to fade: "out" for `ms`, then false. */
export function useLinger(on: boolean, ms: number): "on" | "out" | false {
  const [was, setWas] = useState(on)
  const [fading, setFading] = useState(false)
  if (was !== on) {
    setWas(on)
    setFading(!on)
  }
  useEffect(() => {
    if (!fading) return
    const timer = window.setTimeout(() => setFading(false), ms)
    return () => window.clearTimeout(timer)
  }, [fading, ms])
  return on ? "on" : fading ? "out" : false
}

export function Popup({
  labelledBy,
  describedBy,
  leaving,
  onDismiss,
  layer = "z-[60]",
  cardRef,
  scrolls = false,
  children,
}: {
  labelledBy: string
  describedBy: string
  leaving: boolean
  // A press outside it. Without one, it has to be answered.
  onDismiss?: () => void
  layer?: string
  // To put the focus into the card, rather than onto one of its buttons.
  cardRef?: Ref<HTMLDivElement>
  // For one that can be taller than a small phone.
  scrolls?: boolean
  // One or more PopupItems.
  children: ReactNode
}) {
  return (
    <div data-leaving={leaving || undefined} className={`popup-ground fixed inset-0 ${layer} flex items-center justify-center bg-black/20 px-4 py-[max(1rem,env(safe-area-inset-top,0px))]`} onClick={onDismiss}>
      <div
        ref={cardRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby={labelledBy}
        aria-describedby={describedBy}
        onClick={(event) => event.stopPropagation()}
        className={`popup-card w-[360px] max-w-full rounded-2xl border border-black/5 bg-white shadow-lg outline-none dark:border-white/10 dark:bg-neutral-900 ${
          scrolls ? "max-h-full overflow-y-auto" : ""
        }`}
      >
        <SmoothHeight>{children}</SmoothHeight>
      </div>
    </div>
  )
}

/**
 * What's in a popup, each part of it coming in after the one before: up from
 * below, or, for a second screen of the same popup, across from the side it's
 * reached by. Give each screen its own key.
 */
export function PopupItems({ from = "below", className = "", children }: { from?: "below" | "right" | "left"; className?: string; children: ReactNode }) {
  return (
    <div data-from={from} className={`popup-items flex flex-col gap-5 p-6 ${className}`}>
      {children}
    </div>
  )
}

// Glides to its new height when what's in it changes: from TRY WARDROBER to
// LOG IN, or a line saying what went wrong.
export function SmoothHeight({ children }: { children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null)
  const inner = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const [outside, inside] = [box.current, inner.current]
    if (!outside || !inside || typeof ResizeObserver === "undefined") return
    let height = inside.offsetHeight
    let gliding: Animation | null = null
    let drawn = false
    const watch = new ResizeObserver(() => {
      const next = inside.offsetHeight
      // It's told once straight away, before any of it's been seen.
      if (!drawn) {
        drawn = true
        height = next
        return
      }
      if (next === height) return
      // From wherever it's got to, if it's gliding already.
      const now = gliding?.playState === "running" ? outside.offsetHeight : height
      height = next
      gliding?.cancel()
      if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return
      gliding = outside.animate([{ height: `${now}px` }, { height: `${next}px` }], { duration: 340, easing: "cubic-bezier(0.2, 0.8, 0.2, 1)" })
    })
    watch.observe(inside)
    return () => {
      watch.disconnect()
      gliding?.cancel()
    }
  }, [])
  return (
    <div ref={box} className="overflow-clip rounded-[inherit]">
      <div ref={inner}>{children}</div>
    </div>
  )
}

/** A tick that draws itself in its circle, for something that's worked. */
export function DrawnTick({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 40 40" aria-hidden fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" className={`drawn-tick ${className}`}>
      <circle cx="20" cy="20" r="18" pathLength="1" transform="rotate(-90 20 20)" />
      <path d="M12.5 20.6l5 5 10-10.6" pathLength="1" />
    </svg>
  )
}
