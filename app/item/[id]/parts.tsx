import { useState } from "react"
import Link from "next/link"
import type { FunctionReturnType } from "convex/server"
import { api } from "@/convex/_generated/api"
import { skeletonShape, type Category } from "../../closetCatalog"
import { smallBack, smallFront } from "../../smallPhotos"
import { pieceHref } from "../../pieceHref"
import { dontWait, FlyingPhoto } from "@/components/FlyingPhoto"

// Smaller parts of the piece page: the photo version controls, the edit
// menu's switch and field styles, closet piece tiles, and two icons.

export type PhotoSide = "front" | "back"

// Under each saved photo in the edit menu: make an AI clean-up of it, or —
// once there is one — switch between it and the original, or redo it. These
// act straight away rather than on SAVE: they work on the photo that's
// already saved, both versions are always kept, and any of them can be
// undone from right here. The segmented control is the same one as the
// sizing page's IN / LB · CM / KG switch.
export function PhotoVersionControls({
  version,
  busy,
  error,
  onEnhance,
  onShow,
}: {
  version: "ORIGINAL" | "ENHANCED" | null
  busy: boolean
  error: string | null
  // Left out while the AI clean-up is off: no ENHANCE PHOTO or REDO.
  onEnhance?: () => void
  onShow: (version: "ORIGINAL" | "ENHANCED") => void
}) {
  return (
    <div className="flex flex-col gap-1.5 text-[10px] tracking-widest">
      {version === null ? (
        onEnhance && (
        <button
          type="button"
          onClick={onEnhance}
          disabled={busy}
          className="self-start text-black/60 underline-offset-4 transition-colors duration-200 hover:text-black hover:underline disabled:no-underline disabled:opacity-50 dark:text-white/60 dark:hover:text-white"
        >
          {busy ? "ENHANCING…" : "ENHANCE PHOTO"}
        </button>
        )
      ) : (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
          <div
            role="group"
            aria-label="Photo version"
            className="flex overflow-hidden rounded-lg border border-black/10 dark:border-white/10"
          >
            {(["ORIGINAL", "ENHANCED"] as const).map((option) => (
              <button
                key={option}
                type="button"
                aria-pressed={version === option}
                disabled={busy}
                onClick={() => {
                  if (version !== option) onShow(option)
                }}
                className={`px-2.5 py-1 transition-colors duration-200 ${
                  version === option
                    ? "bg-black text-white dark:bg-white dark:text-black"
                    : "text-black/50 hover:text-black disabled:opacity-50 dark:text-white/50 dark:hover:text-white"
                }`}
              >
                {option}
              </button>
            ))}
          </div>
          {onEnhance && (
          <button
            type="button"
            onClick={onEnhance}
            disabled={busy}
            className="text-black/50 transition-colors duration-200 hover:text-black disabled:opacity-50 dark:text-white/50 dark:hover:text-white"
          >
            {busy ? "ENHANCING…" : "REDO"}
          </button>
          )}
        </div>
      )}
      {error && (
        <p role="alert" className="sentence text-red-500 dark:text-red-400">
          {error}
        </p>
      )}
    </div>
  )
}

// In a photo's place while it's being enhanced (app/enhancing.ts): the
// loading tile's silhouette and its sweep (LoadingTile, app/closetTiles.tsx),
// as big as the piece in the photo is. It goes over the photo, which fades
// out as it fades in, and the other way round once the new one's there.
export function EnhancingPhoto({ on, category, subcategory }: { on: boolean; category: string; subcategory?: string }) {
  // Still there as it fades away.
  const [there, setThere] = useState(on)
  if (on && !there) setThere(true)
  if (!there) return null
  const shape = skeletonShape(category as Category, subcategory, 1)
  return (
    <span
      data-enhancing={on}
      onTransitionEnd={() => {
        if (!on) setThere(false)
      }}
      className={`pointer-events-none absolute inset-0 flex items-center justify-center transition-opacity duration-300 [container-type:size] starting:opacity-0 ${
        on ? "opacity-100" : "opacity-0"
      }`}
    >
      {/* As square as a photo is, in the middle of whatever it's in. */}
      <span aria-hidden className="relative block h-[100cqmin] w-[100cqmin] overflow-hidden">
        <span className="block bg-neutral-200 dark:bg-neutral-700" style={shape} />
        <span className="animate-shimmer block" style={shape} />
      </span>
      {on && (
        <span role="status" className="sr-only">
          Enhancing the photo
        </span>
      )}
    </span>
  )
}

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
