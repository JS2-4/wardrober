"use client"

import { useRef, useState } from "react"
import { api } from "@/convex/_generated/api"
import type { Id } from "@/convex/_generated/dataModel"
import { useDeviceQuery } from "@/contexts/device"
import { FlatLay } from "@/components/FlatLay"
import { FeedIcon } from "@/components/icons"
import { Sheet } from "@/components/Sheet"
import { PieceRow, type PieceView } from "../outfits/OutfitParts"
import { dayTitle } from "../outfits/days"
import { ShareWorn } from "../outfits/ShareWorn"
import { titleOf } from "../outfits/useOutfits"
import { TagPills } from "./Post"
import { quietButton, softButton } from "./parts"
import type { Posting } from "./postAsked"

// A day on a profile's calendar, laid out as an outfit's post is: its name,
// its tags, its pictures and its pieces. The pictures are the outfit and the
// selfie taken in it, if there is one: on your own calendar, or one that shows
// them (SHOW MY FIT PICTURES). Otherwise nobody else is told there is one
// (convex/profiles.ts calendar). On your own, each has a switch for whether
// it's shared, and, if it isn't on your profile yet, a way to post it. The
// feed's week opens the same (app/feed/YourWeek.tsx).

export type OutfitWorn = {
  _id: Id<"outfits">
  name?: string | null
  tags?: string[]
  pieces: PieceView[]
  pictureUrl?: string | null
  selfieUrl?: string | null
  shared?: boolean
}

export function DayLook({
  day,
  outfits,
  onClose,
  onEdit,
  onPost,
}: {
  day: string
  outfits: OutfitWorn[]
  onClose: () => void
  onEdit?: () => void
  onPost?: (posting: Posting) => void
}) {
  const posted = useDeviceQuery(api.posts.posted, onPost ? {} : "skip")
  return (
    <Sheet title={dayTitle(day)} onClose={onClose} width="sm:w-[520px]">
      {(close) => (
        <div className="flex flex-col gap-10 pb-1">
          {outfits.map((outfit) => {
            const name = titleOf(outfit)
            return (
              <section key={outfit._id} className="flex flex-col gap-5">
                <div className="flex flex-col gap-2.5">
                  <h3 className="text-[18px] leading-snug tracking-[0.1em]">{name}</h3>
                  <p className="text-[11px] tracking-[0.15em] text-black/55 dark:text-white/55">OUTFIT</p>
                  <TagPills tags={outfit.tags ?? []} />
                </div>
                <Pictures name={name} pieces={outfit.pieces} picture={outfit.pictureUrl} selfieUrl={outfit.selfieUrl ?? null} own={onEdit !== undefined} />
                {onEdit && <ShareWorn outfitId={outfit._id} name={name} day={day} shared={outfit.shared} />}
                {onPost && posted && !posted.includes(outfit._id) && outfit.pieces.some((piece) => piece.frontImageUrl) && (
                  <button
                    type="button"
                    onClick={() => {
                      close()
                      onPost({ first: "OUTFITS", pick: outfit._id, day })
                    }}
                    className={`${softButton} rise-in h-11! gap-2.5`}
                  >
                    <FeedIcon className="h-[18px] w-[18px]" />
                    POST THIS OUTFIT
                  </button>
                )}
                <ul className="w-full">
                  {outfit.pieces.map((piece) => (
                    <PieceRow key={piece._id} piece={piece} linked={false} />
                  ))}
                </ul>
              </section>
            )
          })}
          {onEdit && (
            <button type="button" onClick={onEdit} className={`${quietButton} -mt-4`}>
              EDIT THIS DAY
            </button>
          )}
        </div>
      )}
    </Sheet>
  )
}

/** The outfit laid flat, then its selfie if there is one, swiped between. */
function Pictures({
  name,
  pieces,
  picture,
  selfieUrl,
  own,
}: {
  name: string
  pieces: PieceView[]
  picture?: string | null
  selfieUrl: string | null
  own: boolean
}) {
  const strip = useRef<HTMLDivElement>(null)
  const [slide, setSlide] = useState(0)
  const slides = ["The outfit", ...(selfieUrl ? [own ? "Your selfie" : "Their selfie"] : [])]
  return (
    <div className="flex flex-col items-center gap-4">
      <div
        ref={strip}
        onScroll={(event) => setSlide(Math.round(event.currentTarget.scrollLeft / Math.max(1, event.currentTarget.clientWidth)))}
        className="tile-spotlight no-scrollbar flex aspect-[4/5] w-full snap-x snap-mandatory overflow-x-auto overflow-y-hidden rounded-2xl bg-black/[0.02] dark:bg-white/[0.02]"
      >
        <div className="relative flex h-full w-full shrink-0 snap-center items-center justify-center">
          {pieces.some((piece) => piece.frontImageUrl) ? (
            <div className="absolute inset-[5%]">
              <FlatLay pieces={pieces} picture={picture} label={`The pieces of ${name}, laid out`} />
            </div>
          ) : (
            <span className="text-xs tracking-widest text-black/55 dark:text-white/50">NO PHOTOS YET</span>
          )}
        </div>
        {selfieUrl && <img src={selfieUrl} alt={`${own ? "Your" : "Their"} selfie in ${name}`} className="h-full w-full shrink-0 snap-center object-cover" />}
      </div>
      {slides.length > 1 && (
        <div className="flex items-center gap-1.5" role="tablist" aria-label="Pictures">
          {slides.map((label, i) => (
            <button
              key={label}
              type="button"
              role="tab"
              aria-selected={slide === i}
              aria-label={label}
              onClick={() => strip.current?.scrollTo({ left: i * strip.current.clientWidth, behavior: "smooth" })}
              className="py-2"
            >
              <span
                className={`block h-[3px] rounded-full transition-all duration-300 ${slide === i ? "w-7 bg-black dark:bg-white" : "w-5 bg-black/20 dark:bg-white/25"}`}
              />
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
