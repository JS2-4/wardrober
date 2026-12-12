"use client"

import { useEffect, useRef, useState } from "react"
import Link from "next/link"
import { useParams, useRouter } from "next/navigation"
import { useDeviceMutation, useDeviceQuery } from "@/contexts/device"
import { LOOK_BLEND } from "@/components/OutfitModel"
import { useToday, wornWhen } from "../wear"
import { api } from "@/convex/_generated/api"
import { Id } from "@/convex/_generated/dataModel"
import type { FunctionReturnType } from "convex/server"
import { Tips } from "@/components/Tips"
import {
  AddIcon,
  BookmarkIcon,
  CheckIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  CloseIcon,
  CopyIcon,
  MinusIcon,
  PencilIcon,
  TrashIcon,
} from "@/components/icons"

// An outfit's page. On a wide screen: the picture and its pieces on the
// left, and on the right its name, tags, when it's for, its pieces, style
// notes and strengths, then its rating. On a phone: one column, the picture
// on top, the rating with OVERVIEW / SUGGESTIONS / WHEN TO WEAR below, and
// WORE IT TODAY held at the bottom. The pencil changes its pieces in the
// builder, the copy saves them as a new outfit, the bin deletes it.

type Outfit = NonNullable<FunctionReturnType<typeof api.outfits.getOutfit>>
type Piece = Outfit["pieces"][number]

// Display-only rename — keep in sync with the same mapping in app/page.tsx.
// SHOES stays the internal/stored value; only the on-screen label changes.
function categoryDisplayName(category?: string | null): string {
  if (category === "SHOES") return "FOOTWEAR"
  return category ?? ""
}

// What an outfit is rated on (convex/analyzeOutfit.ts). The overall rating
// is the average of the three.
const SCORES = [
  { key: "cohesion", label: "COHESION" },
  { key: "silhouette", label: "SILHOUETTE" },
  { key: "style", label: "STYLE" },
] as const

// "7.3", and "7.0" for a whole number.
function ratingText(rating: number): string {
  return rating.toFixed(1)
}

type Tab = "overview" | "weaknesses" | "suggestions" | "whenToWear"

const label = "text-[11px] tracking-[0.2em] text-black/50 dark:text-white/50"
const iconButton =
  "flex h-10 w-10 items-center justify-center rounded-full text-black/70 transition-colors hover:bg-black/5 hover:text-black dark:text-white/80 dark:hover:bg-white/10 dark:hover:text-white"

