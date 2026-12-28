"use client"

import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type RefObject } from "react"
import { CloseIcon, ShuffleIcon, SlidersIcon } from "@/components/icons"
import {
  MOST_TAGS,
  LONGEST_TAG,
  NO_PREFERENCES,
  PALETTES,
  SILHOUETTES,
  cleanTag,
  type ShufflePreferences,
} from "./shuffle"

// GUIDED SHUFFLE's panel (the choosing is in ./shuffle.ts): a style tag, a
// silhouette and a colour palette, one of each or none, and tags of your own.
// The style tags are the ones the closet's pieces are tagged with; the
// silhouette and palette choose the shirt, and the rest is picked to go with
// it. GENERATE OUTFIT shuffles to them; RESET clears them. What's chosen is
// kept in this browser for next time (./page.tsx).
//
// On a wide screen it opens just above the GUIDED SHUFFLE button, over the
// model; on a phone it's a sheet from the bottom, like the rows' sheet.
// Like the app's other dialogs, ESC or a click outside closes it.

const sectionHeading = "text-[10px] tracking-[0.2em] text-black/40 dark:text-white/40"

function Chip({ label, on, onClick }: { label: string; on: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={`h-8 rounded-full border px-3.5 text-[11px] tracking-[0.12em] transition-colors duration-150 ${
        on
          ? "border-black bg-black text-white dark:border-white/80 dark:bg-white/90 dark:text-black"
          : "border-black/15 text-black/70 hover:border-black/35 hover:text-black dark:border-white/15 dark:text-white/70 dark:hover:border-white/35 dark:hover:text-white"
      }`}
    >
      {label}
    </button>
  )
}

function Section<T extends string>({
  heading,
  options,
  value,
  onChange,
  note,
  limit,
}: {
  heading: string
  options: { key: T; label: string }[]
  value: T | null
  onChange: (value: T | null) => void
  // Beside the heading, smaller still.
  note?: string
  // Shows this many (and the one chosen) until ALL is pressed: the phone's
  // sheet, kept short.
  limit?: number
}) {
  const [all, setAll] = useState(false)
  const folded = limit !== undefined && !all && options.length > limit + 1
  const shown = folded
    ? options.filter((option, index) => index < limit || option.key === value)
    : options
  return (
    <div role="group" aria-label={heading} className="flex flex-col gap-2.5">
      <span className={sectionHeading}>
        {heading}
        {note && <span className="ml-2 text-black/30 dark:text-white/30">· {note}</span>}
      </span>
      <div className="flex flex-wrap gap-2">
        {/* One at a time; pressed again, it's off. */}
        {shown.map((option) => (
          <Chip
            key={option.key}
            label={option.label}
            on={value === option.key}
            onClick={() => onChange(value === option.key ? null : option.key)}
          />
        ))}
        {folded && (
          <button
            type="button"
            onClick={() => setAll(true)}
            className="h-8 rounded-full border border-dashed border-black/20 px-3 text-[11px] tracking-[0.12em] text-black/55 transition-colors hover:text-black dark:border-white/25 dark:text-white/55 dark:hover:text-white"
          >
            ALL {options.length}
          </button>
        )}
      </div>
    </div>
  )
}

