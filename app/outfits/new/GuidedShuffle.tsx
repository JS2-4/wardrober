"use client"

import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from "react"
import { ChevronDownIcon, CloseIcon, SearchIcon, ShuffleIcon, SlidersIcon, TagIcon } from "@/components/icons"
import { fadeWhenMoreBelow } from "@/components/EdgeFade"
import { HelpNote } from "@/components/HelpNote"
import { LONGEST_OCCASION, MOST_PICK_TAGS, tagsFrom } from "@/convex/stylist"
import { Problem } from "../../profile/parts"

// GUIDED SHUFFLE's menu: where the outfit's being worn, in your own words,
// and under it TAGS, folded away until it's wanted, for how it should look:
// typed with commas between them, or tapped from a few the closet suggests.
// GENERATE OUTFIT has AI pick one from the closet (convex/pickOutfit.ts); the
// menu stays while it does, and closes on the outfit (./page.tsx). Closed
// before then, what comes back is let go.
//
// On a wide screen it opens just above the GUIDED SHUFFLE button, over the
// model; on a phone it's a sheet from the bottom, like the rows' sheet.
// Like the app's other dialogs, ESC or a click outside closes it.

const heading = "text-[10px] tracking-[0.2em] text-black/55 dark:text-white/55"
const aside = "text-black/40 dark:text-white/40"

// A search bar: its icon, what's typed, and a × once something is.
function Bar({
  id,
  icon,
  value,
  onChange,
  placeholder,
  longest,
  clearLabel,
  inputRef,
}: {
  id: string
  icon: ReactNode
  value: string
  onChange: (value: string) => void
  placeholder: string
  longest: number
  clearLabel: string
  inputRef?: RefObject<HTMLInputElement | null>
}) {
  return (
    <div className="flex h-12 items-center gap-2.5 rounded-xl border border-black/15 pl-3.5 transition-colors focus-within:border-black/45 dark:border-white/20 dark:focus-within:border-white/50">
      <span className="shrink-0 text-black/50 dark:text-white/50">{icon}</span>
      <input
        ref={inputRef}
        id={id}
        value={value}
        maxLength={longest}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        enterKeyHint="go"
        autoComplete="off"
        className="h-full min-w-0 flex-1 bg-transparent pr-3 text-base text-ellipsis outline-none placeholder:text-[14px] placeholder:text-black/40 lg:text-sm dark:placeholder:text-white/40"
      />
      {value && (
        <button
          type="button"
          onClick={() => onChange("")}
          aria-label={clearLabel}
          className="flex h-11 w-11 shrink-0 items-center justify-center text-black/55 dark:text-white/60"
        >
          <CloseIcon className="h-4 w-4" />
        </button>
      )}
    </div>
  )
}

