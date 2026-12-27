"use client"

import { useRef, useState } from "react"
import { CameraIcon, CloseIcon } from "@/components/icons"

// The Add Item form's box and rows: a sheet that rises from the bottom of a
// phone (a card in the middle of a wider screen), its grabber, a photo
// tile, and an on/off switch.

export const detailField =
  "w-full min-w-0 rounded-lg border border-black/10 bg-white px-3 py-2 text-sm tracking-normal text-black dark:border-white/10 dark:bg-neutral-900 dark:text-white"

/**
 * The box ADD ITEM opens in, and the first-photo tutorial that stands in for
 * it. On a phone, a sheet along the bottom edge, rounded along its top,
 * clear of the home indicator, sliding up as it opens; on a wider screen, a
 * card in the middle, easing in.
 */
export function addSheetClass(open: boolean): string {
  return `max-h-[92dvh] w-full flex-col gap-5 overflow-y-auto overscroll-contain rounded-t-[28px] bg-white px-5 pt-2.5 pb-[calc(1.25rem+env(safe-area-inset-bottom,0px))] shadow-lg transition-[translate,scale,opacity] duration-300 ease-out sm:max-h-full sm:w-[520px] sm:max-w-full sm:gap-6 sm:rounded-2xl sm:p-8 sm:duration-200 dark:bg-neutral-900 ${
    open ? "sm:scale-100 sm:opacity-100" : "max-sm:translate-y-full sm:scale-95 sm:opacity-0"
  }`
}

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

/**
 * The front or back photo, once the form has one: the photo, or a dashed +
 * for the back that's still to come, with its name under it. With
 * `onRemove`, a small × in its corner takes it away again.
 */
export function PhotoTile({
  label,
  preview,
  sub,
  onClick,
  onRemove,
  removeLabel,
}: {
  label: string
  preview: string | null
  sub: string
  onClick: () => void
  onRemove?: () => void
  removeLabel?: string
}) {
  return (
    <div className="relative flex min-w-0 flex-col gap-2">
      <button
        type="button"
        onClick={onClick}
        aria-label={`${label}: ${sub}`}
        className={`flex aspect-[4/3] w-full items-center justify-center overflow-hidden rounded-2xl transition-colors duration-150 ${
          preview
            ? "border border-black/10 bg-neutral-50 dark:border-white/10 dark:bg-neutral-800"
            : "border border-dashed border-black/25 text-black/55 hover:border-black/45 hover:bg-black/[0.02] dark:border-white/25 dark:text-white/55 dark:hover:border-white/45 dark:hover:bg-white/[0.03]"
        }`}
      >
        {preview ? <img src={preview} alt="" className="h-full w-full object-cover" /> : <CameraIcon className="h-6 w-6" />}
      </button>
      <span className="flex flex-col gap-0.5 text-center">
        <span className="text-[11px] tracking-[0.18em]">{label}</span>
        <span className="text-[11px] tracking-wide text-black/50 dark:text-white/50">{sub}</span>
      </span>
      {onRemove && (
        <button
          type="button"
          onClick={onRemove}
          aria-label={removeLabel}
          className="absolute top-2 right-2 flex h-7 w-7 items-center justify-center rounded-full bg-white/90 text-black shadow-sm transition-colors hover:bg-white dark:bg-neutral-900/90 dark:text-white dark:hover:bg-neutral-900"
        >
          <CloseIcon className="h-3.5 w-3.5" />
        </button>
      )}
    </div>
  )
}

/** A label with the app's pill switch, as on the item page. */
export function SwitchRow({
  label,
  checked,
  onChange,
}: {
  label: string
  checked: boolean
  onChange: (next: boolean) => void
}) {
  return (
    <label className="flex items-center justify-between gap-3">
      {label}
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={`relative h-5 w-9 shrink-0 rounded-full transition-colors duration-200 ${
          checked ? "bg-black dark:bg-white" : "bg-black/15 dark:bg-white/15"
        }`}
      >
        <span
          className={`absolute top-0.5 left-0.5 h-4 w-4 rounded-full bg-white shadow-sm transition-transform duration-200 dark:bg-neutral-900 ${
            checked ? "translate-x-4" : "translate-x-0"
          }`}
        />
      </button>
    </label>
  )
}
