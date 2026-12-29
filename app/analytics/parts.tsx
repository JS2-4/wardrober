import Link from "next/link"
import { useEffect, useRef, useState, type ReactNode } from "react"
import { categoryDisplayName, getImageScale } from "../closetCatalog"
import type { ClosetItem } from "../closetTiles"
import { moneyText, type Part } from "./wardrobeRating"
import { pieceHref } from "../pieceHref"
import { smallBack, smallFront } from "../smallPhotos"

// The analytics page's pieces (./page.tsx): its cards, bars and piece tiles,
// in the outfit page's ScoreCards style.

export const cardTitle = "text-[11px] tracking-[0.2em] text-black/60 dark:text-white/60"
export const muted = "sentence text-black/55 dark:text-white/55"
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
// `enter`, and the row of three numbers), and once the closet's in, the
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

// One of the three numbers along the top.
export function Stat({
  title,
  value,
  unit,
  bar,
  note,
  action,
  className = "",
  delay = 0,
}: {
  title: string
  value: ReactNode
  unit?: string
  bar?: number | null
  // When its bar grows (see Bar).
  delay?: number
  note: ReactNode
  // A small link under the note, like ADD PRICES.
  action?: { label: string; onClick: () => void }
  className?: string
}) {
  return (
    <div className={`flex min-w-0 flex-col gap-2.5 rounded-xl border border-black/10 p-4 lg:gap-3 lg:p-6 dark:border-white/10 ${className}`}>
      <span className="truncate text-[10px] tracking-[0.15em] text-black/60 lg:text-[11px] dark:text-white/60">{title}</span>
      <span className="flex items-baseline gap-1">
        <span className="text-[26px] leading-none tabular-nums lg:text-[34px]">{value}</span>
        {unit && <span className="text-[12px] text-black/50 dark:text-white/50">{unit}</span>}
      </span>
      {bar !== undefined && <Bar value={bar ?? 0} label={title} delay={delay} />}
      <span className={`${muted} line-clamp-2 text-balance`}>{note}</span>
      {action && (
        <button
          type="button"
          onClick={action.onClick}
          className="mt-auto self-start pt-0.5 text-[10px] tracking-[0.2em] text-black/50 underline-offset-4 transition-colors hover:text-black hover:underline dark:text-white/50 dark:hover:text-white"
        >
          {action.label}
        </button>
      )}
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

// MOST WORN's tiles: the photo, and under it the name and wears. `from`,
// here and below: the address of this page to come back to from the piece's
// (../pieceHref.ts).
export function WornTile({ piece, from }: { piece: ClosetItem; from: string }) {
  return (
    <Link href={pieceHref(piece._id, from)} className="group flex min-w-0 flex-col gap-2.5">
      <PiecePhoto piece={piece} className="aspect-square w-full p-[10%] transition-transform duration-150 group-hover:scale-[1.02]" />
      <span className="flex min-w-0 flex-col gap-1">
        {/* Two lines on a phone, as on a closet tile; one from there up. */}
        <span className="line-clamp-2 text-[11px] tracking-widest uppercase sm:truncate lg:text-xs">{piece.name ?? piece.code}</span>
        <span className="text-[10px] tracking-[0.15em] text-black/50 dark:text-white/50">{wearsText(piece.timesWorn ?? 0)}</span>
      </span>
    </Link>
  )
}

// LEAST WORN's rows: a thumbnail, the name, what it is and since when, and
// its wears.
export function WornRow({ piece, from }: { piece: ClosetItem; from: string }) {
  const since = new Date(piece.createdAt).toLocaleDateString("en-US", { month: "short", year: "numeric" }).toUpperCase()
  return (
    <li>
      <Link href={pieceHref(piece._id, from)} className="group flex items-center gap-3.5 border-b border-black/10 py-2.5 last:border-b-0 dark:border-white/10">
        <PiecePhoto piece={piece} className="h-12 w-12 p-1" />
        <span className="flex min-w-0 flex-1 flex-col gap-1">
          <span className="truncate text-[11px] tracking-widest uppercase lg:text-xs">{piece.name ?? piece.code}</span>
          <span className="text-[10px] leading-snug tracking-[0.15em] text-black/50 dark:text-white/50">
            {categoryDisplayName(piece.category)} · SINCE {since}
          </span>
        </span>
        <span className="shrink-0 text-[10px] tracking-[0.15em] text-black/60 dark:text-white/60">{wearsText(piece.timesWorn ?? 0)}</span>
      </Link>
    </li>
  )
}

// PRICES' rows: a thumbnail, the name and price, what it is, and a bar
// against the most expensive piece.
export function PriceRow({ piece, price, share, from, delay = 0 }: { piece: ClosetItem; price: string; share: number; from: string; delay?: number }) {
  return (
    <li>
      <Link href={pieceHref(piece._id, from)} className="group flex items-center gap-3.5 border-b border-black/10 py-2.5 dark:border-white/10">
        <PiecePhoto piece={piece} className="h-12 w-12 p-1" />
        <span className="flex min-w-0 flex-1 flex-col gap-1.5">
          <span className="flex items-baseline justify-between gap-3">
            <span className="truncate text-[11px] tracking-widest uppercase lg:text-xs">{piece.name ?? piece.code}</span>
            <span className="shrink-0 text-[12px] tabular-nums lg:text-[13px]">{price}</span>
          </span>
          <span className="truncate text-[10px] tracking-[0.15em] text-black/50 dark:text-white/50">
            {categoryDisplayName(piece.category)}
            {piece.subcategory ? ` · ${piece.subcategory}` : ""}
          </span>
          <Bar value={share} delay={delay} />
        </span>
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

// A criterion of the wardrobe rating: its name and weight, score and bar,
// and why (shimmering while AI is at it). Marked AI, or ESTIMATE while it's
// standing in for AI's read.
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
      <div className="flex items-baseline justify-between gap-3">
        <span className="flex min-w-0 items-baseline gap-2">
          <span className="truncate text-[11px] tracking-[0.15em]">{label}</span>
          {weight !== undefined && <span className="text-[10px] tracking-[0.1em] text-black/40 dark:text-white/40">{weight}%</span>}
          {badge && <Badge>{badge}</Badge>}
        </span>
        <span className="flex shrink-0 items-baseline gap-0.5">
          <span className="text-[15px] tabular-nums">{part.score === null ? scoreText(null) : <CountUp value={part.score} kind="score" delay={delay} />}</span>
          <span className="text-[11px] text-black/50 dark:text-white/50">/10</span>
        </span>
      </div>
      <Bar value={(part.score ?? 0) / 10} label={label} delay={delay} />
      {analyzing ? (
        <span className="flex flex-col gap-1.5 pt-0.5">
          <span className="animate-shimmer block h-2.5 w-11/12 rounded bg-neutral-200 dark:bg-neutral-800" />
          <span className="animate-shimmer block h-2.5 w-2/3 rounded bg-neutral-200 dark:bg-neutral-800" />
        </span>
      ) : (
        <p className="sentence text-black/65 dark:text-white/65">{part.why}</p>
      )}
    </li>
  )
}