export function GuidedShufflePanel({
  occasion,
  tags,
  suggestions,
  picking,
  problem,
  onOccasion,
  onTags,
  onPick,
  onClose,
  anchor,
}: {
  occasion: string
  // As typed, with commas between them.
  tags: string
  // Tags to tap instead of typing.
  suggestions: string[]
  // While AI's choosing.
  picking: boolean
  problem: string | null
  onOccasion: (occasion: string) => void
  onTags: (tags: string) => void
  onPick: () => void
  onClose: () => void
  // The GUIDED SHUFFLE button on a wide screen, which it opens above.
  anchor: RefObject<HTMLElement | null>
}) {
  const panelRef = useRef<HTMLDivElement | null>(null)
  const occasionRef = useRef<HTMLInputElement | null>(null)
  const [tagsOpen, setTagsOpen] = useState(false)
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

  // Focus comes into the menu, and goes back to the button after: ready to
  // type on a wide screen, but not on a phone, where the keyboard would
  // cover the rest of it before it's been read.
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null
    const wide = window.matchMedia("(min-width: 1024px)").matches
    ;(wide ? occasionRef.current : panelRef.current)?.focus()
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

  const chosen = tagsFrom(tags)
  const full = chosen.length >= MOST_PICK_TAGS
  const ready = occasion.trim() !== "" || chosen.length > 0
  const sides = place ? "px-6" : "px-5"

  return (
    <div className="animate-fade-in fixed inset-0 z-50 bg-black/30 lg:bg-black/20" onClick={onClose}>
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="guided-shuffle-title"
        aria-busy={picking}
        tabIndex={-1}
        onClick={(event) => event.stopPropagation()}
        style={place ?? undefined}
        className={`absolute flex flex-col overflow-hidden border-black/10 bg-white text-black shadow-lg outline-none dark:border-white/10 dark:bg-neutral-900 dark:text-white ${
          place
            ? "animate-pop-in rounded-2xl border pt-6"
            : "sheet-up inset-x-0 bottom-0 max-h-[88dvh] rounded-t-[20px] border-t pt-2.5"
        }`}
      >
        {!place && <span aria-hidden className="mx-auto mb-3 block h-1 w-10 shrink-0 rounded-full bg-black/15 dark:bg-white/20" />}

        <div className={`flex shrink-0 items-center justify-between gap-3 ${sides}`}>
          <h2 id="guided-shuffle-title" className="flex items-center gap-2.5 text-xs tracking-widest">
            <SlidersIcon className="h-[18px] w-[18px]" />
            GUIDED SHUFFLE
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="-my-1.5 -mr-3 flex h-11 w-11 items-center justify-center text-black/50 transition-colors hover:text-black dark:text-white/50 dark:hover:text-white"
          >
            <CloseIcon className="h-4 w-4" />
          </button>
        </div>

        <form
          onSubmit={(event) => {
            event.preventDefault()
            if (ready && !picking) onPick()
          }}
          className="flex min-h-0 flex-col"
        >
          <div ref={fadeWhenMoreBelow} className={`fade-more no-scrollbar min-h-0 overflow-y-auto overscroll-contain pb-1 ${sides}`}>
          <div>
          <HelpNote id="guidedShuffle" className="pt-1">AI picks an outfit from your closet. Pieces you picked yourself stay.</HelpNote>
          <fieldset disabled={picking} className={`flex min-w-0 flex-col pt-5 transition-opacity duration-200 ${picking ? "opacity-50" : ""}`}>
            <label htmlFor="guided-occasion" className={`${heading} pb-2.5`}>
              OCCASION <span className={`ml-1 ${aside}`}>· TIME, PLACE, SEASON</span>
            </label>
            <Bar
              id="guided-occasion"
              inputRef={occasionRef}
              icon={<SearchIcon className="h-[18px] w-[18px]" />}
              value={occasion}
              onChange={onOccasion}
              placeholder="Rooftop dinner, summer night"
              longest={LONGEST_OCCASION}
              clearLabel="Clear the occasion"
            />

            {/* TAGS, folded: what's in it is said beside its name. */}
            <button
              type="button"
              onClick={() => setTagsOpen(!tagsOpen)}
              aria-expanded={tagsOpen}
              aria-controls="guided-tags-fold"
              className={`mt-2 flex h-12 items-center gap-2 text-left ${heading}`}
            >
              TAGS
              <span className={`min-w-0 flex-1 truncate ${!tagsOpen && chosen.length > 0 ? "text-black dark:text-white" : aside}`}>
                · {tagsOpen ? "SEPARATED BY COMMAS" : chosen.length > 0 ? chosen.join(", ") : "OPTIONAL"}
              </span>
              <ChevronDownIcon className={`h-4 w-4 shrink-0 transition-transform duration-300 ${tagsOpen ? "rotate-180" : ""}`} />
            </button>
            <div
              id="guided-tags-fold"
              inert={!tagsOpen}
              className={`grid transition-[grid-template-rows,opacity] duration-300 ease-out motion-reduce:transition-none ${
                tagsOpen ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0"
              }`}
            >
              <div className="min-h-0 overflow-hidden">
                <Bar
                  id="guided-tags"
                  icon={<TagIcon className="h-[18px] w-[18px]" />}
                  value={tags}
                  onChange={onTags}
                  placeholder="Techwear, all black, layered"
                  longest={260}
                  clearLabel="Clear the tags"
                />
                <div role="group" aria-label="Suggested tags" className="flex flex-wrap gap-2 pt-3">
                  {suggestions.map((tag) => {
                    const on = chosen.includes(tag)
                    return (
                      <button
                        key={tag}
                        type="button"
                        aria-pressed={on}
                        disabled={full && !on}
                        onClick={() => onTags((on ? chosen.filter((other) => other !== tag) : [...chosen, tag]).join(", "))}
                        className={`h-9 rounded-full border px-3.5 text-[10px] tracking-[0.12em] transition-colors duration-150 disabled:opacity-40 ${
                          on
                            ? "border-black bg-black text-white dark:border-white/80 dark:bg-white/90 dark:text-black"
                            : "border-black/15 text-black/70 hover:border-black/35 hover:text-black dark:border-white/15 dark:text-white/70 dark:hover:border-white/35 dark:hover:text-white"
                        }`}
                      >
                        {tag}
                      </button>
                    )
                  })}
                </div>
                {full && <p className={`pt-2.5 text-[10px] tracking-[0.12em] ${aside}`}>{MOST_PICK_TAGS} TAGS AT MOST</p>}
              </div>
            </div>
          </fieldset>

          </div>
          </div>

          {/* It stays at the foot of it as the rest scrolls, its two buttons
              sharing the width. */}
          <div className={`flex shrink-0 flex-col gap-3 pt-3 ${sides} ${place ? "pb-6" : "pb-[max(1.25rem,env(safe-area-inset-bottom))]"}`}>
            <Problem>{problem}</Problem>
            <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,2fr)] gap-2.5">
              <button
                type="button"
                disabled={picking || (!occasion && !tags)}
                onClick={() => {
                  onOccasion("")
                  onTags("")
                }}
                className="h-[46px] rounded-xl border border-black/15 text-[10px] tracking-[0.2em] transition-opacity disabled:opacity-40 dark:border-white/20"
              >
                RESET
              </button>
              {picking ? (
                <p
                  role="status"
                  className="animate-shimmer flex h-[46px] items-center justify-center rounded-xl bg-neutral-200 text-[10px] tracking-[0.2em] text-black/70 dark:bg-neutral-800 dark:text-white/75"
                >
                  PICKING YOUR OUTFIT
                </p>
              ) : (
                <button
                  type="submit"
                  disabled={!ready}
                  className="flex h-[46px] items-center justify-center gap-2.5 rounded-xl bg-black text-[10px] tracking-[0.2em] text-white transition-opacity hover:opacity-85 disabled:opacity-35 dark:bg-neutral-200 dark:text-black"
                >
                  <ShuffleIcon className="h-4 w-4" />
                  GENERATE OUTFIT
                </button>
              )}
            </div>
          </div>
        </form>
      </div>
    </div>
  )
}
