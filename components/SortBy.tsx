"use client"

import { useEffect, useRef, useState } from "react"

/**
 * SORT BY and what drops down from it: the wardrobe's, and the outfits'. It
 * hangs from its left edge or its right (`align`), so that it stays on the
 * screen wherever it's put.
 */
export function SortBy<Key extends string>({
  options,
  at,
  onPick,
  align,
}: {
  options: readonly { key: Key; label: string }[]
  at: Key
  onPick: (key: Key) => void
  align: "left" | "right"
}) {
  const [open, setOpen] = useState(false)
  const box = useRef<HTMLDivElement>(null)

  // Closed by a click anywhere else, and by ESC.
  useEffect(() => {
    if (!open) return
    const onDown = (event: MouseEvent) => {
      if (!box.current?.contains(event.target as Node)) setOpen(false)
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false)
    }
    document.addEventListener("mousedown", onDown)
    document.addEventListener("keydown", onKey)
    return () => {
      document.removeEventListener("mousedown", onDown)
      document.removeEventListener("keydown", onKey)
    }
  }, [open])

  return (
    <div ref={box} className="relative">
      <button
        type="button"
        onClick={() => setOpen((was) => !was)}
        aria-haspopup="listbox"
        aria-expanded={open}
        /* pb-1 aligns this text with the category tabs, which carry pb-1 of
           their own to leave room for the active-tab underline. Without it
           SORT BY sits 2px below them. */
        className={`inline-flex shrink-0 items-center gap-2 pb-1 text-xs tracking-widest transition-colors duration-200 ${
          open ? "text-black dark:text-white" : "text-black/60 hover:text-black dark:text-white/60 dark:hover:text-white"
        }`}
      >
        SORT BY
        <svg
          xmlns="http://www.w3.org/2000/svg"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
          className={`h-3.5 w-3.5 transition-transform duration-200 sm:hidden ${open ? "rotate-180" : ""}`}
        >
          <path strokeLinecap="round" strokeLinejoin="round" d="M6 9l6 6 6-6" />
        </svg>
      </button>

      <div
        role="listbox"
        aria-label="Sort by"
        inert={!open}
        className={`absolute top-full z-20 mt-2 w-44 border border-black/10 bg-white py-1 shadow-lg transition-all duration-150 ease-out dark:border-white/10 dark:bg-neutral-900 ${
          align === "right" ? "right-0 origin-top-right" : "left-0 origin-top-left"
        } ${open ? "scale-100 opacity-100" : "pointer-events-none scale-95 opacity-0"}`}
      >
        {options.map((option) => (
          <button
            key={option.key}
            type="button"
            role="option"
            aria-selected={option.key === at}
            onClick={() => {
              onPick(option.key)
              setOpen(false)
            }}
            className={`block w-full px-3 py-2 text-left text-xs tracking-widest transition-colors duration-200 ${
              option.key === at
                ? "text-black font-medium dark:text-white"
                : "text-black/50 hover:text-black dark:text-white/50 dark:hover:text-white"
            }`}
          >
            {option.label}
          </button>
        ))}
      </div>
    </div>
  )
}
