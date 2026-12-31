"use client"

import { useCallback, useEffect, useRef, type CSSProperties } from "react"
import { edgeFade } from "@/components/EdgeFade"
import type { SliderEntry } from "@/components/OutfitSlider"

// BUILD OUTFIT's sheet on a phone (./page.tsx): a row's pieces as tiles to
// tap. Folded down, one strip that scrolls sideways (PieceStrip); pulled up,
// all of them in a grid, grouped by type in the order the closet's TYPE
// filter lists them (PieceGrid). The first tile is always the row's
// "nothing". A picked piece has a black edge and a tick; ACCESSORIES can
// have several.

export type TileRow = {
  entries: SliderEntry[]
  // Each entry's type ("JACKETS", "SHORTS"), lined up with entries; "" for
  // the "nothing".
  kinds: string[]
  isPicked: (index: number) => boolean
  // The one to have in view: what's picked, or was tapped last.
  at: number
  onTap: (index: number) => void
  // When the closet has nothing for this row.
  emptyNote?: string
}

const tileBase = "relative flex items-center justify-center overflow-hidden rounded-xl transition-colors duration-150"
const unpicked = "border border-black/10 bg-black/[0.025] dark:border-white/12 dark:bg-white/[0.04]"
const pickedEdge = "border-[1.5px] border-black bg-black/[0.025] dark:border-white dark:bg-white/[0.06]"

// `labelled`: its name along the bottom, inside it, as the folded strip
// has them (the grid has them under each tile instead).
function Tile({
  entry,
  picked,
  onTap,
  className,
  labelled = false,
}: {
  entry: SliderEntry
  picked: boolean
  onTap: () => void
  className: string
  labelled?: boolean
}) {
  if (entry.empty) {
    return (
      <button
        type="button"
        aria-pressed={picked}
        // It says NONE, so its name does too, for anyone choosing it by voice.
        aria-label={`None: ${entry.label}`}
        onClick={onTap}
        className={`${tileBase} ${className} text-[9.5px] tracking-[0.16em] ${
          picked
            ? "border-[1.5px] border-black text-black dark:border-white dark:text-white"
            : "border border-dashed border-black/20 text-black/55 dark:border-white/25 dark:text-white/55"
        }`}
      >
        NONE
      </button>
    )
  }
  return (
    <button
      type="button"
      aria-pressed={picked}
      aria-label={entry.label}
      onClick={onTap}
      data-picked={picked || undefined}
      className={`${tileBase} ${className} ${picked ? pickedEdge : unpicked} ${labelled && entry.img ? "flex-col" : ""}`}
    >
      {entry.img && labelled ? (
        <>
          <span className="flex min-h-0 w-full flex-1 items-center justify-center px-2.5 pt-2.5">
            <img
              src={entry.img}
              alt=""
              draggable={false}
              className="h-full w-full object-contain"
              style={entry.flip ? { transform: "scaleX(-1)" } : undefined}
            />
          </span>
          <span
            className={`line-clamp-2 w-full shrink-0 px-2 pt-1.5 pb-2 text-left text-[9px] leading-[1.35] tracking-[0.14em] break-words uppercase ${
              picked ? "text-black dark:text-white" : "text-black/60 dark:text-white/60"
            }`}
          >
            {entry.label}
          </span>
        </>
      ) : entry.img ? (
        <img
          src={entry.img}
          alt=""
          draggable={false}
          className="h-full w-full object-contain"
          style={entry.flip ? { transform: "scaleX(-1)" } : undefined}
        />
      ) : (
        <span className="text-[9px] tracking-widest text-black/40 dark:text-white/40">{entry.code}</span>
      )}
      {picked && (
        <span
          aria-hidden
          className="absolute right-1.5 top-1.5 flex h-4 w-4 items-center justify-center rounded-full bg-black text-white dark:bg-white dark:text-black"
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" className="h-2.5 w-2.5">
            <path d="M5 12.5l4.5 4.5L19 7.5" />
          </svg>
        </span>
      )}
    </button>
  )
}

/** Folded down: the row's pieces in a strip that scrolls sideways, each with
 *  its name along its bottom, kept with the picked one in view. */
