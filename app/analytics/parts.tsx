import Link from "next/link"
import { useEffect, useRef, useState, type ReactNode } from "react"
import { categoryDisplayName, getImageScale } from "../closetCatalog"
import type { ClosetItem } from "../closetTiles"
import { moneyText, type Part } from "./wardrobeRating"
import { pieceHref } from "../pieceHref"
import { smallBack, smallFront } from "../smallPhotos"
import { ChevronRightIcon } from "@/components/icons"

// The analytics page's pieces (./page.tsx): its cards, bars and piece tiles,
// in the outfit page's ScoreCards style.

export const cardTitle = "text-[11px] tracking-[0.2em] text-black/60 dark:text-white/60"
export const muted = "sentence text-black/55 dark:text-white/55"
// A line under a number, in the cards along the top.
export const caption = "text-[10px] leading-[1.6] tracking-[0.12em] text-black/55 dark:text-white/55"
// "6 PIECES", across from a card's title.
export const counted = "text-[11px] leading-relaxed text-black/55 dark:text-white/55"

export function Card({
  title,
  aside,
  children,
  id,
  className = "",
  enter,
}: {
  title: string
  aside?: ReactNode
  children: ReactNode
  id?: string
  className?: string
  // Rises in this many ms after the page opens (see riseIn).
  enter?: number
}) {
  return (
    <section
      id={id}
      className={`flex min-w-0 scroll-mt-[88px] flex-col gap-4 rounded-xl border border-black/10 p-4 lg:gap-5 lg:p-6 dark:border-white/10 ${enter === undefined ? "" : riseIn} ${className}`}
      style={enter === undefined ? undefined : { animationDelay: `${enter}ms` }}
    >
      <div className="flex items-baseline justify-between gap-3">
        <h2 className={cardTitle}>{title}</h2>
        {aside}
      </div>
      {children}
    </section>
  )
}

// Opening the page, its cards rise in one after another (each Card's
// `enter`, and the numbers along the top), and once the closet's in, the
// numbers count up from nothing (CountUp) as the bars grow out (Bar), row by
// row. Each is given a delay in ms from when it first shows (./page.tsx works
// them out). Reduce Motion shows everything as it is, at once.
// (The fade-in-up of the closet's tiles, app/globals.css, written here as a
// utility so motion-reduce can turn it off.)
export const riseIn = "animate-[fadeInUp_0.4s_ease-out_both] motion-reduce:animate-none"

const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches

// How long a number takes to count up, and a bar to grow.
const COUNT_MS = 900

