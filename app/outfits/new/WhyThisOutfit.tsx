"use client"

import { useEffect, useId, useRef, useState } from "react"
import { ChevronDownIcon } from "@/components/icons"

// WHY THIS OUTFIT, under the outfit GUIDED SHUFFLE picked: a button that
// opens AI's reason for it in a card just above, over the outfit, and folds
// it away again. Folded until it's asked for. ESC or a press anywhere else
// folds it too.
//
// The card hangs from the nearest `relative` around the button, so where
// it's put says how wide it can be: `card` places it (./page.tsx).
export function WhyThisOutfit({ why, card }: { why: string; card: string }) {
  const [open, setOpen] = useState(false)
  const id = useId()
  const buttonRef = useRef<HTMLButtonElement | null>(null)
  const cardRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    if (!open) return
    const fold = () => setOpen(false)
    const outside = (event: PointerEvent) => {
      const on = event.target as Node
      if (!buttonRef.current?.contains(on) && !cardRef.current?.contains(on)) fold()
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") fold()
    }
    document.addEventListener("pointerdown", outside)
    document.addEventListener("keydown", onKey)
    return () => {
      document.removeEventListener("pointerdown", outside)
      document.removeEventListener("keydown", onKey)
    }
  }, [open])

  return (
    <>
      {/* A little taller to a finger than it looks. */}
      <button
        ref={buttonRef}
        type="button"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        aria-controls={id}
        className="relative flex h-8 items-center gap-1.5 rounded-full border border-black/20 pl-3.5 pr-2.5 text-[10px] tracking-[0.16em] text-black/80 transition-colors duration-150 before:absolute before:-inset-x-1 before:-inset-y-1.5 hover:border-black/45 hover:text-black dark:border-white/20 dark:text-white/80 dark:hover:border-white/45 dark:hover:text-white"
      >
        WHY THIS OUTFIT
        {/* Points the way the card goes: up to open, down to fold. */}
        <ChevronDownIcon className={`h-3.5 w-3.5 shrink-0 transition-transform duration-300 ${open ? "" : "rotate-180"}`} />
      </button>
      <div
        ref={cardRef}
        id={id}
        inert={!open}
        className={`absolute bottom-full z-20 rounded-xl border border-black/10 bg-white px-4 py-3.5 text-left shadow-lg transition-[opacity,translate,visibility] duration-200 ease-out motion-reduce:translate-y-0 dark:border-white/15 dark:bg-neutral-900 ${card} ${
          open ? "visible translate-y-0 opacity-100" : "invisible translate-y-3 opacity-0"
        }`}
      >
        <p className="sentence text-pretty text-black/80 dark:text-white/85">{why}</p>
      </div>
    </>
  )
}
