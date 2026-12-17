"use client"

import { useState } from "react"
import Link from "next/link"
import { useParams } from "next/navigation"
import { useQuery } from "convex/react"
import { api } from "@/convex/_generated/api"
import { PieceRow, ScoreCards, StyleNotes, TabBody, Tabs, Viewer, WhenFor, label, ratingText, type Tab } from "../../outfits/OutfitParts"
import { CheckIcon } from "@/components/icons"

// A shared outfit (SHARE on an outfit's page, convex/outfits.ts): what its
// own page shows, read-only, for anyone with the link, with no closet of
// their own needed. The way in for someone who hasn't seen the app: TRY
// WARDROBER opens it, on a closet of example pieces to try it with.

const chip =
  "flex h-9 items-center rounded-full border border-black/20 px-4 text-[11px] tracking-[0.15em] uppercase dark:border-white/25"
const tryIt =
  "flex h-10 items-center justify-center rounded-full bg-black px-5 text-[11px] tracking-[0.2em] text-white transition-opacity hover:opacity-85 dark:bg-white dark:text-black"

export default function SharedOutfitPage() {
  const { token } = useParams<{ token: string }>()
  const outfit = useQuery(api.outfits.sharedOutfit, { token })
  const [phoneTab, setPhoneTab] = useState<Tab>("overview")
  const [wideTab, setWideTab] = useState<Tab>("weaknesses")

  const header = (
    <header className="flex shrink-0 items-center justify-between px-5 py-3 lg:border-b lg:border-black/10 lg:px-6 dark:lg:border-white/10">
      <Link href="/" className="text-xs tracking-[0.3em]">
        WARDROBER
      </Link>
      <Link href="/" className={tryIt}>
        TRY WARDROBER
      </Link>
    </header>
  )

  if (outfit === undefined || outfit === null) {
    return (
      <main className="flex min-h-dvh flex-col bg-white text-black dark:bg-neutral-950 dark:text-white">
        {header}
        <div className="flex flex-1 flex-col items-center justify-center gap-4 px-6 text-center">
          {outfit === undefined ? (
            <p className="text-sm text-black/40 dark:text-white/40">Loading...</p>
          ) : (
            <>
              <p className="text-xs tracking-[0.3em] text-black/60 dark:text-white/60">THIS OUTFIT ISN&apos;T SHARED ANY MORE</p>
              <p className="max-w-sm text-[11px] leading-relaxed tracking-widest text-black/40 dark:text-white/40">
                WHOEVER SHARED IT HAS STOPPED SHARING IT, OR DELETED IT.
              </p>
            </>
          )}
        </div>
      </main>
    )
  }

  const title = outfit.name ?? outfit.pieces.map((piece) => piece.code).join(" · ")

  return (
    <main className="relative flex h-dvh flex-col overflow-hidden bg-white text-black dark:bg-neutral-950 dark:text-white">
      {header}

      <div className="no-scrollbar flex flex-1 flex-col overflow-y-auto lg:flex-row lg:overflow-hidden">
        <section className="flex shrink-0 flex-col items-center px-5 pb-6 lg:no-scrollbar lg:w-[44%] lg:justify-center lg:overflow-y-auto lg:border-r lg:border-black/10 lg:px-10 lg:py-8 dark:lg:border-white/10">
          <Viewer outfit={outfit} title={title} linked={false} />
        </section>

        <section className="flex flex-col gap-7 px-5 pb-16 lg:no-scrollbar lg:flex-1 lg:overflow-y-auto lg:px-14 lg:pt-10 lg:pb-14">
          <div className="animate-fade-in-up flex flex-col gap-3 lg:max-w-[900px]">
            <p className={label}>SHARED OUTFIT</p>
            <h1 className="text-[26px] leading-tight tracking-wide lg:text-[40px] lg:font-light">{title}</h1>
            {outfit.description && (
              <p className="max-w-[720px] text-[15px] leading-relaxed text-black/60 dark:text-white/60">{outfit.description}</p>
            )}
            {outfit.tags && outfit.tags.length > 0 && (
              <div className="flex flex-wrap items-center gap-2">
                {outfit.tags.map((tag) => (
                  <span key={tag} className={chip}>
                    {tag}
                  </span>
                ))}
              </div>
            )}
          </div>

          <div className="hidden lg:block lg:max-w-[900px]">
            <WhenFor outfit={outfit} analyzing={false} />
          </div>

          <div className="hidden gap-10 lg:grid lg:max-w-[900px] lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
            <div className="flex flex-col gap-3">
              <h2 className="text-[13px] tracking-[0.15em]">PIECES ({outfit.pieces.length})</h2>
              <ul className="flex flex-col">
                {outfit.pieces.map((piece) => (
                  <PieceRow key={piece._id} piece={piece} linked={false} />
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

          {/* A phone has the pieces here, under the picture's own row. */}
          <div className="flex flex-col gap-3 lg:hidden">
            <h2 className="text-[13px] tracking-[0.15em]">PIECES ({outfit.pieces.length})</h2>
            <ul className="flex flex-col">
              {outfit.pieces.map((piece) => (
                <PieceRow key={piece._id} piece={piece} linked={false} />
              ))}
            </ul>
          </div>

          {outfit.rating !== undefined && (
            <div className="flex flex-col gap-5 border-t border-black/10 pt-7 lg:max-w-[900px] dark:border-white/10">
              <div className="flex items-baseline justify-between gap-4">
                <h2 className="text-[13px] tracking-[0.15em] text-black/70 dark:text-white/70">OUTFIT ANALYSIS</h2>
                {outfit.kind && <span className="text-[11px] tracking-[0.2em] text-black/50 uppercase dark:text-white/50">{outfit.kind}</span>}
              </div>
              <p className="flex items-baseline gap-2">
                <span className="text-[44px] leading-none font-light">{ratingText(outfit.rating)}</span>
                <span className="text-[17px] text-black/50 dark:text-white/50">/ 10</span>
              </p>
              {outfit.scores && <ScoreCards scores={outfit.scores} />}
              {outfit.analyzedAt !== undefined && (
                <>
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
                    <TabBody tab={phoneTab} outfit={outfit} analyzing={false} />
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
                    <TabBody tab={wideTab} outfit={outfit} analyzing={false} />
                  </div>
                </>
              )}
            </div>
          )}

          {/* The way in, for someone who hasn't seen the app. */}
          <div className="flex flex-col items-start gap-3 border-t border-black/10 pt-7 lg:max-w-[900px] dark:border-white/10">
            <p className="text-[10px] leading-relaxed tracking-widest text-black/50 dark:text-white/50">
              MADE WITH WARDROBER, A CLOSET YOU CAN SEE ALL AT ONCE. TRY IT ON A DEMO CLOSET, NO SIGN-UP.
            </p>
            <Link href="/" className={tryIt}>
              TRY WARDROBER
            </Link>
          </div>
        </section>
      </div>
    </main>
  )
}
