"use client"

import { useEffect, useRef, useState } from "react"
import { flushSync } from "react-dom"

// An outfit that's still being named and rated: its pieces pop as the app's
// icon does as it opens (icon-pops in app/globals.css), in a wave that goes
// down them and round again, in time with the bar where its name will be. Once
// it's known, its card comes in again with it.
// Neither for someone who's asked for less motion.

const quiet = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches

// They keep time with the bar that shimmers where its name will be (LoadingBar,
// ./OutfitParts.tsx; .animate-shimmer in app/globals.css): once round the
// pieces for each time the light goes across it, with the first of them at its
// biggest as the light's in the middle. This long, if there's no bar to go by.
const SWEEP_MS = 2600
const LEAD = 0.6 / 2.6
// They go a little faster than the light does: round in this much of it, with a
// breath before the next.
const AROUND = 2.1 / 2.6
// Each takes half of that, a softer, slower icon-pops: no jolt at either end of
// it, nor as it turns. So one's always on its way up as another comes down.
// As `scale`, which leaves alone how a piece is turned.
const SOFT = "cubic-bezier(0.37, 0, 0.63, 1)"
const POP = AROUND / 2
const ROUND: Keyframe[] = [
  { scale: 1, easing: SOFT },
  { scale: 1.15, offset: 0.4 * POP, easing: SOFT },
  { scale: 0.98, offset: 0.76 * POP, easing: SOFT },
  { scale: 1, offset: POP },
  { scale: 1 },
]
// The longest it's worth waiting for the first of them to start.
const SOON = 0.3

/** The light going across the bar that's nearest. */
function sweepBy(board: HTMLElement): Animation | null {
  for (let around: HTMLElement | null = board; around; around = around.parentElement) {
    // Those that are only on another width of screen have none.
    for (const bar of around.querySelectorAll(".animate-shimmer")) {
      const sweep = bar.getAnimations()[0]
      if (sweep) return sweep
    }
  }
  return null
}

/**
 * For the board they're laid out on (components/FlatLay.tsx), where each says
 * whose turn it goes in (data-turn); `which` is what's on it. As `on` ends,
 * one that's on its way finishes, and none starts.
 */
export function usePopping(on: boolean, which: string) {
  const board = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!on || quiet() || !board.current) return
    const around = board.current
    const rounds: Animation[] = []
    let over = false
    const go = (sweep: Animation | null) => {
      if (over) return
      const pieces = [...around.querySelectorAll<HTMLElement>("[data-turn]")]
      const turns = Math.max(0, ...pieces.map(({ dataset }) => Number(dataset.turn))) + 1
      const now = Number(document.timeline.currentTime ?? 0)
      const long = Number(sweep?.effect?.getComputedTiming().duration ?? SWEEP_MS)
      // When the first of them next starts; or if that's a while, when it last
      // did, for the rest to join in where they'd be.
      let first = Number(sweep?.startTime ?? now) + LEAD * long
      first += Math.ceil((now - first) / long) * long
      if (first - now > SOON * long) first -= long
      for (const piece of pieces) {
        const starts = first + (Number(piece.dataset.turn) / turns) * AROUND * long
        const round = piece.animate(ROUND, { duration: long, iterations: Infinity })
        round.startTime = starts < now ? starts + long : starts
        rounds.push(round)
      }
    }
    // The bar's put up with them, and hasn't a time until it's drawn.
    const sweep = sweepBy(around)
    if (sweep) sweep.ready.then(go, () => go(null))
    else go(null)
    return () => {
      over = true
      for (const round of rounds) {
        const { progress, currentIteration } = round.effect!.getComputedTiming()
        if (progress == null || currentIteration == null || progress >= POP) round.cancel()
        else round.effect!.updateTiming({ iterations: currentIteration + 1 })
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
