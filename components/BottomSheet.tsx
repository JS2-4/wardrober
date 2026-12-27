"use client"

import { useRef, useState } from "react"

// What a phone's sheets share (ADD ITEM's in app/page.tsx, OUTFIT OPTIONS on
// the outfits page): the bar across the top that says it can be dragged,
// and the drag that closes it.

/**
 * Dragging a phone's sheet down by its top closes it: past a third of the
 * way to the 120px it takes, or flicked down. It follows the finger while
 * held, and springs back if let go short. Not from a button in the top
 * (the ×), so a tap there is still a tap; not on a wider screen, where it's
 * a card.
 */
export function useSheetDrag(onClose: () => void) {
  const [offset, setOffset] = useState(0)
  const start = useRef<{ y: number; at: number } | null>(null)
  const end = (y: number) => {
    const from = start.current
    start.current = null
    setOffset(0)
    if (!from) return
    const moved = y - from.y
    const flicked = moved > 24 && moved / Math.max(1, performance.now() - from.at) > 0.6
    if (moved > 120 || flicked) onClose()
  }
  return {
    // On the sheet itself: where it's been dragged to.
    style: offset > 0 ? { translate: `0 ${offset}px`, transition: "none" } : undefined,
    // On its top.
    handle: {
      onPointerDown(event: React.PointerEvent<HTMLElement>) {
        if (window.matchMedia("(min-width: 640px)").matches) return
        if ((event.target as Element).closest("button, a, input")) return
        start.current = { y: event.clientY, at: performance.now() }
        event.currentTarget.setPointerCapture(event.pointerId)
      },
      onPointerMove(event: React.PointerEvent<HTMLElement>) {
        if (start.current) setOffset(Math.max(0, event.clientY - start.current.y))
      },
      onPointerUp(event: React.PointerEvent<HTMLElement>) {
        end(event.clientY)
      },
      onPointerCancel() {
        start.current = null
        setOffset(0)
      },
    },
  }
}

/** The bar across the top of a phone's sheet, saying it can be dragged. */
export function SheetGrabber() {
  return <span aria-hidden className="mx-auto block h-[5px] w-10 shrink-0 rounded-full bg-black/15 sm:hidden dark:bg-white/20" />
}
