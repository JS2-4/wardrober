"use client"

import { useEffect, useRef, useState, type ComponentProps, type ReactNode } from "react"

// A button that's held for a second rather than tapped: the ones that put a
// tip or a how-to away (./Tips.tsx, app/FirstPhotoTutorial.tsx,
// ./InstallPrompt.tsx, app/AddMoreTip.tsx), so that nobody's through them all
// before they've read a word. It fills from left to right while it's held, and
// once it's full it's done. Let go of early, it empties again and says HOLD.
//
// A keyboard holds it with Enter or the space bar. A screen reader presses it
// rather than holding it, and that's enough.

const HOLD_MS = 1000
// How many times faster it empties than it fills.
const EMPTIES = 5
// How long it says HOLD for.
const HINT_MS = 1500
// How far off it a finger can slide and still be holding it.
const SLACK = 24

const FULL = "bg-black text-white dark:bg-neutral-200 dark:text-black"
const LOOKS = {
  // As it is, as it is while it's held, and what fills it.
  solid: { rest: FULL, held: "bg-black/15 text-black dark:bg-white/15 dark:text-white", fill: FULL },
  outline: { rest: "border border-black/10 hover:border-black/30 dark:border-white/10 dark:hover:border-white/30", held: "border border-black/10 dark:border-white/10", fill: FULL },
  text: { rest: "text-black/50 hover:text-black dark:text-white/50 dark:hover:text-white", held: "text-black/50 dark:text-white/50", fill: "text-black dark:text-white" },
}

export function HoldButton({
  look,
  className = "",
  onHeld,
  children,
  ...rest
}: Pick<ComponentProps<"button">, "autoFocus"> & {
  look: keyof typeof LOOKS
  className?: string
  onHeld: () => void
  children: ReactNode
}) {
  const fill = useRef<HTMLSpanElement>(null)
  const filling = useRef<Animation | null>(null)
  const hint = useRef<number | null>(null)
  // Whether it's held this moment, for what comes before the next drawing of it.
  const holding = useRef(false)
  const [now, setNow] = useState<"rest" | "held" | "early">("rest")
  const unhint = () => {
    if (hint.current !== null) window.clearTimeout(hint.current)
    hint.current = null
  }
  useEffect(
    () => () => {
      unhint()
      filling.current?.cancel()
    },
    []
  )

  function hold() {
    if (!fill.current || holding.current) return
    holding.current = true
    unhint()
    setNow("held")
    // Still emptying from last time, it goes on from there.
    if (filling.current) {
      filling.current.playbackRate = 1
      return
    }
    const animation = fill.current.animate([{ clipPath: "inset(0 100% 0 0)" }, { clipPath: "inset(0 0% 0 0)" }], { duration: HOLD_MS, fill: "both" })
    filling.current = animation
    animation.onfinish = () => {
      if (animation.playbackRate > 0) return onHeld()
      animation.cancel()
      filling.current = null
    }
  }

  function letGo() {
    const animation = filling.current
    if (!holding.current || !animation || animation.playState === "finished") return
    holding.current = false
    animation.playbackRate = -EMPTIES
    setNow("early")
    hint.current = window.setTimeout(() => setNow("rest"), HINT_MS)
  }

  const { rest: still, held, fill: full } = LOOKS[look]
  // Both always there, one over the other, so it keeps its size, and the name
  // it's read out by.
  const word = "col-start-1 row-start-1 transition-opacity duration-150"
  const says = (
    <span className="grid justify-items-center">
      <span className={`${word} ${now === "early" ? "opacity-0" : ""}`}>{children}</span>
      <span aria-hidden className={`${word} ${now === "early" ? "" : "opacity-0"}`}>
        HOLD
      </span>
    </span>
  )
  return (
    <button
      {...rest}
      type="button"
      onPointerDown={(event) => {
        if (event.button !== 0) return
        event.currentTarget.setPointerCapture(event.pointerId)
        hold()
      }}
      onPointerMove={(event) => {
        const { left, right, top, bottom } = event.currentTarget.getBoundingClientRect()
        const { clientX: x, clientY: y } = event
        if (x < left - SLACK || x > right + SLACK || y < top - SLACK || y > bottom + SLACK) letGo()
      }}
      onPointerUp={letGo}
      onPointerCancel={letGo}
      onKeyDown={(event) => {
        if (event.key !== "Enter" && event.key !== " ") return
        event.preventDefault()
        if (!event.repeat) hold()
      }}
      onKeyUp={(event) => {
        if (event.key !== "Enter" && event.key !== " ") return
        event.preventDefault()
        letGo()
      }}
      onBlur={letGo}
      // Pressed by a screen reader, which is no press of a finger or a key.
      onClick={(event) => event.detail === 0 && !holding.current && onHeld()}
      // A phone's own menu for something that's held.
      onContextMenu={(event) => event.preventDefault()}
      className={`relative flex touch-none items-center justify-center transition-colors duration-150 select-none [-webkit-touch-callout:none] ${now === "held" ? held : still} ${className}`}
    >
      {says}
      <span
        ref={fill}
        aria-hidden
        style={{ clipPath: "inset(0 100% 0 0)" }}
        className={`pointer-events-none absolute flex items-center justify-center rounded-[inherit] ${look === "outline" ? "-inset-px" : "inset-0"} ${full}`}
      >
        {says}
      </span>
    </button>
  )
}