export default function OutfitDetailPage() {
  const params = useParams()
  const router = useRouter()
  const id = params.id as Id<"outfits">
  const outfit = useDeviceQuery(api.outfits.getOutfit, { id })
  // Both run on the server by themselves (an outfit is rated and pictured as
  // soon as it's saved); these only ask for them again. While one's under way
  // the outfit says so (analyzing, lookMaking), so the page shows it however
  // it was started, and after a reload too.
  const requestAnalysis = useDeviceMutation(api.outfits.requestAnalysis)
  const requestLook = useDeviceMutation(api.outfits.requestLook)
  const toggleFavorite = useDeviceMutation(api.outfits.toggleFavorite)
  const setWornToday = useDeviceMutation(api.outfits.setWornToday)
  const setTags = useDeviceMutation(api.outfits.setTags)
  const deleteOutfit = useDeviceMutation(api.outfits.deleteOutfit)
  const today = useToday()
  const [settingWorn, setSettingWorn] = useState(false)
  const [askedToAnalyze, setAskedToAnalyze] = useState(false)
  const [askedForLook, setAskedForLook] = useState(false)
  const [phoneTab, setPhoneTab] = useState<Tab>("overview")
  const [wideTab, setWideTab] = useState<Tab>("weaknesses")
  const [confirmingDelete, setConfirmingDelete] = useState(false)
  const [deleting, setDeleting] = useState(false)

  // ESC leaves the page, same destination as the × button, unless it's
  // closing something on it first (a dialog, a tag being typed).
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key !== "Escape" || e.defaultPrevented) return
      if (confirmingDelete) {
        setConfirmingDelete(false)
        return
      }
      router.push("/outfits")
    }
    document.addEventListener("keydown", handleKeyDown)
    return () => document.removeEventListener("keydown", handleKeyDown)
  }, [router, confirmingDelete])

  async function handleAnalyze() {
    setAskedToAnalyze(true)
    try {
      await requestAnalysis({ id })
    } catch (err) {
      console.error(err)
    } finally {
      setAskedToAnalyze(false)
    }
  }

  async function handleWorn() {
    if (!outfit) return
    setSettingWorn(true)
    try {
      await setWornToday({ id, today, worn: !(outfit.lastWornAt !== undefined && outfit.lastWornAt >= today) })
    } catch (err) {
      console.error(err)
    } finally {
      setSettingWorn(false)
    }
  }

  async function handleLook() {
    setAskedForLook(true)
    try {
      await requestLook({ id })
    } catch (err) {
      console.error(err)
    } finally {
      setAskedForLook(false)
    }
  }

  async function handleDelete() {
    setDeleting(true)
    try {
      await deleteOutfit({ id })
      router.push("/outfits")
    } catch (err) {
      console.error(err)
      setDeleting(false)
    }
  }

  if (outfit === undefined || outfit === null) {
    return (
      <main className="min-h-screen bg-white text-black dark:bg-neutral-950 dark:text-white">
        <p className="p-8 text-sm text-black/40 dark:text-white/40">
          {outfit === undefined ? "Loading..." : "Outfit not found."}
        </p>
      </main>
    )
  }

  const analyzing = askedToAnalyze || outfit.analyzing
  const wornToday = today > 0 && outfit.lastWornAt !== undefined && outfit.lastWornAt >= today
  const makingLook = askedForLook || outfit.lookMaking
  const title = outfit.name ?? outfit.pieces.map((piece) => piece.code).join(" · ")
  const wornLine =
    outfit.lastWornAt !== undefined && today > 0
      ? `${(outfit.timesWorn ?? 0) === 1 ? "WORN ONCE" : `WORN ${outfit.timesWorn ?? 0} TIMES`}${
          wornToday ? "" : ` · LAST ${wornWhen(outfit.lastWornAt, today)}`
        }`
      : null

  const wornButton = (wide: boolean) => (
    // WORE IT TODAY: RECENTLY WORN on the outfits page, and a wear for each
    // piece. Pressed again the same day, it takes it back.
    <button
      type="button"
      onClick={handleWorn}
      disabled={today === 0 || settingWorn}
      aria-pressed={wornToday}
      className={`flex items-center justify-center gap-3 tracking-[0.2em] transition-colors disabled:opacity-50 ${
        wide
          ? `h-10 rounded-full border px-5 text-[11px] ${
              wornToday
                ? "border-black bg-black text-white dark:border-white dark:bg-white dark:text-black"
                : "border-black/20 hover:border-black/50 dark:border-white/25 dark:hover:border-white/60"
            }`
          : `h-14 w-full rounded-xl text-[13px] ${
              wornToday ? "bg-black text-white dark:bg-white dark:text-black" : "bg-black text-white dark:bg-neutral-100 dark:text-black"
            }`
      }`}
    >
      <CheckIcon className={wide ? "h-4 w-4" : "h-5 w-5"} />
      {wornToday ? "WORN TODAY" : "WORE IT TODAY"}
    </button>
  )

  return (
    <main className="relative flex h-dvh flex-col overflow-hidden bg-white text-black dark:bg-neutral-950 dark:text-white">
      <header className="flex shrink-0 items-center justify-between px-3 py-2 lg:border-b lg:border-black/10 lg:px-6 lg:py-3 dark:lg:border-white/10">
        <Link href="/outfits" aria-label="Back to outfits" className={iconButton}>
          <ChevronLeftIcon className="h-6 w-6 lg:hidden" />
          <CloseIcon className="hidden h-6 w-6 lg:block" />
        </Link>
        <div className="flex items-center gap-1 lg:gap-3">
          <Link href={`/outfits/new?edit=${id}`} aria-label="Edit outfit" title="Change its pieces" className={iconButton}>
            <PencilIcon className="h-[22px] w-[22px]" />
          </Link>
          <Link href={`/outfits/new?copy=${id}`} aria-label="Copy outfit" title="Make a new outfit from it" className={iconButton}>
            <CopyIcon className="h-[22px] w-[22px]" />
          </Link>
          <button type="button" onClick={() => setConfirmingDelete(true)} aria-label="Delete outfit" className={iconButton}>
            <TrashIcon className="h-[22px] w-[22px]" />
          </button>
        </div>
      </header>

      {/* One column that scrolls on a phone; two that scroll apart on a wide
          screen. */}
      <div className="no-scrollbar flex flex-1 flex-col overflow-y-auto lg:flex-row lg:overflow-hidden">
        <section className="flex shrink-0 flex-col items-center px-5 pb-6 lg:no-scrollbar lg:w-[44%] lg:justify-center lg:overflow-y-auto lg:border-r lg:border-black/10 lg:px-10 lg:py-8 dark:lg:border-white/10">
          <Viewer
            outfit={outfit}
            title={title}
            makingLook={makingLook}
            onLook={handleLook}
          />
        </section>

        <section className="flex flex-col gap-7 px-5 pb-32 lg:no-scrollbar lg:flex-1 lg:overflow-y-auto lg:px-14 lg:pt-10 lg:pb-14">
          {/* Name, what it is, and its tags. */}
          <div className="animate-fade-in-up flex flex-col gap-3 lg:max-w-[900px]">
            <p className={label}>OUTFIT</p>
            <div className="flex items-start justify-between gap-4">
              <h1 className="text-[26px] leading-tight tracking-wide lg:text-[40px] lg:font-light">{title}</h1>
              {/* The bookmark: FAVORITES on the outfits page. */}
              <button
                type="button"
                onClick={() => toggleFavorite({ id }).catch((error) => console.error(error))}
                aria-label={outfit.favorite ? "Remove from favorites" : "Add to favorites"}
                aria-pressed={outfit.favorite === true}
                className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-black/15 transition-colors hover:border-black/40 dark:border-white/15 dark:hover:border-white/40"
              >
                <BookmarkIcon filled={outfit.favorite === true} className="h-5 w-5" />
              </button>
            </div>
            {outfit.description ? (
              <p className="max-w-[720px] text-[15px] leading-relaxed text-black/60 dark:text-white/60">{outfit.description}</p>
            ) : (
              analyzing && <p className="animate-pulse text-[13px] text-black/40 dark:text-white/40">Analyzing…</p>
            )}
            <Tags tags={outfit.tags ?? []} onChange={(tags) => setTags({ id, tags }).catch((error) => console.error(error))} />
            {wornLine && <p className="text-[10px] tracking-[0.2em] text-black/45 lg:hidden dark:text-white/45">{wornLine}</p>}
            <div className="mt-2 hidden flex-wrap items-center gap-x-4 gap-y-2 lg:flex">
              {wornButton(true)}
              {wornLine && <p className="text-[10px] tracking-[0.2em] text-black/45 dark:text-white/45">{wornLine}</p>}
            </div>
          </div>

          {/* SEASON, OCCASION and STYLE, across. On a phone they're under
              WHEN TO WEAR instead. */}
          <div className="hidden lg:block lg:max-w-[900px]">
            <WhenFor outfit={outfit} analyzing={analyzing} />
          </div>

          {/* Its pieces, and what makes it work. */}
          <div className="hidden gap-10 lg:grid lg:max-w-[900px] lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
            <div className="flex flex-col gap-3">
              <h2 className="text-[13px] tracking-[0.15em]">PIECES ({outfit.pieces.length})</h2>
              <ul className="flex flex-col">
                {outfit.pieces.map((piece) => (
                  <PieceRow key={piece._id} piece={piece} />
                ))}
              </ul>
            </div>
            <div className="flex flex-col gap-8 border-l border-black/10 pl-10 dark:border-white/10">
              <StyleNotes outfit={outfit} />
              {outfit.strengths && outfit.strengths.length > 0 && (
                <div className="flex flex-col gap-3">
                  <h2 className="text-[13px] tracking-[0.15em]">STRENGTHS</h2>
                  <ul className="flex flex-col gap-2.5">
                    {outfit.strengths.map((strength, i) => (
                      <li key={i} className="flex gap-3 text-[14px] leading-snug text-black/75 dark:text-white/75">
                        <CheckIcon className="mt-0.5 h-4 w-4 shrink-0" />
                        {strength}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          </div>

          {/* The rating: the overall, the three it's the average of, and the
              rest of what it found, by tab. */}
          <div className="flex flex-col gap-5 border-t border-black/10 pt-7 lg:max-w-[900px] dark:border-white/10">
            <div className="flex items-baseline justify-between gap-4">
              <h2 className="text-[13px] tracking-[0.15em] text-black/70 dark:text-white/70">OUTFIT ANALYSIS</h2>
              {outfit.kind && <span className="text-[11px] tracking-[0.2em] text-black/50 uppercase dark:text-white/50">{outfit.kind}</span>}
            </div>
            {outfit.rating !== undefined ? (
              <p className="flex items-baseline gap-2">
                <span className="text-[44px] leading-none font-light">{ratingText(outfit.rating)}</span>
                <span className="text-[17px] text-black/50 dark:text-white/50">/ 10</span>
              </p>
            ) : (
              <p className={`text-[13px] text-black/50 dark:text-white/50 ${analyzing ? "animate-pulse" : ""}`}>
                {analyzing ? "Analyzing…" : "Not analyzed yet"}
              </p>
            )}
            {outfit.scores ? (
              <div className="grid grid-cols-3 gap-2.5 lg:gap-4">
                {SCORES.map(({ key, label: name }) => {
                  const score = outfit.scores![key]
                  return (
                    <div key={key} className="flex flex-col gap-2.5 rounded-xl border border-black/10 p-3.5 lg:p-5 dark:border-white/10">
                      <span className="truncate text-[10px] tracking-[0.15em] text-black/60 lg:text-[11px] dark:text-white/60">{name}</span>
                      <span className="flex items-baseline gap-1">
                        <span className="text-[22px] leading-none">{score}</span>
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
            ) : (
              outfit.analyzedAt && (
                <p className="text-[10px] leading-relaxed tracking-widest text-black/40 dark:text-white/40">
                  RATED BEFORE COHESION, SILHOUETTE AND STYLE. RE-ANALYZE TO SEE THEM.
                </p>
              )
            )}

            {outfit.analyzedAt ? (
              <>
                {/* A phone has the strengths and style notes here; a wide
                    screen has them above, so its first tab is what's left. */}
                <div className="lg:hidden">
                  <Tabs
                    tabs={[
                      { key: "overview", label: "OVERVIEW" },
                      { key: "suggestions", label: "SUGGESTIONS" },
                      { key: "whenToWear", label: "WHEN TO WEAR" },
                    ]}
                    active={phoneTab}
                    onChange={setPhoneTab}
                  />
                  <TabBody tab={phoneTab} outfit={outfit} analyzing={analyzing} />
                </div>
                <div className="hidden lg:block">
                  <Tabs
                    tabs={[
                      { key: "weaknesses", label: "WEAKNESSES" },
                      { key: "suggestions", label: "SUGGESTIONS" },
                      { key: "whenToWear", label: "WHEN TO WEAR" },
                    ]}
                    active={wideTab}
                    onChange={setWideTab}
                  />
                  <TabBody tab={wideTab} outfit={outfit} analyzing={analyzing} />
                </div>
                {/* Rates it again: after the pieces' photos change, or for
                    what an older rating didn't give. */}
                <button
                  type="button"
                  onClick={handleAnalyze}
                  disabled={analyzing}
                  className="self-start text-[10px] tracking-[0.2em] text-black/50 transition-colors hover:text-black disabled:opacity-50 dark:text-white/50 dark:hover:text-white"
                >
                  {analyzing ? "RE-ANALYZING..." : "RE-ANALYZE"}
                </button>
              </>
            ) : (
              // Saving an outfit rates it straight away, so this mostly says
              // that's under way; it's a button for when that didn't work out.
              <button
                type="button"
                onClick={handleAnalyze}
                disabled={analyzing}
                className="self-start rounded-lg bg-black px-4 py-2 text-xs tracking-widest text-white disabled:opacity-50 dark:bg-neutral-200 dark:text-black"
              >
                {analyzing ? "ANALYZING..." : outfit.analysisError ? "TRY AGAIN" : "ANALYZE OUTFIT"}
              </button>
            )}
            {/* Why the last rating didn't happen: no API key, no credit, a
                reply that never checked out. */}
            {outfit.analysisError && !analyzing && (
              <p role="alert" className="text-[11px] leading-relaxed text-black/50 dark:text-white/50">
                {outfit.analysisError}
              </p>
            )}
          </div>
        </section>
      </div>

      {/* WORE IT TODAY, kept in reach at the bottom of a phone. */}
      <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-white via-white/90 to-transparent px-5 pt-8 pb-[max(1rem,env(safe-area-inset-bottom))] lg:hidden dark:from-neutral-950 dark:via-neutral-950/90">
        <div className="pointer-events-auto">{wornButton(false)}</div>
      </div>

      {confirmingDelete && (
        <div className="animate-fade-in fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div
            role="alertdialog"
            aria-modal="true"
            aria-label="DELETE OUTFIT"
            className="flex w-[360px] max-w-full flex-col gap-4 rounded-2xl border border-black/5 bg-white p-6 shadow-lg dark:border-white/10 dark:bg-neutral-900"
          >
            <h2 className="text-xs tracking-widest">DELETE OUTFIT</h2>
            <p className="text-sm text-black/60 dark:text-white/60">
              This will permanently delete {title}. Its pieces stay in your closet. This can&apos;t be undone.
            </p>
            <div className="flex gap-3">
              <button
                type="button"
                autoFocus
                onClick={handleDelete}
                disabled={deleting}
                className="flex-1 rounded-lg bg-black py-2 text-xs tracking-widest text-white disabled:opacity-50 dark:bg-neutral-200 dark:text-black"
              >
                {deleting ? "DELETING..." : "DELETE"}
              </button>
              <button
                type="button"
                onClick={() => setConfirmingDelete(false)}
                className="flex-1 rounded-lg border border-black/10 py-2 text-xs tracking-widest dark:border-white/10"
              >
                CANCEL
              </button>
            </div>
          </div>
        </div>
      )}

      {/* This page's small tutorial (components/Tips.tsx). */}
      <Tips page="outfit" />
    </main>
  )
}

// The picture of the outfit on the model, then each piece's photo, one at
// a time: swiped through on a phone, or picked by the dots or the pieces
// below it. The picture's stage is dark in both themes, as it's drawn in
// light on dark and blends into what's behind it (LOOK_BLEND).
function Viewer({
  outfit,
  title,
  makingLook,
  onLook,
}: {
  outfit: Outfit
  title: string
  makingLook: boolean
  onLook: () => void
}) {
  const strip = useRef<HTMLDivElement>(null)
  const [slide, setSlide] = useState(0)
  const slides = 1 + outfit.pieces.length

  function show(index: number) {
    const el = strip.current
    if (el) el.scrollTo({ left: index * el.clientWidth, behavior: "smooth" })
    setSlide(index)
  }

  return (
    <div className="animate-fade-in-up flex w-full max-w-[520px] flex-col items-center gap-4">
      <div
        ref={strip}
        onScroll={(e) => {
          const el = e.currentTarget
          const at = Math.round(el.scrollLeft / Math.max(1, el.clientWidth))
          if (at !== slide) setSlide(at)
        }}
        className="no-scrollbar flex aspect-[4/5] w-full snap-x snap-mandatory overflow-x-auto overflow-y-hidden rounded-2xl bg-neutral-950 lg:max-h-[62vh]"
      >
        <div className="relative flex h-full w-full shrink-0 snap-center items-center justify-center">
          {outfit.lookImageUrl ? (
            <img
              key={outfit.lookImageUrl}
              src={outfit.lookImageUrl}
              alt={`The model wearing ${title}`}
              className={`animate-fade-in h-full w-full object-contain ${LOOK_BLEND}`}
            />
          ) : (
            <span className={`text-xs tracking-widest text-white/40 ${makingLook ? "animate-pulse" : ""}`}>
              {makingLook ? "GENERATING LOOK..." : "NO LOOK YET"}
            </span>
          )}
          {makingLook && outfit.lookImageUrl && (
            <span className="pointer-events-none absolute inset-x-0 bottom-4 animate-pulse text-center text-[10px] tracking-[0.2em] text-white/70">
              GENERATING A NEW LOOK...
            </span>
          )}
        </div>
        {outfit.pieces.map((piece) => (
          <Link
            key={piece._id}
            href={`/item/${piece._id}`}
            aria-label={`Open ${piece.name ?? piece.code}`}
            className="relative flex h-full w-full shrink-0 snap-center items-center justify-center p-10"
          >
            {piece.frontImageUrl ? (
              <img src={piece.frontImageUrl} alt={piece.name ?? piece.code} className="h-full w-full object-contain" />
            ) : (
              <span className="text-xs text-white/30">{categoryDisplayName(piece.category)}</span>
            )}
            <span className="absolute inset-x-0 bottom-4 text-center text-[10px] tracking-[0.2em] text-white/60 uppercase">
              {piece.name ?? piece.code}
            </span>
          </Link>
        ))}
      </div>

      {/* Which one's showing. */}
      <div className="flex items-center gap-1.5" role="tablist" aria-label="Pictures">
        {Array.from({ length: slides }, (_, i) => (
          <button
            key={i}
            type="button"
            role="tab"
            aria-selected={slide === i}
            aria-label={i === 0 ? "The look" : (outfit.pieces[i - 1].name ?? outfit.pieces[i - 1].code)}
            onClick={() => show(i)}
            className={`h-[3px] rounded-full transition-all duration-300 ${
              slide === i ? "w-7 bg-black dark:bg-white" : "w-5 bg-black/20 dark:bg-white/25"
            }`}
          />
        ))}
      </div>

      {/* The look's own controls, while it's showing. */}
      {slide === 0 && (
        <div className="flex flex-col items-center gap-1.5">
          <button
            type="button"
            onClick={onLook}
            disabled={makingLook}
            className="text-[10px] tracking-[0.2em] text-black/45 transition-colors hover:text-black disabled:opacity-50 dark:text-white/45 dark:hover:text-white"
          >
            {makingLook ? "GENERATING..." : outfit.lookError ? "TRY AGAIN" : outfit.lookImageUrl ? "REGENERATE LOOK" : "GENERATE LOOK"}
          </button>
          {outfit.lookError && !makingLook && (
            <p role="alert" className="max-w-sm text-center text-[11px] leading-relaxed text-black/50 dark:text-white/50">
              {outfit.lookError}
            </p>
          )}
        </div>
      )}

      {/* The pieces: each shows its photo above. */}
      <div className="no-scrollbar flex max-w-full gap-2.5 overflow-x-auto px-1 py-1 lg:flex-wrap lg:justify-center lg:gap-3 lg:overflow-visible">
        {outfit.pieces.map((piece, i) => (
          <button
            key={piece._id}
            type="button"
            onClick={() => show(i + 1)}
            aria-label={`Show ${piece.name ?? piece.code}`}
            aria-pressed={slide === i + 1}
            className={`flex h-[68px] w-[68px] shrink-0 items-center justify-center rounded-xl border bg-black/[0.03] p-2 transition-colors lg:h-[88px] lg:w-[88px] dark:bg-white/[0.04] ${
              slide === i + 1
                ? "border-black dark:border-white"
                : "border-black/10 hover:border-black/30 dark:border-white/10 dark:hover:border-white/30"
            }`}
          >
            {piece.frontImageUrl ? (
              <img src={piece.frontImageUrl} alt="" className="h-full w-full object-contain" />
            ) : (
              <span className="text-[8px] tracking-widest text-black/40 dark:text-white/40">{categoryDisplayName(piece.category)}</span>
            )}
          </button>
        ))}
      </div>
    </div>
  )
}

// The outfit's tags. + adds one; a tag pressed shows its ×, and pressed
// again comes off (on a wide screen the × shows on hover too).
function Tags({ tags, onChange }: { tags: string[]; onChange: (tags: string[]) => void }) {
  const [picked, setPicked] = useState<string | null>(null)
  const [adding, setAdding] = useState(false)
  const [typed, setTyped] = useState("")
  const chip =
    "flex h-9 items-center gap-1.5 rounded-full border border-black/20 px-4 text-[11px] tracking-[0.15em] uppercase transition-colors dark:border-white/25"

  function add() {
    const tag = typed.trim()
    if (tag) onChange([...tags, tag])
    setTyped("")
    setAdding(false)
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      {tags.map((tag) => (
        <button
          key={tag}
          type="button"
          onClick={() => {
            if (picked === tag) {
              onChange(tags.filter((other) => other !== tag))
              setPicked(null)
            } else setPicked(tag)
          }}
          onBlur={() => setPicked((current) => (current === tag ? null : current))}
          aria-label={picked === tag ? `Remove ${tag}` : tag}
          className={`group ${chip} ${picked === tag ? "border-black/60 dark:border-white/70" : "hover:border-black/45 dark:hover:border-white/50"}`}
        >
          {tag}
          <CloseIcon className={`h-3 w-3 ${picked === tag ? "block" : "hidden lg:group-hover:block"}`} />
        </button>
      ))}
      {adding ? (
        <input
          autoFocus
          value={typed}
          maxLength={20}
          aria-label="New tag"
          placeholder="TAG"
          onChange={(e) => setTyped(e.target.value)}
          onBlur={add}
          onKeyDown={(e) => {
            if (e.key === "Enter") add()
            if (e.key === "Escape") {
              // Only closes the box, not the page.
              e.preventDefault()
              setTyped("")
              setAdding(false)
            }
          }}
          className={`${chip} w-32 bg-transparent outline-none placeholder:text-black/30 dark:placeholder:text-white/30`}
        />
      ) : (
        tags.length < 8 && (
          <button
            type="button"
            onClick={() => setAdding(true)}
            aria-label="Add a tag"
            className="flex h-9 w-9 items-center justify-center rounded-full border border-black/20 transition-colors hover:border-black/45 dark:border-white/25 dark:hover:border-white/50"
          >
            <AddIcon className="h-4 w-4" />
          </button>
        )
      )}
    </div>
  )
}

// SEASON, OCCASION and STYLE, from its rating.
function WhenFor({ outfit, analyzing, stacked = false }: { outfit: Outfit; analyzing: boolean; stacked?: boolean }) {
  const cells = [
    { name: "SEASON", values: outfit.seasons },
    { name: "OCCASION", values: outfit.occasions },
    { name: "STYLE", values: outfit.styles },
  ]
  const missing = analyzing ? "Analyzing…" : outfit.analyzedAt ? "Re-analyze to see" : "—"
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
          <span className={`text-[15px] ${cell.values?.length ? "" : "text-black/40 dark:text-white/40"}`}>
            {cell.values?.length ? cell.values.join(" · ") : missing}
          </span>
        </div>
      ))}
    </div>
  )
}

// A row of PIECES: its photo, name and brand (or what it is), to its page.
function PieceRow({ piece }: { piece: Piece }) {
  return (
    <li>
      <Link
        href={`/item/${piece._id}`}
        className="group flex items-center gap-4 border-b border-black/10 py-2.5 dark:border-white/10"
      >
        <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-lg border border-black/10 bg-black/[0.03] p-1.5 dark:border-white/10 dark:bg-white/[0.04]">
          {piece.frontImageUrl && <img src={piece.frontImageUrl} alt="" className="h-full w-full object-contain" />}
        </span>
        <span className="flex min-w-0 flex-1 flex-col gap-1">
          <span className="truncate text-[15px]">{piece.name ?? piece.code}</span>
          <span className="truncate text-[11px] tracking-[0.15em] text-black/50 uppercase dark:text-white/50">
            {piece.brand ?? categoryDisplayName(piece.category)}
          </span>
        </span>
        <ChevronRightIcon className="h-5 w-5 shrink-0 text-black/50 transition-transform group-hover:translate-x-0.5 dark:text-white/60" />
      </Link>
    </li>
  )
}

// What its three scores say about it, as notes.
function StyleNotes({ outfit }: { outfit: Outfit }) {
  if (!outfit.scoreNotes) return null
  return (
    <div className="flex flex-col gap-3">
      <h2 className="text-[13px] tracking-[0.15em]">STYLE NOTES</h2>
      <ul className="flex list-disc flex-col gap-2.5 pl-5 text-[14px] leading-snug text-black/75 marker:text-black/40 dark:text-white/75 dark:marker:text-white/40">
        {SCORES.map(({ key }) => (
          <li key={key}>{outfit.scoreNotes![key]}</li>
        ))}
      </ul>
    </div>
  )
}

function Tabs({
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

function TabBody({ tab, outfit, analyzing }: { tab: Tab; outfit: Outfit; analyzing: boolean }) {
  const list = (title: string, items: string[] | undefined, mark: "plus" | "minus") =>
    items && items.length > 0 ? (
      <div className="flex flex-col gap-2.5">
        <p className={label}>{title}</p>
        <ul className="flex flex-col gap-2.5">
          {items.map((item, i) => (
            <li key={i} className="flex gap-3 text-[15px] leading-snug">
              {mark === "plus" ? <AddIcon className="mt-0.5 h-4 w-4 shrink-0" /> : <MinusIcon className="mt-0.5 h-4 w-4 shrink-0" />}
              {item}
            </li>
          ))}
        </ul>
      </div>
    ) : null

  return (
    <div key={tab} className="animate-fade-in flex flex-col gap-6 pt-5">
      {tab === "overview" && (
        <>
          {list("STRENGTHS", outfit.strengths, "plus")}
          <div className="border-t border-black/10 dark:border-white/10" />
          {list("WEAKNESSES", outfit.weaknesses, "minus")}
          <StyleNotes outfit={outfit} />
        </>
      )}
      {tab === "weaknesses" && list("WEAKNESSES", outfit.weaknesses, "minus")}
      {tab === "suggestions" && (
        <ol className="flex flex-col gap-3 text-[15px] leading-snug">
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
          {outfit.whenToWear && <p className="text-[15px] leading-relaxed">{outfit.whenToWear}</p>}
          <div className="lg:hidden">
            <WhenFor outfit={outfit} analyzing={analyzing} stacked />
          </div>
        </>
      )}
    </div>
  )
}
