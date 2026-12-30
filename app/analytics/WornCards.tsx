import Link from "next/link"
import { useCallback, useState, type ReactNode } from "react"
import { Check } from "@/components/Check"
import { edgeFade } from "@/components/EdgeFade"
import { ChevronDownIcon, ChevronLeftIcon, ChevronRightIcon } from "@/components/icons"
import { Skeleton } from "@/components/Skeleton"
import { storedSetting } from "@/contexts/storedSetting"
import { categories, categoryDisplayName } from "../closetCatalog"
import type { ClosetItem } from "../closetTiles"
import { pieceHref } from "../pieceHref"
import { Card, muted, PiecePhoto } from "./parts"
import { mostWorn, underutilized, type Use, type Worn } from "./utilization"

// MOST WORN and UNDERUTILIZED on the analytics page: the pieces at either end
// of what's worn, by category, three to a card and the rest swiped to.

export const TABS = ["ALL", ...categories] as const
export type WornTab = (typeof TABS)[number]

// Underlined like the outfit page's tabs; a phone scrolls them.
function CategoryTabs({ tabs, at, onPick }: { tabs: readonly WornTab[]; at: WornTab; onPick: (tab: WornTab) => void }) {
  return (
    <div ref={edgeFade} role="tablist" className="edge-fade no-scrollbar -mx-1 flex gap-5 overflow-x-auto px-1 lg:gap-6">
      {tabs.map((key) => (
        <button
          key={key}
          type="button"
          role="tab"
          aria-selected={at === key}
          onClick={() => onPick(key)}
          className={`relative shrink-0 pb-2.5 text-[10px] tracking-[0.15em] whitespace-nowrap transition-colors duration-200 lg:text-[11px] ${
            at === key ? "text-black dark:text-white" : "text-black/45 hover:text-black/70 dark:text-white/50 dark:hover:text-white/75"
          }`}
        >
          {key === "ALL" ? "ALL" : categoryDisplayName(key)}
          <span
            aria-hidden
            className={`absolute inset-x-0 bottom-0 h-[2px] origin-center bg-black transition-transform duration-300 dark:bg-white ${at === key ? "scale-x-100" : "scale-x-0"}`}
          />
        </button>
      ))}
    </div>
  )
}

// How far along each strip was when a piece on it was opened, to be back there
// with it.
const left = new Map<string, number>()

/**
 * Pieces in a row, three at a time and the start of a fourth, swiped along to
 * the rest. A mouse has arrows for it, over the ends.
 */