// A number that counts up from 0 when it first shows, starting `delay` ms
// later, then eases to any new value it's given (a fresh rating, the closet
// arriving). A score reads as scoreText has it once it lands ("8", "7.6"),
// money as moneyText, and a count whole, with any `suffix` ("46%").
export function CountUp({
  value,
  kind,
  symbol = "",
  suffix = "",
  delay = 0,
}: {
  value: number
  kind: "score" | "money" | "count"
  symbol?: string
  suffix?: string
  delay?: number
}) {
  // From 0, or at its value already with Reduce Motion on. (On the server,
  // where there's no closet yet, every value is 0 anyway.)
  const [shown, setShown] = useState(() => (typeof window !== "undefined" && reducedMotion() ? value : 0))
  // What's showing now, which a new value counts on from, and when this first
  // showed, which `delay` counts from.
  const showing = useRef(shown)
  const shownAt = useRef<number | null>(null)
  useEffect(() => {
    const now = performance.now()
    shownAt.current ??= now
    const from = showing.current
    const reduce = reducedMotion()
    const begin = reduce ? now : Math.max(now, shownAt.current + delay)
    let frame = 0
    const tick = (time: number) => {
      const t = reduce ? 1 : Math.min(1, Math.max(0, (time - begin) / COUNT_MS))
      // Fast, then settling: an ease-out cubic.
      const next = t === 1 ? value : from + (value - from) * (1 - (1 - t) ** 3)
      showing.current = next
      setShown(next)
      if (t < 1) frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [value, delay])
  const landed = shown === value
  const text =
    kind === "score" ? (landed ? scoreText(value) : shown.toFixed(1)) : kind === "money" ? moneyText(shown, symbol) : `${Math.round(shown)}`
  return (
    <>
      {text}
      {suffix}
    </>
  )
}

// A thin bar, `value` of the way along (0..1). It grows out from the left
// `delay` ms after it first shows, and eases to any new value.
export function Bar({ value, label, thick = false, delay = 0 }: { value: number; label?: string; thick?: boolean; delay?: number }) {
  const [grown, setGrown] = useState(false)
  useEffect(() => {
    const timer = setTimeout(() => setGrown(true), reducedMotion() ? 0 : delay)
    return () => clearTimeout(timer)
  }, [delay])
  const width = grown ? `${Math.round(Math.min(1, Math.max(0, value)) * 100)}%` : "0%"
  return (
    <div
      role={label ? "meter" : undefined}
      aria-label={label}
      aria-valuemin={label ? 0 : undefined}
      aria-valuemax={label ? 100 : undefined}
      aria-valuenow={label ? Math.round(value * 100) : undefined}
      className={`${thick ? "h-1.5" : "h-[3px]"} overflow-hidden rounded-full bg-black/10 dark:bg-white/15`}
    >
      <div
        className="h-full rounded-full bg-black transition-[width] duration-[900ms] ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none dark:bg-white"
        style={{ width }}
      />
    </div>
  )
}

// What a card leads to, along its foot, under a line of its own.
export function CardAction({ label, href, onClick, expanded, className = "" }: { label: string; href?: string; onClick?: () => void; expanded?: boolean; className?: string }) {
  const inside = (
    <>
      {label}
      <ChevronRightIcon
        className={`h-3.5 w-3.5 shrink-0 text-black/50 transition-transform duration-200 dark:text-white/60 ${expanded ? "-rotate-90" : expanded === undefined ? "group-hover:translate-x-0.5" : "rotate-90"}`}
      />
    </>
  )
  // A thumb's height, some of it out of the card's own padding.
  const look = `group -mb-3 flex min-h-11 w-full items-center justify-between gap-3 border-t border-black/10 pt-0.5 text-left text-[10px] tracking-[0.18em] text-black/75 transition-colors hover:text-black lg:text-[11px] dark:border-white/10 dark:text-white/80 dark:hover:text-white ${className}`
  return href ? (
    <Link href={href} className={look}>
      {inside}
    </Link>
  ) : (
    <button type="button" onClick={onClick} aria-expanded={expanded} className={look}>
      {inside}
    </button>
  )
}

// WARDROBE RATING and PURCHASE COST, beside UTILIZATION.
export function Stat({
  title,
  value,
  bar,
  note,
  action,
  className = "",
  delay = 0,
}: {
  title: string
  value: ReactNode
  bar?: number | null
  // When its bar grows (see Bar).
  delay?: number
  note: ReactNode
  // What it leads to, like ADD PRICES.
  action?: { label: string; onClick: () => void }
  className?: string
}) {
  return (
    <div className={`flex min-w-0 flex-col gap-3 rounded-xl border border-black/10 p-4 lg:gap-4 lg:p-6 dark:border-white/10 ${className}`}>
      <span className="truncate text-[10px] tracking-[0.13em] text-black/60 lg:text-[11px] lg:tracking-[0.15em] dark:text-white/60">{title}</span>
      <span className="text-[25px] leading-none tracking-normal whitespace-nowrap tabular-nums lg:text-[32px]">{value}</span>
      {bar !== undefined && <Bar value={bar ?? 0} label={title} thick delay={delay} />}
      <span className={caption}>{note}</span>
      {action && <CardAction {...action} className="mt-auto" />}
    </div>
  )
}

// A score as it reads: "8", "7.4", or "—" when it isn't known yet.
export const scoreText = (score: number | null) => (score === null ? "—" : Number.isInteger(score) ? String(score) : score.toFixed(1))

export const wearsText = (wears: number) => `${wears} WEAR${wears === 1 ? "" : "S"}`

// A piece's photo in a square, as its closet tile shows it: the back when
// that goes first, a shoe turned to face right, scaled like its category.
export function PiecePhoto({ piece, className }: { piece: ClosetItem; className: string }) {
  const backFirst = piece.backFirst === true && !!piece.backImageUrl
  const url = backFirst ? smallBack(piece) : smallFront(piece)
  return (
    <span
      className={`relative flex shrink-0 items-center justify-center overflow-hidden rounded-lg border border-black/10 bg-black/[0.02] dark:border-white/10 dark:bg-white/[0.03] ${className}`}
    >
      {url ? (
        <img
          src={url}
          alt=""
          className="h-full w-full object-contain"
          style={{ transform: `scale(${getImageScale(piece.category, piece.subcategory)})${piece.needsFlip && !backFirst ? " scaleX(-1)" : ""}` }}
        />
      ) : (
        <span className="text-[9px] tracking-widest text-black/25 dark:text-white/25">{categoryDisplayName(piece.category)}</span>
      )}
    </span>
  )
}

// PRICES' rows: a thumbnail, the name, what it is, and the price.
export function PriceRow({ piece, price, from }: { piece: ClosetItem; price: string; from: string }) {
  return (
    <li>
      <Link href={pieceHref(piece._id, from)} className="group flex items-center gap-3.5 border-b border-black/10 py-2.5 dark:border-white/10">
        <PiecePhoto piece={piece} className="h-14 w-14 p-1" />
        <span className="flex min-w-0 flex-1 flex-col gap-1">
          <span className="line-clamp-2 text-[11px] tracking-widest uppercase lg:text-xs">{piece.name ?? piece.code}</span>
          <span className="truncate text-[10px] tracking-[0.15em] text-black/50 dark:text-white/50">
            {categoryDisplayName(piece.category)}
            {piece.subcategory ? ` · ${piece.subcategory}` : ""}
          </span>
        </span>
        <span className="shrink-0 text-[13px] tabular-nums">{price}</span>
      </Link>
    </li>
  )
}

// A small word in a pill: what a score is, or how sure it is.
export function Badge({ children }: { children: ReactNode }) {
  return (
    <span className="rounded-full border border-black/15 px-1.5 py-px text-[8px] tracking-widest whitespace-nowrap text-black/50 dark:border-white/15 dark:text-white/50">
      {children}
    </span>
  )
}

// A criterion of the wardrobe rating: its name, bar and score in a row, and
// under it its weight and why (shimmering while AI is at it). Marked AI, or
// ESTIMATE while it's standing in for AI's read.
export function CriterionRow({
  label,
  weight,
  part,
  analyzing,
  delay = 0,
}: {
  label: string
  // Left out when it's by itself, with AI off.
  weight?: number
  part: Part
  analyzing: boolean
  // When its score counts up and its bar grows.
  delay?: number
}) {
  const badge = part.estimate ? "ESTIMATE" : part.ai && part.score !== null ? "AI" : null
  return (
    <li className="flex flex-col gap-2 border-b border-black/10 py-3.5 first:pt-0 last:border-b-0 last:pb-0 dark:border-white/10">
      <div className="grid grid-cols-[108px_minmax(0,1fr)_62px] items-center gap-3 lg:grid-cols-[124px_minmax(0,1fr)_66px]">
        <span className="truncate text-[10px] tracking-[0.13em] lg:text-[11px] lg:tracking-[0.15em]">{label}</span>
        <Bar value={(part.score ?? 0) / 10} label={label} thick delay={delay} />
        <span className={`text-right whitespace-nowrap tabular-nums ${part.score === null ? "text-[9px] tracking-[0.12em] text-black/55 dark:text-white/55" : "text-[12px]"}`}>
          {part.score === null ? (
            "NOT RATED"
          ) : (
            <>
              <CountUp value={part.score} kind="score" delay={delay} /> / 10
            </>
          )}
        </span>
      </div>
      {analyzing ? (
        <span className="flex flex-col gap-1.5 pt-0.5">
          <span className="animate-shimmer block h-2.5 w-11/12 rounded bg-neutral-200 dark:bg-neutral-800" />
          <span className="animate-shimmer block h-2.5 w-2/3 rounded bg-neutral-200 dark:bg-neutral-800" />
        </span>
      ) : (
        <p className="sentence text-black/65 dark:text-white/65">
          {weight !== undefined && <span className="mr-2 text-[11px] tabular-nums text-black/45 dark:text-white/45">{weight}%</span>}
          {badge && (
            <span className="mr-2 inline-block -translate-y-px">
              <Badge>{badge}</Badge>
            </span>
          )}
          {part.why}
        </p>
      )}
    </li>
  )
}