export function GuidedShufflePanel({
  preferences,
  styles,
  tagging,
  onChange,
  onGenerate,
  onClose,
  anchor,
}: {
  preferences: ShufflePreferences
  // The style tags to offer: the ones the closet's pieces have.
  styles: { key: string; label: string }[]
  // While the closet's untagged pieces are being tagged.
  tagging: boolean
  onChange: (preferences: ShufflePreferences) => void
  onGenerate: () => void
  onClose: () => void
  // The GUIDED SHUFFLE button on a wide screen, which it opens above.
  anchor: RefObject<HTMLElement | null>
}) {
  const panelRef = useRef<HTMLDivElement | null>(null)
  const [tag, setTag] = useState("")
  // Where it sits on a wide screen: over the button. null on a phone, where
  // it's the bottom sheet the classes alone make it.
  const [place, setPlace] = useState<CSSProperties | null>(null)

  useLayoutEffect(() => {
    function measure() {
      const button = anchor.current
      const wide = window.matchMedia("(min-width: 1024px)").matches
      if (!wide || !button || button.offsetParent === null) return setPlace(null)
      const box = button.parentElement?.getBoundingClientRect() ?? button.getBoundingClientRect()
      const width = Math.min(440, window.innerWidth - 32)
      const centre = box.left + box.width / 2
      setPlace({
        width,
        left: Math.max(16, Math.min(window.innerWidth - width - 16, centre - width / 2)),
        bottom: window.innerHeight - box.top + 12,
        maxHeight: box.top - 28,
      })
    }
    measure()
    window.addEventListener("resize", measure)
    return () => window.removeEventListener("resize", measure)
  }, [anchor])

  // Focus comes into the panel, and goes back to the button after.
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null
    panelRef.current?.focus()
    return () => opener?.focus?.()
  }, [])

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape" && !event.defaultPrevented) {
        event.preventDefault()
        onClose()
      }
    }
    document.addEventListener("keydown", onKey)
    return () => document.removeEventListener("keydown", onKey)
  }, [onClose])

  const full = preferences.tags.length >= MOST_TAGS
  function addTag() {
    const clean = cleanTag(tag)
    if (!clean || full) return
    if (!preferences.tags.includes(clean)) onChange({ ...preferences, tags: [...preferences.tags, clean] })
    setTag("")
  }

  return (
    <div className="animate-fade-in fixed inset-0 z-50 bg-black/30 lg:bg-black/20" onClick={onClose}>
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="guided-shuffle-title"
        tabIndex={-1}
        onClick={(event) => event.stopPropagation()}
        style={place ?? undefined}
        className={`no-scrollbar absolute flex flex-col gap-5 overflow-y-auto border-black/10 bg-white text-black shadow-lg outline-none dark:border-white/10 dark:bg-neutral-900 dark:text-white ${
          place
            ? "animate-pop-in rounded-2xl border p-6"
            : "sheet-up inset-x-0 bottom-0 max-h-[88dvh] rounded-t-[20px] border-t px-5 pt-2.5"
        }`}
      >
        {!place && <span aria-hidden className="mx-auto -mb-2 block h-1 w-10 shrink-0 rounded-full bg-black/15 dark:bg-white/20" />}

        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between gap-3">
            <h2 id="guided-shuffle-title" className="flex items-center gap-2.5 text-xs tracking-widest">
              <SlidersIcon className="h-[18px] w-[18px]" />
              GUIDED SHUFFLE
            </h2>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="-mr-1 flex h-8 w-8 items-center justify-center text-black/50 transition-colors hover:text-black dark:text-white/50 dark:hover:text-white"
            >
              <CloseIcon className="h-4 w-4" />
            </button>
          </div>
          <p className="text-[11px] leading-relaxed tracking-[0.08em] text-black/55 dark:text-white/55">
            An outfit from your closet that goes together, to your liking. Pieces you picked yourself stay.
          </p>
        </div>

        <Section
          heading="AESTHETIC"
          note={tagging ? "TAGGING YOUR PIECES…" : undefined}
          options={styles}
          value={preferences.style}
          onChange={(style) => onChange({ ...preferences, style })}
          limit={place ? undefined : 8}
        />
        <Section
          heading="SILHOUETTE"
          note="OF THE SHIRT"
          options={SILHOUETTES}
          value={preferences.silhouette}
          onChange={(silhouette) => onChange({ ...preferences, silhouette })}
        />
        <Section
          heading="COLOR PALETTE"
          note="OF THE SHIRT"
          options={PALETTES}
          value={preferences.palette}
          onChange={(palette) => onChange({ ...preferences, palette })}
        />

        <div className="flex flex-col gap-2.5">
          <label htmlFor="guided-shuffle-tag" className={sectionHeading}>
            CUSTOM TAG (OPTIONAL)
          </label>
          <form
            className="flex gap-2"
            onSubmit={(event) => {
              event.preventDefault()
              addTag()
            }}
          >
            <input
              id="guided-shuffle-tag"
              value={tag}
              maxLength={LONGEST_TAG}
              disabled={full}
              onChange={(event) => setTag(event.target.value)}
              placeholder={full ? `Up to ${MOST_TAGS} tags` : "Add a tag (e.g. technical, layered)…"}
              autoComplete="off"
              className="h-10 min-w-0 flex-1 rounded-lg border border-black/15 bg-transparent px-3 text-[12px] tracking-[0.08em] uppercase outline-none placeholder:text-black/35 focus:border-black/40 disabled:opacity-50 dark:border-white/15 dark:placeholder:text-white/35 dark:focus:border-white/40"
            />
            <button
              type="submit"
              aria-label="Add tag"
              disabled={!cleanTag(tag) || full}
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-black/15 text-black/80 transition-colors hover:border-black/40 disabled:opacity-40 dark:border-white/15 dark:text-white/80 dark:hover:border-white/40"
            >
              <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" className="h-4 w-4" aria-hidden>
                <path strokeLinecap="round" d="M12 5v14M5 12h14" />
              </svg>
            </button>
          </form>
          {preferences.tags.length > 0 && (
            <ul aria-label="Your tags" className="flex flex-wrap gap-2">
              {preferences.tags.map((own) => (
                <li key={own}>
                  <button
                    type="button"
                    onClick={() => onChange({ ...preferences, tags: preferences.tags.filter((other) => other !== own) })}
                    aria-label={`Remove ${own}`}
                    className="flex h-8 items-center gap-1.5 rounded-full border border-black bg-black pr-2.5 pl-3.5 text-[11px] tracking-[0.12em] text-white dark:border-white/80 dark:bg-white/90 dark:text-black"
                  >
                    {own.toUpperCase()}
                    <CloseIcon className="h-3 w-3 opacity-70" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* On a phone it stays at the foot of the sheet as the choices
            scroll under it, its two buttons sharing the width. */}
        <div
          className={`border-t border-black/10 pt-5 dark:border-white/10 ${
            place
              ? "flex items-center justify-between gap-4"
              : "sticky bottom-0 -mx-5 grid grid-cols-[minmax(0,1fr)_minmax(0,2fr)] gap-2.5 bg-white px-5 pt-3.5 pb-[max(1.25rem,env(safe-area-inset-bottom))] dark:bg-neutral-900"
          }`}
        >
          <button
            type="button"
            onClick={() => {
              onChange(NO_PREFERENCES)
              setTag("")
            }}
            className={
              place
                ? "text-[11px] tracking-[0.2em] text-black/55 underline underline-offset-4 transition-colors hover:text-black dark:text-white/55 dark:hover:text-white"
                : "h-[46px] rounded-xl border border-black/15 text-[10px] tracking-[0.2em] dark:border-white/20"
            }
          >
            RESET
          </button>
          <button
            type="button"
            onClick={onGenerate}
            className={`flex items-center gap-2.5 bg-black text-white transition-opacity hover:opacity-85 dark:bg-neutral-200 dark:text-black ${
              place ? "h-11 rounded-lg px-5 text-[11px] tracking-[0.2em]" : "h-[46px] justify-center rounded-xl text-[10px] tracking-[0.2em]"
            }`}
          >
            <ShuffleIcon className="h-4 w-4" />
            GENERATE OUTFIT
          </button>
        </div>
      </div>
    </div>
  )
}
