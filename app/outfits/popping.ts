"use client"

import { useEffect, useRef, useState } from "react"
import { flushSync } from "react-dom"

// An outfit that's still being named and rated: its pieces pop, one after
// another and round again, each as the app's icon does as it opens (icon-pops
// in app/globals.css). Once it's known, its card comes in again with it.
// Neither for someone who's asked for less motion.

const quiet = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches

// icon-pops, as `scale`, which leaves alone how a piece is turned.
const POP: Keyframe[] = [
  { scale: 1, easing: "cubic-bezier(0.2, 0.9, 0.3, 1)" },
  { scale: 1.13, offset: 0.36, easing: "cubic-bezier(0.4, 0, 0.6, 1)" },
  { scale: 0.97, offset: 0.74, easing: "ease-out" },
  { scale: 1 },
]
const POP_MS = 380
// The first, once the card or the page it's on is in; each of the rest as the
// one before it is back; and round again after a moment.
const FIRST_MS = 450
const NEXT_MS = 290
const AGAIN_MS = 800

/**
 * For the board they're laid out on (components/FlatLay.tsx), where each says
 * whose turn it goes in (data-turn). One that's popping as `on` ends finishes.
 */
export function usePopping(on: boolean) {
  const board = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!on || quiet()) return
    let turn = 0
    const pop = () => {
      // Looked for each time: they can change as it goes.
      const pieces = [...(board.current?.querySelectorAll<HTMLElement>("[data-turn]") ?? [])]
      const turns = Math.max(0, ...pieces.map(({ dataset }) => Number(dataset.turn) + 1))
      if (turn >= turns) turn = 0
      for (const piece of pieces) if (Number(piece.dataset.turn) === turn) piece.animate(POP, POP_MS)
      turn++
      timer = window.setTimeout(pop, turn < turns ? NEXT_MS : AGAIN_MS)
    }
    let timer = window.setTimeout(pop, FIRST_MS)
    return () => window.clearTimeout(timer)
  }, [on])
  return board
}

const OUT_MS = 180

/**
 * For a card: whether it's to be shown as still loading. It goes on being
 * until the card's faded out, and it comes back in, as cards do, with what's
 * been found.
 */
export function useComesInAgain(loading: boolean) {
  const card = useRef<HTMLDivElement>(null)
  const [shown, setShown] = useState(loading)
  if (loading && !shown) setShown(true)
  const done = shown && !loading
  useEffect(() => {
    if (!done) return
    const element = card.current
    const out = element?.animate({ opacity: [1, 0] }, { duration: quiet() ? 0 : OUT_MS, easing: "ease-out", fill: "forwards" })
    let gone = false
    const back = () => {
      if (gone) return
      flushSync(() => setShown(false))
      // animate-fade-in-up (app/globals.css).
      if (!quiet()) {
        element?.animate(
          [
            { opacity: 0, transform: "translateY(12px)" },
            { opacity: 1, transform: "translateY(0)" },
          ],
          { duration: 400, easing: "ease-out" }
        )
      }
      out?.cancel()
    }
    // Cancelled, if it's loading again or the card's gone.
    if (out) out.finished.then(back, () => {})
    return () => {
      gone = true
      out?.cancel()
    }
  }, [done])
  return { card, stillLoading: shown }
}
