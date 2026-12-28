"use client"

import { useState } from "react"
import { ConvexError } from "convex/values"
import { StarIcon } from "./icons"

// RATE THIS OUTFIT / RATE THIS PIECE on a shared link (app/look/[token],
// app/piece/[token]): one to five stars, which can be changed. Shown at
// once, before the server has them; put back if they don't go through.

const label = "text-[11px] tracking-[0.2em] text-black/50 dark:text-white/50"
const note = "text-[10px] leading-relaxed tracking-widest text-black/50 dark:text-white/50"

export function RateStars({
  noun,
  given,
  rate,
}: {
  noun: "OUTFIT" | "PIECE"
  given: number | null
  rate: (stars: number) => Promise<unknown>
}) {
  const [picked, setPicked] = useState<number | null>(null)
  const [hovered, setHovered] = useState<number | null>(null)
  const [error, setError] = useState<string | null>(null)
  const stars = picked ?? given
  const lit = hovered ?? stars ?? 0

  async function give(count: number) {
    setPicked(count)
    setError(null)
    try {
      await rate(count)
    } catch (caught) {
      if (!(caught instanceof ConvexError)) console.error(caught)
      setPicked(null)
      setError(caught instanceof ConvexError && typeof caught.data === "string" ? caught.data.toUpperCase() : "THAT DIDN'T GO THROUGH. TRY AGAIN")
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <p id="rate-label" className={label}>
        {stars ? "YOUR RATING" : `RATE THIS ${noun}`}
      </p>
      <div role="radiogroup" aria-labelledby="rate-label" className="-ml-[5px] flex" onPointerLeave={() => setHovered(null)}>
        {[1, 2, 3, 4, 5].map((count) => (
          <button
            key={count}
            type="button"
            role="radio"
            aria-checked={stars === count}
            aria-label={count === 1 ? "1 star" : `${count} stars`}
            onClick={() => give(count)}
            onPointerEnter={(event) => event.pointerType === "mouse" && setHovered(count)}
            className="flex h-12 w-[42px] items-center justify-center transition-transform active:scale-90"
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
