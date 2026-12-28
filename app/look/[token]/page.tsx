"use client"

import Link from "next/link"
import { useParams } from "next/navigation"
import { api } from "@/convex/_generated/api"
import { useDeviceMutation, useDeviceQuery } from "@/contexts/device"
import { PieceRow, Viewer, label } from "../../outfits/OutfitParts"
import { RateStars } from "@/components/RateStars"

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
  const rate = useDeviceMutation(api.outfits.rateShared)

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
            <p className="text-[11px] leading-relaxed tracking-[0.08em] text-black/55 dark:text-white/50">Loading...</p>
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
            <h1 className="text-[21px] leading-snug tracking-[0.08em] lg:text-[32px] lg:font-light">{title}</h1>
            {outfit.description && (
              <p className="max-w-[720px] text-[12px] leading-relaxed tracking-[0.06em] text-black/60 dark:text-white/60">{outfit.description}</p>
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
              <RateStars noun="OUTFIT" given={outfit.yourStars} rate={(stars) => rate({ token, stars })} />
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
