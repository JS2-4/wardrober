"use client"

import { useEffect, useRef, useState } from "react"
import { flushSync } from "react-dom"

// An outfit that's still being named and rated: its pieces pop as the app's
// icon does as it opens (icon-pops in app/globals.css), in a wave that goes
// down them and round again. Once it's known, its card comes in again with it.
// Neither for someone who's asked for less motion.

const quiet = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches

// A softer, slower icon-pops, so that they run into one another: no jolt at
// either end of it, nor as it turns. As `scale`, which leaves alone how a
// piece is turned.
const SOFT = "cubic-bezier(0.37, 0, 0.63, 1)"
const POP: Keyframe[] = [
  { scale: 1, easing: SOFT },
  { scale: 1.1, offset: 0.4, easing: SOFT },
  { scale: 0.985, offset: 0.76, easing: SOFT },
  { scale: 1 },
]
const POP_MS = 800
// They go as a wave: each starts while the one before it is still on its way
// up, and the first again as the last comes back down, so it never stops.
const NEXT_MS = 160
const ROUND_MS = 480
// The first wave, as the card or the page it's on comes to rest.
const FIRST_MS = 380

/**
 * For the board they're laid out on (components/FlatLay.tsx), where each says
 * whose turn it goes in (data-turn). As `on` ends, those that are on their way
 * finish, and the rest don't start.
 */
export function usePopping(on: boolean) {
  const board = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!on || quiet()) return
    let wave: { pop: Animation; starts: number }[] = []
    const go = () => {
      // Looked for each time: they can change as it goes.
      const pieces = [...(board.current?.querySelectorAll<HTMLElement>("[data-turn]") ?? [])]
      const last = Math.max(0, ...pieces.map(({ dataset }) => Number(dataset.turn)))
      wave = pieces.map((piece) => {
        const starts = Number(piece.dataset.turn) * NEXT_MS
        return { starts, pop: piece.animate(POP, { duration: POP_MS, delay: starts }) }
      })
      // With only a piece or two, once they're back.
      timer = window.setTimeout(go, Math.max(POP_MS + 80, last * NEXT_MS + ROUND_MS))
    }
    let timer = window.setTimeout(go, FIRST_MS)
    return () => {
      window.clearTimeout(timer)
      for (const { pop, starts } of wave) if (Number(pop.currentTime ?? 0) <= starts) pop.cancel()
    }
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
