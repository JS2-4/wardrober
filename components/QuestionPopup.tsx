"use client"

import { useEffect, useRef, type ReactNode } from "react"
import { createPortal } from "react-dom"

/** How what a question says is written, under its title: small, and in capitals. */
export const questionLine = "text-[11px] leading-relaxed tracking-[0.14em] text-balance text-black/60 dark:text-white/60"

/**
 * A small question before something that matters: what it is, what it means,
 * and yes or no (./DeletePopup.tsx, and going public or private). ESC is a no,
 * and is only its own: whatever it's over stays as it is.
 */
export function QuestionPopup({ title, yes, busy = false, onYes, onNo, children }: { title: string; yes: string; busy?: boolean; onYes: () => void; onNo: () => void; children: ReactNode }) {
  const card = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const before = document.activeElement
    card.current?.focus({ preventScroll: true })
    return () => {
      if (before instanceof HTMLElement && before.isConnected) before.focus({ preventScroll: true })
    }
  }, [])
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return
      event.preventDefault()
      event.stopImmediatePropagation()
      if (!busy) onNo()
    }
    window.addEventListener("keydown", onKey, { capture: true })
    return () => window.removeEventListener("keydown", onKey, { capture: true })
  }, [busy, onNo])

  return createPortal(
    <div
      // What it's over isn't pressed through it.
      onClick={(event) => event.stopPropagation()}
      className="animate-fade-in fixed inset-0 z-[60] flex items-center justify-center bg-black/20 p-4 text-black dark:bg-black/40 dark:text-white"
    >
      <div
        ref={card}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="question-title"
        aria-describedby="question-about"
        tabIndex={-1}
        className="flex w-[360px] max-w-full flex-col gap-6 rounded-2xl border border-black/5 bg-white p-6 shadow-lg outline-none dark:border-white/10 dark:bg-neutral-900"
      >
        <h2 id="question-title" className="text-xs tracking-widest">
          {title}
        </h2>
        <div id="question-about" className="flex flex-col gap-4">
          {children}
        </div>
        <div className="flex gap-3">
          <button
            type="button"
            onClick={onYes}
            disabled={busy}
            className="flex-1 rounded-lg bg-black py-2 text-xs tracking-widest text-white disabled:opacity-50 dark:bg-neutral-200 dark:text-black"
          >
            {yes}
          </button>
          <button type="button" onClick={onNo} className="flex-1 rounded-lg border border-black/10 py-2 text-xs tracking-widest dark:border-white/10">
            CANCEL
          </button>
        </div>
      </div>
    </div>,
    document.body
  )
}
