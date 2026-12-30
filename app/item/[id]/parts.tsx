import Link from "next/link"
import type { FunctionReturnType } from "convex/server"
import { api } from "@/convex/_generated/api"
import { smallBack, smallFront } from "../../smallPhotos"
import { pieceHref } from "../../pieceHref"
import { dontWait, FlyingPhoto } from "@/components/FlyingPhoto"
import { CheckIcon } from "@/components/icons"

// Smaller parts of the piece page: the edit menu's switch, checkbox and field
// styles, closet piece tiles, and two icons.

export type PhotoSide = "front" | "back"

// The edit menu's fields and pills, as the closet's Add Item modal has them
// (detailField and its category pills in app/page.tsx).
export const editField =
  "w-full min-w-0 rounded-lg border border-black/10 bg-white px-3 py-2 text-sm tracking-normal text-black dark:border-white/10 dark:bg-neutral-900 dark:text-white"

export const editPillOn = "border-black bg-black text-white dark:border-neutral-200 dark:bg-neutral-200 dark:text-black"

export const editPillOff =
  "border-black/10 text-black/50 hover:text-black dark:border-white/10 dark:text-white/50 dark:hover:text-white"

// An on/off row in the edit menu: Add Item's SwitchRow (app/page.tsx).
export function EditSwitch({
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

/** One to tick, under a switch. */
export function EditCheck({ label, checked, onChange }: { label: string; checked: boolean; onChange: (next: boolean) => void }) {
  return (
    <button type="button" role="checkbox" aria-checked={checked} onClick={() => onChange(!checked)} className="flex min-h-9 items-center gap-2.5 text-left">
      <span
        aria-hidden
        className={`flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-[5px] border transition-colors duration-200 ${
          checked ? "border-black bg-black text-white dark:border-white dark:bg-white dark:text-black" : "border-black/30 dark:border-white/35"
        }`}
      >
        <CheckIcon className={`h-3 w-3 transition-[opacity,scale] duration-200 ${checked ? "scale-100 opacity-100" : "scale-50 opacity-0"}`} />
      </span>
      {label}
    </button>
  )
}

export type ClosetPiece = FunctionReturnType<typeof api.items.getAllItems>[number]

// A piece from the closet, as a tile that opens its page, its photo flying
// there if it `flies`, and which comes back to `from`. `named` adds its name
// under it.
export function PieceTile({ piece, named = false, flies, from }: { piece: ClosetPiece; named?: boolean; flies: boolean; from: string }) {
  const label = piece.name ?? piece.code
  // The photo its closet tile shows: the back, if it's been put first.
  const backFirst = piece.backFirst === true && !!piece.backImageUrl
  const photoUrl = backFirst ? smallBack(piece) : smallFront(piece)
  return (
    <Link href={pieceHref(piece._id, from, photoUrl)} title={label} className="group flex min-w-0 flex-col gap-2">
      <span className="flex aspect-square items-center justify-center overflow-hidden rounded-[13px] border border-black/40 p-1.5 transition-colors group-hover:border-black/60 lg:aspect-[5/4] lg:rounded-[8px] lg:border-black/10 lg:bg-neutral-50 lg:p-[10px] lg:group-hover:border-black/30 dark:border-white/50 dark:group-hover:border-white/70 dark:lg:border-white/15 dark:lg:bg-[#141414] dark:lg:group-hover:border-white/30">
        {photoUrl ? (
          <FlyingPhoto id={flies ? piece._id : null}>
            <span className="block aspect-square w-full lg:aspect-auto lg:h-full">
              <img
                src={photoUrl}
                alt={label}
                onLoad={dontWait}
                className="h-full w-full object-contain max-lg:scale-110"
                style={piece.needsFlip && !backFirst ? { transform: "scaleX(-1)" } : undefined}
              />
            </span>
          </FlyingPhoto>
        ) : (
          <span className="text-[10px] tracking-widest text-black/30 dark:text-white/30">{piece.code}</span>
        )}
      </span>
      {named && (
        <span className="truncate text-center text-[10.5px] tracking-[0.08em] lg:text-[13px] lg:tracking-[0.04em] lg:text-black/75 dark:lg:text-white/75">
          {label}
        </span>
      )}
    </Link>
  )
}

export const detailsNote = "sentence text-black/55 dark:text-white/55"

export function ChevronIcon({ direction, className }: { direction: "left" | "right"; className?: string }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden
    >
      <path d={direction === "left" ? "M15 5l-7 7 7 7" : "M9 5l7 7-7 7"} />
    </svg>
  )
}

// The bars beside PIECE ANALYTICS.
export function BarsIcon({ className }: { className?: string }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      className={className}
      aria-hidden
    >
      <path d="M5 20v-6M10 20V6M15 20v-9M20 20v-4" />
    </svg>
  )
}

// For a column that scrolls on its own: marks it data-more while there's
// more of it below, which fades its foot (.fade-more in app/globals.css), so
// a column cut off by the edge of the photo card reads as one that goes on.
// A ref callback; React runs what it returns when the column goes.
export function fadeWhenMoreBelow(column: HTMLElement | null) {
  if (!column) return
  const update = () =>
    column.toggleAttribute("data-more", column.scrollTop + column.clientHeight < column.scrollHeight - 2)
  // The column, and the one box holding everything in it, which grows with
  // whatever's added or opened inside.
  const resized = new ResizeObserver(update)
  resized.observe(column)
  if (column.firstElementChild) resized.observe(column.firstElementChild)
  column.addEventListener("scroll", update, { passive: true })
  update()
  return () => {
    resized.disconnect()
    column.removeEventListener("scroll", update)
  }
}