export function PieceStrip({ row, className = "" }: { row: TileRow; className?: string }) {
  const strip = useRef<HTMLDivElement | null>(null)
  // Its edges fade where there's more beyond them (components/EdgeFade.ts).
  const stripRow = useCallback((box: HTMLDivElement | null) => {
    strip.current = box
    return edgeFade(box)
  }, [])
  const { at } = row

  // The picked tile into view, when the row or its pick changes. Only the
  // strip scrolls, never the page; and not back to NONE, when one's taken out.
  useEffect(() => {
    const box = strip.current
    const tile = at > 0 ? box?.children[at] : null
    if (!box || !tile) return
    const outer = box.getBoundingClientRect()
    const inner = tile.getBoundingClientRect()
    const by = inner.left < outer.left ? inner.left - outer.left - 16 : inner.right > outer.right - 40 ? inner.right - outer.right + 56 : 0
    if (by) box.scrollBy({ left: by, behavior: "smooth" })
  }, [at])

  return (
    <div
      ref={stripRow}
      className={`edge-fade no-scrollbar flex touch-pan-x items-center gap-2.5 overflow-x-auto overflow-y-hidden overscroll-x-contain px-4 ${className}`}
    >
      {row.entries.map((entry, index) => (
        <Tile
          key={entry.key}
          entry={entry}
          picked={row.isPicked(index)}
          onTap={() => row.onTap(index)}
          labelled
          className={`h-[124px] w-[104px] shrink-0 ${entry.empty || entry.img ? "" : "p-2.5"}`}
        />
      ))}
      {row.entries.length === 1 && row.emptyNote && (
        <span className="shrink-0 pl-1 text-[10px] tracking-[0.2em] text-black/50 dark:text-white/50">{row.emptyNote}</span>
      )}
    </div>
  )
}

/** Pulled up: every piece of the row, with its name, grouped by type. A type
 *  with one or two pieces takes only as much room as they need, so short
 *  ones sit side by side. */
export function PieceGrid({ row }: { row: TileRow }) {
  // The "nothing" goes first in the first group.
  const groups: { kind: string; indexes: number[] }[] = []
  row.entries.forEach((entry, index) => {
    const kind = index === 0 ? (row.kinds[1] ?? "") : row.kinds[index] || "OTHER"
    const last = groups[groups.length - 1]
    if (last && last.kind === kind) last.indexes.push(index)
    else groups.push({ kind, indexes: [index] })
  })

  return (
    <div className="[container-type:inline-size]">
      <div className="flex flex-wrap gap-x-2.5 gap-y-[18px]" style={{ "--tile": "calc((100cqw - 20px) / 3)" } as CSSProperties}>
        {groups.map((group) => {
          const across = Math.min(group.indexes.length, 3)
          return (
            <div
              key={`${group.kind}-${group.indexes[0]}`}
              role="group"
              aria-label={group.kind || undefined}
              className="flex flex-col gap-2"
              style={{ width: `calc(var(--tile) * ${across} + ${(across - 1) * 10}px)` }}
            >
              <span className="h-3 text-[10px] tracking-[0.22em] text-black/50 dark:text-white/50">{group.kind}</span>
              <div className="grid gap-x-2.5 gap-y-3" style={{ gridTemplateColumns: `repeat(${across}, var(--tile))` }}>
                {group.indexes.map((index) => {
                  const entry = row.entries[index]
                  const picked = row.isPicked(index)
                  return (
                    <div key={entry.key} className="flex min-w-0 flex-col gap-1.5">
                      <Tile entry={entry} picked={picked} onTap={() => row.onTap(index)} className={`aspect-square w-full ${entry.empty ? "" : "p-3.5"}`} />
                      <span
                        className={`truncate text-[11px] ${
                          picked ? "font-medium text-black dark:text-white" : "text-black/70 dark:text-white/70"
                        }`}
                      >
                        {entry.label}
                      </span>
                    </div>
                  )
                })}
              </div>
            </div>
          )
        })}
        {row.entries.length === 1 && row.emptyNote && (
          <p className="w-full text-[10px] tracking-[0.2em] text-black/50 dark:text-white/50">{row.emptyNote}</p>
        )}
      </div>
    </div>
  )
}
