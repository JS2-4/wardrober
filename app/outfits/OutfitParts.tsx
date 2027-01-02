"use client"

import { useEffect, useLayoutEffect, useRef, useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { FlatLay } from "@/components/FlatLay"
import { ChevronRightIcon } from "@/components/icons"
import { edgeFade } from "@/components/EdgeFade"
import { useAsLeft } from "@/components/asLeft"
import { FlyingPhoto, isHere } from "@/components/FlyingPhoto"
import { pieceHref } from "../pieceHref"
import { smallFront } from "../smallPhotos"
import { SelfieCover } from "./SelfieCover"

// The parts of an outfit's page that show it, shared by its own page
// (app/outfits/[id]/page.web.tsx) and the page a shared link opens, read-only
// (app/look/[token]/page.web.tsx), which shows only its picture and pieces.
// What they need of an outfit is what outfits.getOutfit gives, and
// outfits.sharedOutfit for the picture and pieces.

export type PieceView = {
  _id: string
  category: string
  subcategory?: string
  code: string
  name?: string
  brand?: string
  slot: string
  frontImageUrl: string | null
  frontSmallUrl?: string | null
  needsFlip?: boolean
}

export type OutfitView = {
  name?: string
  description?: string
  kind?: string
  rating?: number
  scores?: { cohesion: number; silhouette: number; style: number }
  suggestions?: string[]
  whenToWear?: string
  vibe?: string
  vibes?: string[]
  seasons?: string[]
  occasions?: string[]
  styles?: string[]
  analyzedAt?: number
  pieces: PieceView[]
  // The pieces laid out, as one picture (components/FlatLay.tsx).
  pictureUrl?: string | null
}

// Display-only rename — keep in sync with the same mapping in app/page.tsx.
// SHOES stays the internal/stored value; only the on-screen label changes.
export function categoryDisplayName(category?: string | null): string {
  if (category === "SHOES") return "FOOTWEAR"
  return category ?? ""
}

// The three scores an outfit's rating shows (convex/analyzeOutfit.ts): each
// gathers some of the seven weighted criteria the overall rating is worked
// out from.
export const SCORES = [
  { key: "cohesion", label: "COHESION" },
  { key: "silhouette", label: "SILHOUETTE" },
  { key: "style", label: "STYLE" },
] as const

// "7.3", and "7.0" for a whole number.
export function ratingText(rating: number): string {
  return rating.toFixed(1)
}

export type Tab = "overview" | "suggestions" | "whenToWear"

export const label = "text-[11px] tracking-[0.2em] text-black/50 dark:text-white/50"

// The outfit laid out flat, after a selfie in it if it's a post with one, then
// each piece's photo, one at a time: swiped through on a phone, or picked by
// the dots or the pieces below it. On the
// page's own colours, like the closet's tiles. Each piece's picture opens
// its page on a double-tap, unless `linked` is false (a shared outfit's page),
// and it's on the same picture when that's gone back from.
//
// `flies`: what its picture's called on its card on the outfits page, which it
// flies from and back to (./fromCard.ts). When it does, it's just here as the
// page opens, and the rest of this comes in under it.
//
// `loading`: it's still being named and rated, so its pieces pop
// (./popping.ts).
export function Viewer({
  outfit,
  title,
  selfieUrl,
  linked = true,
  from,
  flies,
  loading = false,
}: {
  outfit: OutfitView
  title: string
  selfieUrl?: string | null
  linked?: boolean
  from?: string
  flies?: string
  loading?: boolean
}) {
  const [landing] = useState(() => flies !== undefined && isHere(flies))
  const strip = useRef<HTMLDivElement>(null)
  const [slide, setSlide] = useAsLeft(`viewer ${from}`, 0)
  // Before it's drawn, so a piece's photo has its picture to fly back to.
  const [first] = useState(slide)
  useLayoutEffect(() => {
    const el = strip.current
    if (el && first > 0) el.scrollTo({ left: first * el.clientWidth, behavior: "instant" })
  }, [first])
  // What comes before the pieces.
  const before = [...(selfieUrl ? [`A selfie in ${title}`] : []), "All the pieces"]
  const laid = before.length - 1
  const slides = before.length + outfit.pieces.length
  // The one it's come to rest on, whose full photo is loaded: not those it
  // slides past on the way.
  const [restingOn, setRestingOn] = useState(slide)
  useEffect(() => {
    const timer = setTimeout(() => setRestingOn(slide), 200)
    return () => clearTimeout(timer)
  }, [slide])

  function show(index: number) {
    const el = strip.current
    if (el) el.scrollTo({ left: index * el.clientWidth, behavior: "smooth" })
    setSlide(index)
  }

  return (
    <div className={`${landing ? "" : "animate-fade-in-up"} flex w-full max-w-[520px] flex-col items-center gap-4`}>
      <div
        ref={strip}
        onScroll={(e) => {
          const el = e.currentTarget
          const at = Math.round(el.scrollLeft / Math.max(1, el.clientWidth))
          if (at !== slide) setSlide(at)
        }}
        className="tile-spotlight no-scrollbar flex aspect-[4/5] w-full snap-x snap-mandatory overflow-x-auto overflow-y-hidden rounded-2xl bg-black/[0.02] lg:max-h-[62vh] dark:bg-white/[0.02]"
      >
        {selfieUrl && (
          <div className="relative h-full w-full shrink-0 snap-center overflow-hidden">
            <SelfieCover url={selfieUrl} pieces={outfit.pieces} picture={outfit.pictureUrl} alt={`A selfie in ${title}`} />
          </div>
        )}
        <div className="relative flex h-full w-full shrink-0 snap-center items-center justify-center">
          {outfit.pieces.some((piece) => piece.frontImageUrl) ? (
            <div className={`${landing ? "" : "animate-fade-in"} absolute inset-[5%]`}>
              <FlatLay
                pieces={outfit.pieces}
                picture={outfit.pictureUrl}
                label={`The pieces of ${title}, laid out`}
                flies={flies}
                onShow={slide === laid}
                loading={loading && slide === laid}
              />
            </div>
          ) : (
            <span className="text-xs tracking-widest text-black/40 dark:text-white/40">NO PHOTOS YET</span>
          )}
        </div>
        {outfit.pieces.map((piece, i) => (
          <PieceSlide key={piece._id} piece={piece} linked={linked} from={from}>
            {/* The small copy, until it's the one showing. */}
            {piece.frontImageUrl ? (
              <PiecePhoto
                id={linked ? piece._id : null}
                src={(restingOn === i + before.length ? piece.frontImageUrl : smallFront(piece)) ?? undefined}
                alt={piece.name ?? piece.code}
              />
            ) : (
              <span className="text-xs text-black/30 dark:text-white/30">{categoryDisplayName(piece.category)}</span>
            )}
            <span className="absolute inset-x-0 bottom-4 text-center text-[10px] tracking-[0.2em] text-black/55 uppercase dark:text-white/60">
              {piece.name ?? piece.code}
            </span>
          </PieceSlide>
        ))}
      </div>

      {/* Which one's showing. */}
      <div className={`${landing ? "animate-fade-in-up" : ""} flex items-center gap-1.5`} role="tablist" aria-label="Pictures">
        {Array.from({ length: slides }, (_, i) => (
          <button
            key={i}
            type="button"
            role="tab"
            aria-selected={slide === i}
            aria-label={before[i] ?? outfit.pieces[i - before.length].name ?? outfit.pieces[i - before.length].code}
            onClick={() => show(i)}
            className={`h-[3px] rounded-full transition-all duration-300 ${
              slide === i ? "w-7 bg-black dark:bg-white" : "w-5 bg-black/20 dark:bg-white/25"
            }`}
          />
        ))}
      </div>

      {/* The pieces: each shows its photo above. */}
      <div
        ref={edgeFade}
        className={`${landing ? "animate-fade-in-up" : ""} edge-fade no-scrollbar flex max-w-full gap-2.5 overflow-x-auto px-1 py-1 lg:flex-wrap lg:justify-center lg:gap-3 lg:overflow-visible`}
      >
        {outfit.pieces.map((piece, i) => (
          <button
            key={piece._id}
            type="button"
            onClick={() => show(i + before.length)}
            aria-label={`Show ${piece.name ?? piece.code}`}
            aria-pressed={slide === i + before.length}
            className={`flex h-[68px] w-[68px] shrink-0 items-center justify-center rounded-xl border bg-black/[0.03] p-2 transition-colors lg:h-[88px] lg:w-[88px] dark:bg-white/[0.04] ${
              slide === i + before.length
                ? "border-black dark:border-white"
                : "border-black/10 hover:border-black/30 dark:border-white/10 dark:hover:border-white/30"
            }`}
          >
            {piece.frontImageUrl ? (
              <img src={smallFront(piece) ?? undefined} alt="" className="h-full w-full object-contain" />
            ) : (
              <span className="text-[8px] tracking-widest text-black/40 dark:text-white/40">{categoryDisplayName(piece.category)}</span>
            )}
          </button>
        ))}
      </div>
    </div>
  )
}


// A piece's photo, as big as it can be in its picture. Once its shape's known,
// it's in a square that's as big as its longer side, to fly from.
function PiecePhoto({ id, src, alt }: { id: string | null; src: string | undefined; alt: string }) {
  const [shape, setShape] = useState<number | null>(null)
  const side = shape === null ? null : shape < 1 ? `min(100cqw / ${shape}, 100cqh)` : `min(100cqw, 100cqh * ${shape})`
  return (
    <span className="[container-type:size] flex h-full w-full items-center justify-center">
      <FlyingPhoto id={id}>
        <span className="block h-full w-full shrink-0" style={side === null ? undefined : { width: side, height: side }}>
          <img
            src={src}
            alt={alt}
            draggable={false}
            onLoad={({ currentTarget: { naturalWidth, naturalHeight } }) => setShape(naturalWidth / naturalHeight || null)}
            className="h-full w-full object-contain"
          />
        </span>
      </FlyingPhoto>
    </span>
  )
}

// How soon a second tap has to be, to be a double-tap.
const DOUBLE_TAP_MS = 350

// One piece's picture in the viewer. Double-tapped, it opens the piece's page,
// unless it's just the picture. Once is for looking: it's swiped through, and
// the pieces' names further down open with a tap.
// `from`, here and in PieceRow: the page to come back to from the piece's
// (../pieceHref.ts).
function PieceSlide({ piece, linked, from, children }: { piece: PieceView; linked: boolean; from?: string; children: React.ReactNode }) {
  const router = useRouter()
  const tapped = useRef(-Infinity)
  const className = "relative flex h-full w-full shrink-0 snap-center items-center justify-center p-10"
  if (!linked) return <div className={className}>{children}</div>
  // With the photo that's here, for its page to have straight away.
  const href = pieceHref(piece._id, from, piece.frontImageUrl)
  return (
    <div
      // Not the browser's own double-tap.
      className={`${className} cursor-pointer touch-manipulation select-none`}
      onClick={(event) => {
        if (event.timeStamp - tapped.current > DOUBLE_TAP_MS) {
          tapped.current = event.timeStamp
          return
        }
        tapped.current = -Infinity
        router.push(href)
      }}
    >
      {children}
      {/* For a keyboard or a screen reader, which can't tap twice. */}
      <Link href={href} onClick={(event) => event.stopPropagation()} className="sr-only">
        Open {piece.name ?? piece.code}
      </Link>
    </div>
  )
}

// A bar that shimmers in place of what's still being worked out while an
// outfit's analysed (its name, description and rating), as a piece's
// loading tile does in the closet (.animate-shimmer in app/globals.css).
// Says so to a screen reader.
export function LoadingBar({ className, label = "Analyzing" }: { className: string; label?: string }) {
  return (
    <span
      role={label ? "status" : undefined}
      aria-hidden={label ? undefined : true}
      className={`animate-shimmer block rounded-md bg-neutral-200 dark:bg-neutral-800 ${className}`}
    >
      {label && <span className="sr-only">{label}</span>}
    </span>
  )
}

// SEASON, OCCASION and STYLE, from its rating, in capitals like their
// labels.
export function WhenFor({ outfit, analyzing, stacked = false }: { outfit: OutfitView; analyzing: boolean; stacked?: boolean }) {
  const cells = [
    { name: "SEASON", values: outfit.seasons },
    { name: "OCCASION", values: outfit.occasions },
    { name: "STYLE", values: outfit.styles },
  ]
  return (
    <div
      className={
        stacked
          ? "flex flex-col"
          : "grid grid-cols-3 border-y border-black/10 py-4 dark:border-white/10"
      }
    >
      {cells.map((cell, i) => (
        <div
          key={cell.name}
          className={
            stacked
              ? "flex items-baseline justify-between gap-4 border-b border-black/10 py-3 dark:border-white/10"
              : `flex flex-col gap-1.5 ${i > 0 ? "border-l border-black/10 pl-6 dark:border-white/10" : ""}`
          }
        >
          <span className={label}>{cell.name}</span>
          {!cell.values?.length && analyzing ? (
            <LoadingBar className="my-[3px] h-[16px] w-[min(100%,110px)]" />
          ) : (
            <span className={`text-[12px] tracking-[0.1em] ${cell.values?.length ? "" : "text-black/40 dark:text-white/40"}`}>
              {cell.values?.length ? cell.values.join(" · ") : "—"}
            </span>
          )}
        </div>
      ))}
    </div>
  )
}


// A row of PIECES: its photo, name and brand (or what it is), to its page,
// unless `linked` is false (a shared outfit's page). `asTyped`: its name as
// it was given, not in capitals, as an outfit's own page has it.
export function PieceRow({
  piece,
  linked = true,
  asTyped = false,
  from,
}: {
  piece: PieceView
  linked?: boolean
  asTyped?: boolean
  from?: string
}) {
  const row = "group flex items-center gap-4 border-b border-black/10 py-2.5 dark:border-white/10"
  const body = (
    <>
        <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-lg border border-black/10 bg-black/[0.03] p-1.5 dark:border-white/10 dark:bg-white/[0.04]">
          {piece.frontImageUrl && <img src={smallFront(piece) ?? undefined} alt="" className="h-full w-full object-contain" />}
        </span>
        <span className="flex min-w-0 flex-1 flex-col gap-1">
          <span className={`truncate ${asTyped ? "as-typed text-[15px]" : "text-[13px] tracking-[0.08em]"}`}>{piece.name ?? piece.code}</span>
          <span className="truncate text-[11px] tracking-[0.15em] text-black/50 uppercase dark:text-white/50">
            {piece.brand ?? categoryDisplayName(piece.category)}
          </span>
        </span>
      {linked && (
        <ChevronRightIcon className="h-5 w-5 shrink-0 text-black/50 transition-transform group-hover:translate-x-0.5 dark:text-white/60" />
      )}
    </>
  )
  return (
    <li>
      {linked ? (
        <Link href={pieceHref(piece._id, from)} className={row}>
          {body}
        </Link>
      ) : (
        <div className={row}>{body}</div>
      )}
    </li>
  )
}


export function Tabs({
  tabs,
  active,
  onChange,
}: {
  tabs: { key: Tab; label: string }[]
  active: Tab
  onChange: (tab: Tab) => void
}) {
  return (
    <div role="tablist" className="grid grid-cols-3 gap-4">
      {tabs.map((tab) => (
        <button
          key={tab.key}
          type="button"
          role="tab"
          aria-selected={active === tab.key}
          onClick={() => onChange(tab.key)}
          className={`relative pb-3 text-[11px] tracking-[0.08em] whitespace-nowrap transition-colors duration-200 lg:text-xs lg:tracking-[0.15em] ${
            active === tab.key ? "text-black dark:text-white" : "text-black/45 hover:text-black/70 dark:text-white/50 dark:hover:text-white/75"
          }`}
        >
          {tab.label}
          <span aria-hidden className="absolute inset-x-0 bottom-0 h-px bg-black/10 dark:bg-white/10" />
          <span
            aria-hidden
            className={`absolute inset-x-0 bottom-0 h-[2px] origin-center bg-black transition-transform duration-300 dark:bg-white ${
              active === tab.key ? "scale-x-100" : "scale-x-0"
            }`}
          />
        </button>
      ))}
    </div>
  )
}


// What the outfit says about whoever wears it (convex/analyzeOutfit.ts): a
// sentence or two, and a few words for it. `wide`: headed as the wide
// screen's other sections are.
export function Vibe({ outfit, wide = false }: { outfit: OutfitView; wide?: boolean }) {
  const heading = wide ? "text-[13px] tracking-[0.15em]" : label
  if (!outfit.vibe) return null
  return (
    <div className="flex flex-col gap-3">
      {wide ? <h2 className={heading}>THE VIBE</h2> : <p className={heading}>THE VIBE</p>}
      <p className={`as-typed leading-relaxed ${wide ? "text-[14px] text-black/75 dark:text-white/75" : "text-[15px]"}`}>{outfit.vibe}</p>
      {outfit.vibes && outfit.vibes.length > 0 && (
        <ul aria-label="Its vibe, in a few words" className="flex flex-wrap gap-1.5">
          {outfit.vibes.map((vibe) => (
            <li
              key={vibe}
              className="rounded-full border border-black/15 px-3 py-1.5 text-[10px] tracking-[0.15em] text-black/70 uppercase dark:border-white/20 dark:text-white/75"
            >
              {vibe}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

// A tab's contents. `from`: the outfit's page, for its pieces' back buttons
// (app/pieceHref.ts).
export function TabBody({ tab, outfit, analyzing, from }: { tab: Tab; outfit: OutfitView; analyzing: boolean; from?: string }) {
  return (
    <div key={tab} className="animate-fade-in flex flex-col gap-6 pt-5">
      {/* On a phone: the vibe it gives off, and what's in it. */}
      {tab === "overview" && (
        <>
          <Vibe outfit={outfit} />
          <div className="flex flex-col gap-1">
            <p className={label}>PIECES ({outfit.pieces.length})</p>
            <ul className="flex flex-col">
              {outfit.pieces.map((piece) => (
                <PieceRow key={piece._id} piece={piece} asTyped from={from} />
              ))}
            </ul>
          </div>
        </>
      )}
      {tab === "suggestions" && (
        <ol className="as-typed flex flex-col gap-3 text-[15px] leading-snug">
          {outfit.suggestions?.map((suggestion, i) => (
            <li key={i} className="flex gap-3">
              <span className="w-5 shrink-0 text-black/45 tabular-nums dark:text-white/45">{i + 1}.</span>
              {suggestion}
            </li>
          ))}
        </ol>
      )}
      {tab === "whenToWear" && (
        <>
          {/* A fragrance's scent is weighed into this, not given apart. */}
          {outfit.whenToWear && <p className="as-typed text-[15px] leading-relaxed">{outfit.whenToWear}</p>}
          <div className="lg:hidden">
            <WhenFor outfit={outfit} analyzing={analyzing} stacked />
          </div>
        </>
      )}
    </div>
  )
}

// The three scores, each with its bar.
export function ScoreCards({ scores }: { scores: NonNullable<OutfitView["scores"]> }) {
  return (
    <div className="grid grid-cols-3 gap-2.5 lg:gap-4">
      {SCORES.map(({ key, label: name }) => {
        const score = scores[key]
        return (
          <div key={key} className="flex flex-col gap-2.5 rounded-xl border border-black/10 p-3.5 lg:p-5 dark:border-white/10">
            <span className="truncate text-[10px] tracking-[0.15em] text-black/60 max-[389px]:tracking-[0.04em] lg:text-[11px] dark:text-white/60">{name}</span>
            <span className="flex items-baseline gap-1">
              <span className="text-[22px] leading-none">{Number.isInteger(score) ? score : score.toFixed(1)}</span>
              <span className="text-[12px] text-black/50 dark:text-white/50">/10</span>
            </span>
            <div
              role="meter"
              aria-label={name}
              aria-valuemin={1}
              aria-valuemax={10}
              aria-valuenow={score}
              className="h-[3px] overflow-hidden rounded-full bg-black/10 dark:bg-white/15"
            >
              <div className="h-full rounded-full bg-black dark:bg-white" style={{ width: `${score * 10}%` }} />
            </div>
          </div>
        )
      })}
    </div>
  )
}
