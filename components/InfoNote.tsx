"use client"

import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from "react"
import { createPortal } from "react-dom"
import { InfoIcon } from "./icons"

// How long it takes to fade, in and out.
const FADE_MS = 200
const GAP = 10
const EDGE = 14

/**
 * An ⓘ beside a heading, and what it's about, in a small card that fades in
 * right over it. A press anywhere else fades it out again, and so do the ⓘ,
 * ESC and scrolling away from it.
 *
 * The card's drawn at the end of the page (a portal), so that nothing it's in,
 * a menu that scrolls or a part that folds, cuts it off.
 */
export function InfoNote({ about, children }: { about: string; children: ReactNode }) {
  const id = useId()
  const button = useRef<HTMLButtonElement>(null)
  const card = useRef<HTMLDivElement>(null)
  // Up, on its way out, or not there.
  const [state, setState] = useState<"open" | "leaving" | null>(null)
  const [at, setAt] = useState<{ left: number; bottom: number; point: number } | null>(null)

  useLayoutEffect(() => {
    if (state !== "open" || !button.current || !card.current) return
    const [from, { offsetWidth: width }] = [button.current.getBoundingClientRect(), card.current]
    const middle = from.left + from.width / 2
    const left = Math.max(EDGE, Math.min(window.innerWidth - EDGE - width, middle - width / 2))
    setAt({ left, bottom: window.innerHeight - from.top + GAP, point: middle - left })
  }, [state])

  useEffect(() => {
    if (state !== "leaving") return
    const timer = window.setTimeout(() => {
      setState(null)
      setAt(null)
    }, FADE_MS)
    return () => window.clearTimeout(timer)
  }, [state])

  useEffect(() => {
    if (state !== "open") return
    const close = () => setState("leaving")
    const onPress = (event: PointerEvent) => {
      const { target } = event
      if (target instanceof Node && (card.current?.contains(target) || button.current?.contains(target))) return
      close()
    }
    // Its own, not the menu's it's in.
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return
      event.preventDefault()
      event.stopImmediatePropagation()
      close()
    }
    window.addEventListener("pointerdown", onPress, { capture: true })
    window.addEventListener("keydown", onKey, { capture: true })
    window.addEventListener("scroll", close, { capture: true, passive: true })
    window.addEventListener("resize", close)
    return () => {
      window.removeEventListener("pointerdown", onPress, { capture: true })
      window.removeEventListener("keydown", onKey, { capture: true })
      window.removeEventListener("scroll", close, { capture: true })
      window.removeEventListener("resize", close)
    }
  }, [state])

  return (
    <>
      <button
        ref={button}
        type="button"
        aria-label={about}
        aria-expanded={state === "open"}
        aria-controls={state ? id : undefined}
        onClick={() => setState(state === "open" ? "leaving" : "open")}
        className="relative inline-flex shrink-0 text-black/45 transition-colors after:absolute after:-inset-3 hover:text-black dark:text-white/50 dark:hover:text-white"
      >
        <InfoIcon className="h-3.5 w-3.5" />
      </button>
      {state &&
        createPortal(
          <div
            ref={card}
            id={id}
            role="status"
            // A press on it is only on it.
            onClick={(event) => event.stopPropagation()}
            style={at ? { left: at.left, bottom: at.bottom, transitionDuration: `${FADE_MS}ms` } : { visibility: "hidden" }}
            className={`fixed z-[70] w-[236px] rounded-xl border border-black/10 bg-white px-3.5 py-3 text-[10.5px] leading-[1.65] tracking-[0.1em] text-pretty text-black/75 shadow-lg transition-opacity ease-out dark:border-white/15 dark:bg-neutral-800 dark:text-white/85 ${
              at && state === "open" ? "opacity-100" : "opacity-0"
            }`}
          >
            {children}
            {at && (
              <span
                aria-hidden
                style={{ left: at.point - 5 }}
                className="absolute -bottom-[5.5px] h-2.5 w-2.5 rotate-45 border-r border-b border-black/10 bg-white dark:border-white/15 dark:bg-neutral-800"
              />
            )}
          </div>,
          document.body
        )}
    </>
  )
}

/** The one beside PRICE, in ADD ITEM and a piece's edit menu. */
export const PriceInfo = () => (
  <InfoNote about="What the price is for">
    WHAT YOU PAID FOR IT. IT GOES TOWARD YOUR ANALYTICS: WHAT YOUR WARDROBE COST IN ALL, AND BY CATEGORY. LEAVE IT EMPTY IF YOU&apos;RE NOT CURIOUS.
  </InfoNote>
)
