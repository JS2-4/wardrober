"use client"

import { useEffect, useRef, useState } from "react"
import { OUTFIT_TAGS, LONGEST_TAG } from "@/convex/outfitTags"
import { ChevronLeftIcon, SearchIcon } from "@/components/icons"

// What the + beside an outfit's tags opens: a search box over the list of
// tags (convex/outfitTags.ts), narrowed as you type, with OTHER at the
// bottom for a tag of your own. Picking one adds it and closes. It opens
// under the tags; a press outside it, or ESC, closes it. (A listener, not a
// full-screen catcher: what it opens in keeps the transform of its entrance,
// which a fixed catcher would be stuck inside.)
export function TagPicker({
  tags,
  onAdd,
  onClose,
}: {
  // The outfit's tags, which the list leaves out.
  tags: string[]
  onAdd: (tag: string) => void
  onClose: () => void
}) {
  const [query, setQuery] = useState("")
  // OTHER: naming a tag of your own, started from what was searched.
  const [own, setOwn] = useState<string | null>(null)
  const panel = useRef<HTMLDivElement>(null)

  useEffect(() => {
    function outside(e: PointerEvent) {
      const target = e.target as Element | null
      // The + that opened it toggles it by itself.
      if (panel.current?.contains(target) || target?.closest("[data-tag-picker-toggle]")) return
      onClose()
    }
    document.addEventListener("pointerdown", outside)
    return () => document.removeEventListener("pointerdown", outside)
  }, [onClose])

  // Opened near the foot of the screen, the page scrolls until it all shows,
  // clear of the bar along the bottom of an iPhone (scroll-mb below).
  useEffect(() => {
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches
    panel.current?.scrollIntoView({ block: "nearest", behavior: still ? "auto" : "smooth" })
  }, [])

  const sought = query.trim().toLowerCase()
  const matches = OUTFIT_TAGS.filter(
    (tag) => !tags.includes(tag.toLowerCase()) && tag.toLowerCase().includes(sought)
  )

  function addOwn() {
    const tag = (own ?? "").replace(/\s+/g, " ").trim()
    if (tag) onAdd(tag)
    else onClose()
  }

  // ESC closes this, and only this: not the outfit's page behind it.
  function escape(e: React.KeyboardEvent) {
    if (e.key !== "Escape") return
    e.preventDefault()
    e.stopPropagation()
    if (own !== null) setOwn(null)
    else onClose()
  }

  const row =
    "flex w-full items-center px-4 py-2.5 text-left text-[11px] uppercase tracking-[0.15em] text-black/75 transition-colors hover:bg-black/5 hover:text-black dark:text-white/75 dark:hover:bg-white/10 dark:hover:text-white"

  return (
    <div
      ref={panel}
      role="dialog"
      aria-label="Add a tag"
      data-tag-picker
      onKeyDown={escape}
      className="animate-fade-in absolute left-0 top-full z-40 mt-2 w-[300px] scroll-mb-11 max-w-full overflow-hidden rounded-xl border border-black/10 bg-white shadow-lg dark:border-white/10 dark:bg-neutral-900"
    >
      {own === null ? (
        <>
          <label className="flex items-center gap-2.5 border-b border-black/10 px-4 dark:border-white/10">
            <SearchIcon className="h-4 w-4 shrink-0 text-black/40 dark:text-white/40" />
            <input
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                // Enter takes the first match, or names a tag of your own.
                if (e.key !== "Enter") return
                e.preventDefault()
                if (matches.length > 0) onAdd(matches[0])
                else setOwn(query.trim())
              }}
              aria-label="Search tags"
              placeholder="SEARCH TAGS"
              className="h-12 min-w-0 flex-1 bg-transparent text-[12px] uppercase tracking-[0.15em] outline-none placeholder:text-black/35 dark:placeholder:text-white/35"
            />
          </label>
          <ul aria-label="Tags" className="no-scrollbar max-h-64 overflow-y-auto py-1">
            {matches.map((tag) => (
              <li key={tag}>
                <button type="button" onClick={() => onAdd(tag)} className={row}>
                  {tag}
                </button>
              </li>
            ))}
            {matches.length === 0 && (
              <li className="sentence px-4 py-2.5 text-black/55 dark:text-white/55">
                {sought ? "No tag by that name." : "It has them all already."}
              </li>
            )}
          </ul>
          <button
            type="button"
            onClick={() => setOwn(query.trim().slice(0, LONGEST_TAG))}
            className={`${row} justify-between border-t border-black/10 dark:border-white/10`}
          >
            OTHER
            <span className="text-[10px] tracking-[0.15em] text-black/40 dark:text-white/40">MAKE YOUR OWN</span>
          </button>
        </>
      ) : (
        <div className="flex flex-col gap-3 p-4">
          <button
            type="button"
            onClick={() => setOwn(null)}
            className="flex items-center gap-1 self-start text-[10px] tracking-[0.2em] text-black/50 transition-colors hover:text-black dark:text-white/50 dark:hover:text-white"
          >
            <ChevronLeftIcon className="h-3.5 w-3.5" />
            TAGS
          </button>
          <input
            autoFocus
            value={own}
            maxLength={LONGEST_TAG}
            onChange={(e) => setOwn(e.target.value)}
            onKeyDown={(e) => {
              if (e.key !== "Enter") return
              e.preventDefault()
              addOwn()
            }}
            aria-label="Your own tag"
            placeholder="NAME YOUR TAG"
            className="h-11 rounded-lg border border-black/15 bg-transparent px-3 text-[12px] uppercase tracking-[0.15em] outline-none placeholder:text-black/35 focus:border-black/40 dark:border-white/15 dark:placeholder:text-white/35 dark:focus:border-white/40"
          />
          <button
            type="button"
            onClick={addOwn}
            disabled={!own.trim()}
            className="h-10 rounded-lg bg-black text-[11px] tracking-[0.2em] text-white transition-opacity hover:opacity-85 disabled:opacity-30 dark:bg-white dark:text-black"
          >
            ADD TAG
          </button>
        </div>
      )}
    </div>
  )
}
