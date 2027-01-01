"use client"

import { useEffect, useRef, useState } from "react"
import { flushSync } from "react-dom"

// An outfit that's still being named and rated: its pieces pop as the app's
// icon does as it opens (icon-pops in app/globals.css), in a wave that goes
// down them, and after a breath, round again. Once it's known, its card comes in
// again with it. Neither for someone who's asked for less motion.

const quiet = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches

// Each is a softer, slower icon-pops: no jolt at either end of it, nor as it
// turns. As `scale`, which leaves alone how a piece is turned.
const SOFT = "cubic-bezier(0.37, 0, 0.63, 1)"
const POP_MS = 820
// The next starts while the one before it is still on its way up; and once the
// last is back, there's a breath before the first goes again.
const NEXT_MS = 290
const REST_MS = 160
// The first, as the card or the page it's on comes to rest.
const FIRST_MS = 380

/**
 * For the board they're laid out on (components/FlatLay.tsx), where each says
 * whose turn it goes in (data-turn); `which` is what's on it. As `on` ends,
 * one that's on its way finishes, and none starts.
 */
export function usePopping(on: boolean, which: string) {
  const board = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!on || quiet() || !board.current) return
    const pieces = [...board.current.querySelectorAll<HTMLElement>("[data-turn]")]
    const last = Math.max(0, ...pieces.map(({ dataset }) => Number(dataset.turn)))
    // Once round them all.
    const round = last * NEXT_MS + POP_MS + REST_MS
    const pop = POP_MS / round
    const pops = pieces.map((piece) =>
      piece.animate(
        [
          { scale: 1, easing: SOFT },
          { scale: 1.15, offset: 0.4 * pop, easing: SOFT },
          { scale: 0.98, offset: 0.76 * pop, easing: SOFT },
          { scale: 1, offset: pop },
          { scale: 1 },
        ],
        { duration: round, iterations: Infinity, delay: FIRST_MS + Number(piece.dataset.turn) * NEXT_MS }
      )
    )
    return () => {
      for (const one of pops) {
        const { progress, currentIteration } = one.effect!.getComputedTiming()
        if (progress == null || currentIteration == null || progress >= pop) one.cancel()
        else one.effect!.updateTiming({ iterations: currentIteration + 1 })
      }
    }
  }, [on, which])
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
