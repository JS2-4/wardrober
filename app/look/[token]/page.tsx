"use client"

import { useState } from "react"
import Link from "next/link"
import { useParams } from "next/navigation"
import { ConvexError } from "convex/values"
import { api } from "@/convex/_generated/api"
import { useDeviceMutation, useDeviceQuery } from "@/contexts/device"
import { PieceRow, Viewer, label } from "../../outfits/OutfitParts"
import { StarIcon } from "@/components/icons"

// A shared outfit (SHARE on an outfit's page, convex/outfits.ts), for anyone
// with the link, with no closet of their own needed: its picture, name and
// pieces, read-only, and stars to give it. Not its analysis. Only the
// closet it's from sees the stars. The way in for someone who hasn't seen
// the app: TRY WARDROBER opens it, on a closet of example pieces.

const chip =
  "flex h-9 items-center rounded-full border border-black/20 px-4 text-[11px] tracking-[0.15em] uppercase dark:border-white/25"
const tryIt =
  "flex h-10 items-center justify-center rounded-full bg-black px-5 text-[11px] tracking-[0.2em] text-white transition-opacity hover:opacity-85 dark:bg-white dark:text-black"
const note = "text-[10px] leading-relaxed tracking-widest text-black/50 dark:text-white/50"

export default function SharedOutfitPage() {
  const { token } = useParams<{ token: string }>()
  const outfit = useDeviceQuery(api.outfits.sharedOutfit, { token })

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
            <h1 className="text-[26px] uppercase leading-tight tracking-wide lg:text-[40px] lg:font-light">{title}</h1>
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

          <div className="border-y border-black/10 py-5 lg:max-w-[560px] dark:border-white/10">
            {outfit.yours ? (
              <div className="flex flex-col gap-2">
                <p className={label}>THIS IS YOUR OUTFIT</p>
                <p className={note}>THE PEOPLE YOU SHARE IT WITH CAN GIVE IT STARS HERE. YOU SEE THEM IN ITS SHARE WINDOW.</p>
              </div>
            ) : (
              <Stars token={token} given={outfit.yourStars} />
            )}
          </div>

          <div className="flex flex-col gap-3 lg:max-w-[560px]">
            <h2 className="text-[13px] tracking-[0.15em]">PIECES ({outfit.pieces.length})</h2>
            <ul className="flex flex-col">
              {outfit.pieces.map((piece) => (
                <PieceRow key={piece._id} piece={piece} linked={false} />
              ))}
            </ul>
          </div>

          {/* The way in, for someone who hasn't seen the app. */}
          <div className="flex flex-col items-start gap-3 border-t border-black/10 pt-7 lg:max-w-[900px] dark:border-white/10">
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

// RATE THIS OUTFIT: one to five stars, which can be changed. Shown at once,
// before the server has them; put back if they don't go through.
function Stars({ token, given }: { token: string; given: number | null }) {
  const rate = useDeviceMutation(api.outfits.rateShared)
  const [picked, setPicked] = useState<number | null>(null)
  const [hovered, setHovered] = useState<number | null>(null)
  const [error, setError] = useState<string | null>(null)
  const stars = picked ?? given
  const lit = hovered ?? stars ?? 0

  async function give(count: number) {
    setPicked(count)
    setError(null)
    try {
      await rate({ token, stars: count })
    } catch (caught) {
      if (!(caught instanceof ConvexError)) console.error(caught)
      setPicked(null)
      setError(caught instanceof ConvexError && typeof caught.data === "string" ? caught.data.toUpperCase() : "THAT DIDN'T GO THROUGH. TRY AGAIN")
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <p id="rate-label" className={label}>
        {stars ? "YOUR RATING" : "RATE THIS OUTFIT"}
      </p>
      <div role="radiogroup" aria-labelledby="rate-label" className="-ml-2.5 flex" onPointerLeave={() => setHovered(null)}>
        {[1, 2, 3, 4, 5].map((count) => (
          <button
            key={count}
            type="button"
            role="radio"
            aria-checked={stars === count}
            aria-label={count === 1 ? "1 star" : `${count} stars`}
            onClick={() => give(count)}
            onPointerEnter={(event) => event.pointerType === "mouse" && setHovered(count)}
            className="flex h-12 w-12 items-center justify-center transition-transform active:scale-90"
          >
            <StarIcon
              filled={count <= lit}
              className={`h-8 w-8 transition-colors ${count <= lit ? "text-black dark:text-white" : "text-black/30 dark:text-white/30"}`}
            />
          </button>
        ))}
      </div>
      <p className={note} aria-live="polite">
        {stars
          ? `THANKS. YOU GAVE IT ${stars} ${stars === 1 ? "STAR" : "STARS"}. TAP ANOTHER TO CHANGE IT. ONLY WHOEVER SHARED IT SEES THE STARS.`
          : "ONLY WHOEVER SHARED IT SEES THE STARS."}
      </p>
      {error && (
        <p role="alert" className="text-[10px] tracking-widest text-red-500">
          {error}
        </p>
      )}
    </div>
  )
}
