"use client"

import { useState } from "react"
import Link from "next/link"
import { useParams } from "next/navigation"
import { api } from "@/convex/_generated/api"
import { useDeviceMutation, useDeviceQuery } from "@/contexts/device"
import { RateStars } from "@/components/RateStars"
import { categoryDisplayName, getImageScale } from "../../closetCatalog"

// A shared piece (SHARE on a piece's page, convex/pieceShare.ts), for anyone
// with the link, with no closet of their own needed, laid out as a shared
// outfit is (app/look/[token]): its photos, name, brand and type, and what
// it cost if the closet chose to show that, read-only, and stars to give it.
// Only the closet it's from sees the stars. TRY WARDROBER opens the app, on
// a closet of example pieces.

const label = "text-[11px] tracking-[0.2em] text-black/50 dark:text-white/50"
const tryIt =
  "flex h-10 items-center justify-center rounded-full bg-black px-5 text-[11px] tracking-[0.2em] text-white transition-opacity hover:opacity-85 dark:bg-white dark:text-black"
const note = "text-[10px] leading-relaxed tracking-widest text-black/50 dark:text-white/50"
const pill = "rounded-full border px-3.5 py-1.5 text-[10px] tracking-[0.2em] transition-colors duration-150"

export default function SharedPiecePage() {
  const { token } = useParams<{ token: string }>()
  const piece = useDeviceQuery(api.pieceShare.sharedPiece, { token })
  const rate = useDeviceMutation(api.pieceShare.ratePiece)
  // FRONT or BACK, when it has both; the one it shows first otherwise.
  const [side, setSide] = useState<"front" | "back" | null>(null)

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

  if (piece === undefined || piece === null) {
    return (
      <main className="flex min-h-dvh flex-col bg-white text-black dark:bg-neutral-950 dark:text-white">
        {header}
        <div className="flex flex-1 flex-col items-center justify-center gap-4 px-6 text-center">
          {piece === undefined ? (
            <p className="text-[11px] leading-relaxed tracking-[0.08em] text-black/55 dark:text-white/50">Loading...</p>
          ) : (
            <>
              <p className="text-xs tracking-[0.3em] text-black/60 dark:text-white/60">THIS PIECE ISN&apos;T SHARED ANY MORE</p>
              <p className="max-w-sm text-[11px] leading-relaxed tracking-widest text-black/40 dark:text-white/40">
                WHOEVER SHARED IT HAS STOPPED SHARING IT, OR DELETED IT.
              </p>
            </>
          )}
        </div>
      </main>
    )
  }

  const title = piece.name ?? piece.code
  const both = !!piece.frontImageUrl && !!piece.backImageUrl
  const showing = side ?? (piece.backFirst && piece.backImageUrl ? "back" : "front")
  const photo = showing === "back" ? piece.backImageUrl : piece.frontImageUrl
  const kind = [categoryDisplayName(piece.category), piece.subcategory].filter(Boolean).join(" · ")

  return (
    <main className="relative flex h-dvh flex-col overflow-hidden bg-white text-black dark:bg-neutral-950 dark:text-white">
      {header}

      <div className="no-scrollbar flex flex-1 flex-col overflow-y-auto lg:flex-row lg:overflow-hidden">
        {/* The photo, front or back, in a card like the piece's own page. */}
        <section className="flex shrink-0 flex-col items-center gap-4 px-5 pb-6 lg:no-scrollbar lg:w-[44%] lg:justify-center lg:overflow-y-auto lg:border-r lg:border-black/10 lg:px-10 lg:py-8 dark:lg:border-white/10">
          <div className="animate-fade-in relative flex aspect-square w-full max-w-[460px] items-center justify-center overflow-hidden rounded-2xl border border-black/10 bg-black/[0.02] p-[11%] dark:border-white/10 dark:bg-white/[0.03]">
            {photo ? (
              <img
                key={showing}
                src={photo}
                alt={`${title}${showing === "back" ? " (back)" : ""}`}
                className="animate-fade-in h-full w-full object-contain"
                style={{ transform: `scale(${getImageScale(piece.category, piece.subcategory ?? undefined)})${piece.needsFlip && showing === "front" ? " scaleX(-1)" : ""}` }}
              />
            ) : (
              <span className="text-[11px] tracking-widest text-black/30 dark:text-white/30">{categoryDisplayName(piece.category)}</span>
            )}
          </div>
          {both && (
            <div role="radiogroup" aria-label="Photo" className="flex gap-2">
              {(["front", "back"] as const).map((which) => (
                <button
                  key={which}
                  type="button"
                  role="radio"
                  aria-checked={showing === which}
                  onClick={() => setSide(which)}
                  className={`${pill} ${
                    showing === which
                      ? "border-black bg-black text-white dark:border-neutral-200 dark:bg-neutral-200 dark:text-black"
                      : "border-black/15 text-black/55 hover:text-black dark:border-white/15 dark:text-white/55 dark:hover:text-white"
                  }`}
                >
                  {which.toUpperCase()}
                </button>
              ))}
            </div>
          )}
        </section>

        <section className="flex flex-col gap-7 px-5 pb-16 lg:no-scrollbar lg:flex-1 lg:overflow-y-auto lg:px-14 lg:pt-10 lg:pb-14">
          <div className="animate-fade-in-up flex flex-col gap-3 lg:max-w-[900px]">
            <p className={label}>SHARED PIECE</p>
            <h1 className="text-[21px] leading-snug tracking-[0.08em] lg:text-[32px] lg:font-light">{title}</h1>
            <p className="text-[12px] tracking-[0.15em] text-black/55 uppercase dark:text-white/55">
              {piece.brand ? `${piece.brand} · ` : ""}
              {kind}
            </p>
            {piece.price && (
              <div className="mt-2 flex flex-col gap-1">
                <p className={label}>PRICE</p>
                <p className="text-[22px] tabular-nums lg:text-[26px]">{piece.price}</p>
              </div>
            )}
          </div>

          <div className="border-y border-black/10 py-5 lg:max-w-[560px] dark:border-white/10">
            {piece.yours ? (
              <div className="flex flex-col gap-2">
                <p className={label}>THIS IS YOUR PIECE</p>
                <p className={note}>THE PEOPLE YOU SHARE IT WITH CAN GIVE IT STARS HERE. YOU SEE THEM IN ITS SHARE WINDOW.</p>
              </div>
            ) : (
              <RateStars noun="PIECE" given={piece.yourStars} rate={(stars) => rate({ token, stars })} />
            )}
          </div>

          {/* The way in, for someone who hasn't seen the app. */}
          <div className="flex flex-col items-start gap-3 lg:max-w-[900px]">
            <p className={note}>MADE WITH WARDROBER, A CLOSET YOU CAN SEE ALL AT ONCE. TRY IT ON A DEMO CLOSET, NO SIGN-UP.</p>
            <Link href="/" className={tryIt}>
              TRY WARDROBER
            </Link>
          </div>
        </section>
      </div>
    </main>
  )
}
