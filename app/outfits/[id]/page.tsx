"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import { useParams, useRouter } from "next/navigation"
import { useDeviceMutation, useDeviceQuery } from "@/contexts/device"
import { LOOK_BLEND } from "@/components/OutfitModel"
import { useToday, wornWhen } from "../wear"
import { api } from "@/convex/_generated/api"
import { Id } from "@/convex/_generated/dataModel"
import { Tips } from "@/components/Tips"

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

// "7.3", or "7" for a whole number (every rating from before the three
// scores is one).
function ratingText(rating: number): string {
  return Number.isInteger(rating) ? String(rating) : rating.toFixed(1)
}

type Tab = "strengths" | "suggestions" | "whenToWear"

const tabs: { key: Tab; label: string }[] = [
  { key: "strengths", label: "STRENGTHS & WEAKNESSES" },
  { key: "suggestions", label: "SUGGESTIONS" },
  { key: "whenToWear", label: "WHEN TO WEAR" },
]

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
  const today = useToday()
  const [settingWorn, setSettingWorn] = useState(false)
  const [askedToAnalyze, setAskedToAnalyze] = useState(false)
  const [askedForLook, setAskedForLook] = useState(false)
  const [activeTab, setActiveTab] = useState<Tab>("strengths")

  // ESC leaves the page, same destination as the × button. Placed above
  // the early returns below (rather than after) since hooks can't be
  // called conditionally — this one doesn't depend on `outfit` anyway.
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        router.push("/outfits")
      }
    }
    document.addEventListener("keydown", handleKeyDown)
    return () => document.removeEventListener("keydown", handleKeyDown)
  }, [router])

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

  if (outfit === undefined) {
    return (
      <main className="min-h-screen bg-white text-black dark:bg-neutral-950 dark:text-white">
        <p className="p-8 text-sm text-black/40 dark:text-white/40">Loading...</p>
      </main>
    )
  }

  if (outfit === null) {
    return (
      <main className="min-h-screen bg-white text-black dark:bg-neutral-950 dark:text-white">
        <p className="p-8 text-sm text-black/40 dark:text-white/40">Outfit not found.</p>
      </main>
    )
  }

  const analyzing = askedToAnalyze || outfit.analyzing
  const wornToday = today > 0 && outfit.lastWornAt !== undefined && outfit.lastWornAt >= today
  const makingLook = askedForLook || outfit.lookMaking
  const title = outfit.name ?? outfit.pieces.map((piece) => piece.code).join(" · ")

  return (
    <main className="flex h-screen flex-col overflow-hidden bg-white text-black dark:bg-neutral-950 dark:text-white">
      <header className="flex items-center justify-between border-b border-black/10 px-8 py-4 dark:border-white/10">
        <Link
          href="/outfits"
          aria-label="Close"
          className="text-3xl leading-none text-black/70 hover:text-black dark:text-white/70 dark:hover:text-white"
        >
          ×
        </Link>
      </header>

      <div className="flex flex-1 flex-col overflow-hidden md:flex-row">
        {/* Images — scrolls independently, scrollbar hidden */}
        <div className="no-scrollbar overflow-y-auto md:w-1/2">
          <div className="flex min-h-full flex-col items-center gap-6 p-12">
            {/* The outfit's picture, the builder's model wearing it (convex/look.ts),
                above the pieces it's made from. */}
            <div className="animate-fade-in-up flex w-full max-w-xl flex-col items-center gap-3">
              {/* The stage: dark in both themes, as the picture is drawn in
                  light on dark and blends into what's behind it (LOOK_BLEND).
                  The fade-in makes this its own layer, so the colour has to be
                  here. In the dark it's the page's own, so it doesn't show. */}
              <div className="relative flex aspect-[3/4] w-full items-center justify-center overflow-hidden rounded-2xl bg-neutral-950">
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
              <div className="flex items-center gap-4">
                <p className="text-xs tracking-widest text-black/40 dark:text-white/40">LOOK</p>
                <button
                  type="button"
                  onClick={handleLook}
                  disabled={makingLook}
                  className="text-[10px] tracking-[0.2em] text-black/50 transition-colors hover:text-black disabled:opacity-50 dark:text-white/50 dark:hover:text-white"
                >
                  {makingLook
                    ? "GENERATING..."
                    : outfit.lookError
                      ? "TRY AGAIN"
                      : outfit.lookImageUrl
                        ? "REGENERATE"
                        : "GENERATE LOOK"}
                </button>
              </div>
              {outfit.lookError && !makingLook && (
                <p role="alert" className="max-w-sm text-center text-[11px] leading-relaxed text-black/50 dark:text-white/50">
                  {outfit.lookError}
                </p>
              )}
            </div>

            {outfit.pieces.map((piece, index) => (
              <div
                key={piece._id}
                className="animate-fade-in-up flex w-full max-w-xl flex-col items-center gap-3"
                style={{ animationDelay: `${(index + 1) * 80}ms` }}
              >
                <div className="flex aspect-[4/5] w-full items-center justify-center overflow-hidden">
                  {piece.frontImageUrl ? (
                    <img
                      src={piece.frontImageUrl}
                      alt={piece.name ?? piece.code}
                      className="h-full w-full object-contain"
                    />
                  ) : (
                    <span className="text-xs text-black/20 dark:text-white/20">
                      {categoryDisplayName(piece.category)}
                    </span>
                  )}
                </div>
                <p className="text-xs tracking-widest text-black/40 dark:text-white/40">
                  {categoryDisplayName(piece.category)}
                </p>
              </div>
            ))}
          </div>
        </div>

        {/* Info panel — stays put */}
        <div className="no-scrollbar flex flex-1 flex-col justify-start gap-6 overflow-y-auto px-8 pt-14 pb-14 md:pt-28">
          <div>
            <p className="text-xs tracking-widest text-black/40 dark:text-white/40">OUTFIT</p>
            <div className="mt-1 flex items-start justify-between gap-4">
              <h1 className="text-2xl tracking-wide">{title}</h1>
              {/* The bookmark: FAVORITES on the outfits page. */}
              <button
                type="button"
                onClick={() => toggleFavorite({ id }).catch((error) => console.error(error))}
                aria-label={outfit.favorite ? "Remove from favorites" : "Add to favorites"}
                aria-pressed={outfit.favorite === true}
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-black/15 transition-colors hover:border-black/40 dark:border-white/15 dark:hover:border-white/40"
              >
                <svg viewBox="0 0 24 24" fill={outfit.favorite ? "currentColor" : "none"} stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" aria-hidden className="h-[18px] w-[18px]">
                  <path d="M6.5 3.5h11v17L12 16.2l-5.5 4.3v-17z" />
                </svg>
              </button>
            </div>
            {outfit.description && (
              <p className="mt-2 text-sm text-black/60 dark:text-white/60">
                {outfit.description}
              </p>
            )}

            {/* WORE IT TODAY: RECENTLY WORN on the outfits page, and a wear
                for each piece. Pressed again the same day, it takes it back. */}
            <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-2">
              <button
                type="button"
                onClick={handleWorn}
                disabled={today === 0 || settingWorn}
                aria-pressed={wornToday}
                className={`flex h-9 items-center gap-2 rounded-full border px-4 text-[10px] tracking-[0.2em] transition-colors disabled:opacity-50 ${
                  wornToday
                    ? "border-black bg-black text-white dark:border-white dark:bg-white dark:text-black"
                    : "border-black/20 hover:border-black/50 dark:border-white/25 dark:hover:border-white/60"
                }`}
              >
                {wornToday && (
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden className="h-3.5 w-3.5">
                    <path d="M5 12l5 5L20 7" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                )}
                {wornToday ? "WORN TODAY" : "WORE IT TODAY"}
              </button>
              {outfit.lastWornAt !== undefined && today > 0 && (
                <p className="text-[10px] tracking-[0.2em] text-black/45 dark:text-white/45">
                  {(outfit.timesWorn ?? 0) === 1 ? "WORN ONCE" : `WORN ${outfit.timesWorn ?? 0} TIMES`}
                  {wornToday ? "" : ` · LAST ${wornWhen(outfit.lastWornAt, today)}`}
                </p>
              )}
            </div>
          </div>

          <div className="flex flex-col gap-2 text-xs tracking-widest">
            <div className="flex justify-between border-b border-black/10 py-2 dark:border-white/10">
              <span className="text-black/40 dark:text-white/40">KIND</span>
              <span className="uppercase">{outfit.kind ?? (analyzing ? "Analyzing..." : "Not analyzed yet")}</span>
            </div>
            <div className="flex justify-between border-b border-black/10 py-2 dark:border-white/10">
              <span className="text-black/40 dark:text-white/40">RATING</span>
              <span>
                {outfit.rating !== undefined
                  ? `${ratingText(outfit.rating)}/10`
                  : analyzing
                    ? "Analyzing..."
                    : "Not analyzed yet"}
              </span>
            </div>
          </div>

          {/* The three scores the rating is the average of, each with why. */}
          {outfit.scores ? (
            <div className="flex flex-col gap-5">
              {SCORES.map(({ key, label }) => {
                const score = outfit.scores![key]
                return (
                  <div key={key} className="flex flex-col gap-2">
                    <div className="flex items-baseline justify-between text-xs tracking-widest">
                      <span className="text-black/40 dark:text-white/40">{label}</span>
                      <span>{score}/10</span>
                    </div>
                    <div
                      role="meter"
                      aria-label={label}
                      aria-valuemin={1}
                      aria-valuemax={10}
                      aria-valuenow={score}
                      className="h-[3px] overflow-hidden rounded-full bg-black/10 dark:bg-white/10"
                    >
                      <div className="h-full rounded-full bg-black dark:bg-white" style={{ width: `${score * 10}%` }} />
                    </div>
                    {outfit.scoreNotes && (
                      <p className="text-sm text-black/60 dark:text-white/60">{outfit.scoreNotes[key]}</p>
                    )}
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
            <div className="flex flex-col gap-4">
              <div className="flex gap-6 border-b border-black/10 pb-3 dark:border-white/10">
                {tabs.map((tab) => (
                  <button
                    key={tab.key}
                    onClick={() => setActiveTab(tab.key)}
                    className={`relative pb-1 text-xs tracking-widest transition-colors duration-200 ${
                      activeTab === tab.key
                        ? "text-black dark:text-white"
                        : "text-black/30 hover:text-black/60 dark:text-white/30 dark:hover:text-white/60"
                    }`}
                  >
                    {tab.label}
                    <span
                      className={`absolute inset-x-0 -bottom-0.5 h-px origin-center bg-black transition-transform duration-300 dark:bg-white ${
                        activeTab === tab.key ? "scale-x-100" : "scale-x-0"
                      }`}
                    />
                  </button>
                ))}
              </div>

              <div key={activeTab} className="animate-fade-in">
                {activeTab === "strengths" && (
                  <div className="flex flex-col gap-4 text-sm">
                    <div>
                      <p className="text-xs tracking-widest text-black/40 dark:text-white/40">
                        STRENGTHS
                      </p>
                      <ul className="mt-2 flex flex-col gap-1">
                        {outfit.strengths?.map((strength, i) => (
                          <li key={i}>+ {strength}</li>
                        ))}
                      </ul>
                    </div>
                    <div>
                      <p className="text-xs tracking-widest text-black/40 dark:text-white/40">
                        WEAKNESSES
                      </p>
                      <ul className="mt-2 flex flex-col gap-1">
                        {outfit.weaknesses?.map((weakness, i) => (
                          <li key={i}>− {weakness}</li>
                        ))}
                      </ul>
                    </div>
                  </div>
                )}

                {activeTab === "suggestions" && (
                  <ul className="flex flex-col gap-2 text-sm">
                    {outfit.suggestions?.map((suggestion, i) => (
                      <li key={i}>
                        {i + 1}. {suggestion}
                      </li>
                    ))}
                  </ul>
                )}

                {activeTab === "whenToWear" && <p className="text-sm">{outfit.whenToWear}</p>}
              </div>

              {/* Rates it again: after the pieces' photos change, or to get
                  the three scores on an outfit rated before them. */}
              <button
                type="button"
                onClick={handleAnalyze}
                disabled={analyzing}
                className="self-start text-[10px] tracking-[0.2em] text-black/50 transition-colors hover:text-black disabled:opacity-50 dark:text-white/50 dark:hover:text-white"
              >
                {analyzing ? "RE-ANALYZING..." : "RE-ANALYZE"}
              </button>
            </div>
          ) : (
            // Saving an outfit rates it straight away, so this mostly says
            // that's under way; it's a button for when that didn't work out.
            <button
              onClick={handleAnalyze}
              disabled={analyzing}
              className="self-start rounded-lg bg-black px-4 py-2 text-xs tracking-widest text-white transition-transform duration-150 hover:scale-105 active:scale-95 disabled:opacity-50 disabled:hover:scale-100 dark:bg-neutral-200 dark:text-black"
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
      </div>
      {/* This page's small tutorial (components/Tips.tsx). */}
      <Tips page="outfit" />
    </main>
  )
}