function Strip({ name, children }: { name: string; children: ReactNode }) {
  const [ends, setEnds] = useState({ before: false, after: false })
  const [row, setRow] = useState<HTMLDivElement | null>(null)
  const attach = useCallback(
    (element: HTMLDivElement | null) => {
      setRow(element)
      if (!element) return
      element.scrollLeft = left.get(name) ?? 0
      left.delete(name)
      const look = () => {
        const before = element.scrollLeft > 2
        const after = element.scrollLeft < element.scrollWidth - element.clientWidth - 2
        setEnds((was) => (was.before === before && was.after === after ? was : { before, after }))
      }
      const resized = new ResizeObserver(look)
      resized.observe(element)
      element.addEventListener("scroll", look, { passive: true })
      look()
      return () => {
        resized.disconnect()
        element.removeEventListener("scroll", look)
      }
    },
    [name]
  )
  const go = (by: 1 | -1) =>
    row?.scrollBy({ left: by * row.clientWidth * 0.92, behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" })
  const arrow =
    "absolute top-[32%] hidden h-8 w-8 items-center justify-center rounded-full border border-black/10 bg-white text-black/70 opacity-0 transition-opacity duration-150 group-hover/strip:opacity-100 focus-visible:opacity-100 [@media(hover:hover)]:sm:flex dark:border-white/15 dark:bg-neutral-900 dark:text-white/80"
  return (
    <div className="group/strip relative -mx-4 lg:-mx-6">
      <div
        ref={attach}
        onClick={() => row && left.set(name, row.scrollLeft)}
        className="no-scrollbar flex snap-x snap-proximity scroll-px-4 gap-3 overflow-x-auto overscroll-x-contain px-4 lg:scroll-px-6 lg:gap-4 lg:px-6"
      >
        {children}
      </div>
      {ends.before && (
        <button type="button" onClick={() => go(-1)} aria-label="The ones before" className={`left-2 ${arrow}`}>
          <ChevronLeftIcon className="h-4 w-4" />
        </button>
      )}
      {ends.after && (
        <button type="button" onClick={() => go(1)} aria-label="The next ones" className={`right-2 ${arrow}`}>
          <ChevronRightIcon className="h-4 w-4" />
        </button>
      )}
    </div>
  )
}

// A piece on one: its photo, and under it its name and wears.
function WornTile({ piece, says, href, label }: { piece: ClosetItem; says: string; href: string; label?: string }) {
  return (
    <Link href={href} aria-label={label} draggable={false} className="group flex w-[calc((100%-1.5rem)/3.06)] shrink-0 snap-start flex-col gap-2.5 text-center lg:w-[calc((100%-2rem)/3.06)]">
      <PiecePhoto piece={piece} className="aspect-square w-full p-[10%] transition-transform duration-150 group-hover:scale-[1.02]" />
      <span className="flex min-w-0 flex-col gap-1">
        {/* Room for two lines on each, so that the wears are level. */}
        <span className="line-clamp-2 min-h-[2lh] text-[10px] leading-[1.45] tracking-[0.12em] uppercase lg:text-[11px]">{piece.name ?? piece.code}</span>
        <span className="text-[9px] tracking-[0.07em] whitespace-nowrap text-black/55 sm:text-[10px] sm:tracking-[0.13em] dark:text-white/55">{says}</span>
      </span>
    </Link>
  )
}

// Nothing for it, in as much room as there'd be tiles.
function Nothing({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="flex min-h-[172px] flex-col items-center justify-center gap-2 text-center">
      <p className="text-[11px] tracking-[0.15em]">{title}</p>
      {children && <p className={`${muted} max-w-[280px]`}>{children}</p>}
    </div>
  )
}

const waiting = <Skeleton fade className="h-[172px] w-full rounded-lg" />
const wearsText = (wears: number) => `${wears} WEAR${wears === 1 ? "" : "S"}`

// The categories unticked in SORT BY, kept in this browser, comma-separated.
const useWithout = storedSetting<string>("mostWornWithout", "", (stored) => stored ?? "")

const PERIODS = [
  { ever: false, label: "LAST 60 DAYS" },
  { ever: true, label: "ALL TIME" },
]

export function MostWornCard({
  pieces,
  use,
  tab,
  onTab,
  ever,
  onEver,
  enter,
}: {
  pieces: ClosetItem[]
  use: Use<ClosetItem> | null
  tab: WornTab
  onTab: (tab: WornTab) => void
  /** ALL TIME, rather than the period UTILIZATION goes by. */
  ever: boolean
  onEver: (ever: boolean) => void
  enter: number
}) {
  const [sorting, setSorting] = useState(false)
  const [without, setWithout] = useWithout()
  const included = categories.filter((category) => !without.split(",").includes(category))
  const tabs = TABS.filter((key) => key === "ALL" || included.includes(key))
  const at = tabs.includes(tab) ? tab : "ALL"
  // Back to this, from the piece it opens.
  const asked = new URLSearchParams({ ...(at !== "ALL" && { tab: at }), ...(ever && { worn: "all" }) }).toString()
  const from = `/analytics${asked ? `?${asked}` : ""}#most-worn`

  function include(category: string, on: boolean) {
    const next = categories.filter((one) => (one === category ? on : included.includes(one)))
    if (next.length > 0) setWithout(categories.filter((one) => !next.includes(one)).join(","))
  }

  const worn = use ? mostWorn(pieces, use, { category: at, ever, included, most: Infinity }) : []
  return (
    <Card
      title="MOST WORN"
      id="most-worn"
      enter={enter}
      aside={
        <button
          type="button"
          aria-expanded={sorting}
          aria-controls="most-worn-categories"
          onClick={() => setSorting(!sorting)}
          className={`relative inline-flex items-center gap-1.5 text-[10px] tracking-[0.15em] whitespace-nowrap transition-colors duration-200 after:absolute after:-inset-x-3 after:-inset-y-3.5 lg:text-[11px] ${
            sorting ? "text-black dark:text-white" : "text-black/60 hover:text-black dark:text-white/60 dark:hover:text-white"
          }`}
        >
          SORT BY{included.length < categories.length && ` (${included.length})`}
          <ChevronDownIcon className={`h-3 w-3 transition-transform duration-300 ${sorting ? "rotate-180" : ""}`} />
        </button>
      }
    >
      <div className="flex flex-col">
        <div id="most-worn-categories" className={`grid transition-[grid-template-rows] duration-300 ease-out motion-reduce:transition-none ${sorting ? "grid-rows-[1fr]" : "grid-rows-[0fr]"}`}>
          <div inert={!sorting} className="overflow-hidden">
            <div role="group" aria-label="Categories in Most Worn" className="grid grid-cols-2 gap-x-4 border-b border-black/10 pb-3 text-[10px] tracking-[0.15em] sm:grid-cols-3 lg:text-[11px] dark:border-white/10">
              {categories.map((category) => {
                const on = included.includes(category)
                return <Check key={category} label={categoryDisplayName(category)} checked={on} disabled={on && included.length === 1} onChange={(next) => include(category, next)} />
              })}
            </div>
            <div className="h-4" />
          </div>
        </div>
        <div role="group" aria-label="The time it covers" className="flex gap-4">
          {PERIODS.map((period) => (
            <button
              key={period.label}
              type="button"
              aria-pressed={ever === period.ever}
              onClick={() => onEver(period.ever)}
              className={`relative text-[10px] tracking-[0.15em] transition-colors duration-200 after:absolute after:-inset-x-2 after:-inset-y-3 lg:text-[11px] ${
                ever === period.ever ? "text-black dark:text-white" : "text-black/40 hover:text-black/70 dark:text-white/45 dark:hover:text-white/75"
              }`}
            >
              {period.label}
            </button>
          ))}
        </div>
      </div>
      <CategoryTabs tabs={tabs} at={at} onPick={onTab} />
      {!use ? (
        waiting
      ) : worn.length === 0 ? (
        !ever && mostWorn(pieces, use, { category: at, ever: true, included, most: 1 }).length > 0 ? (
          <Nothing title="NOTHING WORN IN THE LAST 60 DAYS" />
        ) : (
          <Nothing title="NOTHING WORN YET">WORE IT TODAY on an outfit&apos;s page counts a wear for each of its pieces.</Nothing>
        )
      ) : (
        <div key={`${at} ${ever} ${included}`} className="animate-fade-in">
          <Strip name={`most ${at} ${ever}`}>
            {worn.map(({ piece, wears }) => (
              <WornTile key={piece._id} piece={piece} says={wearsText(wears)} href={pieceHref(piece._id, from)} />
            ))}
          </Strip>
        </div>
      )}
    </Card>
  )
}

export function UnderutilizedCard({ use, tab, onTab, enter }: { use: Use<ClosetItem> | null; tab: WornTab; onTab: (tab: WornTab) => void; enter: number }) {
  const all = use ? underutilized(use, tab, Infinity) : []
  // Ones worn once only make up the first three.
  const under = all.filter(({ wears }, at) => wears === 0 || at < 3)
  return (
    <Card title="UNDERUTILIZED" id="underutilized" enter={enter}>
      <CategoryTabs tabs={TABS} at={tab} onPick={onTab} />
      {!use ? (
        waiting
      ) : under.length === 0 ? (
        <Nothing title={use.of === 0 ? "NO PIECES TO COUNT YET" : "NOTHING UNDERUTILIZED"} />
      ) : (
        <div key={tab} className="animate-fade-in">
          <Strip name={`under ${tab}`}>
            {under.map(({ piece, wears }: Worn<ClosetItem>) => (
              <WornTile
                key={piece._id}
                piece={piece}
                says={`${wears} LOGGED ${wears === 1 ? "WEAR" : "WEARS"}`}
                // Straight to an outfit around it.
                href={`/outfits/new?with=${piece._id}`}
                label={`Build an outfit with ${piece.name ?? piece.code}, ${wears} logged wears`}
              />
            ))}
          </Strip>
        </div>
      )}
    </Card>
  )
}
