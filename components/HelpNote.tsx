"use client"

import { useEffect, useRef, type ReactNode } from "react"
import { useTips } from "./Tips"
import type { NoteId } from "./tipsLeft"

/**
 * A small note that explains or reassures, with HIDE under it. Hidden, it's
 * gone until tips are switched off and on again (SETTINGS → TUTORIALS), and
 * while they're off there are none. Only for what can be done without: not
 * what a question, a warning, an error or an empty page says.
 */
export function HelpNote({ id, textId, centered = false, className = "", children }: {
  id: NoteId
  /** For what it describes (aria-describedby). */
  textId?: string
  centered?: boolean
  className?: string
  children: ReactNode
}) {
  const { showsNote, noteShown, putNoteAway } = useTips()
  const box = useRef<HTMLSpanElement>(null)
  const shows = showsNote(id)
  useEffect(() => {
    if (shows) noteShown(id)
  })
  if (!shows) return null

  function hide() {
    const all = box.current
    if (!all || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return putNoteAway(id)
    all.style.overflow = "hidden"
    all
      .animate([{ height: `${all.offsetHeight}px`, opacity: 1 }, { height: "0px", opacity: 0 }], { duration: 260, easing: "cubic-bezier(0.32, 0.72, 0, 1)", fill: "forwards" })
      .finished.then(
        () => putNoteAway(id),
        () => putNoteAway(id)
      )
  }

  return (
    <span ref={box} className={`flex flex-col gap-1.5 ${centered ? "items-center text-center" : "items-start text-left"} ${className}`}>
      <span id={textId} className="sentence text-black/60 dark:text-white/60">
        {children}
      </span>
      <button
        type="button"
        // It can be in a <label>, whose box this isn't.
        onClick={(event) => {
          event.preventDefault()
          event.stopPropagation()
          hide()
        }}
        aria-label="Hide this note"
        className="relative text-[9.5px] leading-4 tracking-[0.18em] text-black/50 underline decoration-black/25 underline-offset-[3px] transition-colors after:absolute after:-inset-x-4 after:-inset-y-3 hover:text-black dark:text-white/50 dark:decoration-white/30 dark:hover:text-white"
      >
        HIDE
      </button>
    </span>
  )
}
