"use client"

import { useState } from "react"
import { useDeviceMutation, useDeviceQuery } from "@/contexts/device"
import { api } from "@/convex/_generated/api"
import { storedSetting, useHydrated } from "@/contexts/storedSetting"

// The small tutorial each page opens with: a card in the corner with two or
// three tips. GOT IT puts away this page's card; DON'T SHOW TUTORIALS puts
// them all away for good, until SETTINGS → TUTORIALS brings them back. Both
// are kept in this browser, so a new device starts with them showing. On the
// closet, with example pieces in it, the card also offers to remove them.

export type TipsPage = "closet" | "outfits" | "builder" | "outfit" | "piece" | "sizing" | "analytics"

// On unless switched off.
export const useTutorials = storedSetting<boolean>("tutorials", true, (stored) => stored !== "false")
// The pages whose card has been put away, comma-separated.
export const useTipsSeen = storedSetting<string>("tipsSeen", "", (stored) => stored ?? "")

const TIPS: Record<TipsPage, string[]> = {
  closet: [
    "EVERY PIECE IS A PHOTO. ADD ITEM (+) ADDS ONE, AND AI WORKS OUT ITS COLORS, MATERIAL AND FIT.",
    "THE FUNNEL FILTERS BY TYPE, AND SORT BY ORDERS THE CLOSET. TAP A PIECE TO SEE EVERYTHING ABOUT IT.",
  ],
  outfits: [
    "YOUR SAVED OUTFITS, EACH WITH ITS PIECES LAID OUT AND RATED FOR COHESION, SILHOUETTE AND STYLE.",
    "NEW OUTFIT (+) OPENS THE BUILDER. COLLECTIONS SORTS THEM BY STYLE, AND + OTHER MAKES ONE OF YOUR OWN.",
  ],
  builder: [
    "PICK A PIECE FOR EACH PART BY MOVING ALONG ITS ROW, OR TAP THE MODEL TO JUMP TO A PART.",
    "A SHIRT, PANTS AND FOOTWEAR ARE NEEDED; THE REST IS UP TO YOU.",
    "SHUFFLE FILLS THE REST AT RANDOM. GUIDED SHUFFLE HAS AI PICK FOR WHERE YOU'RE GOING.",
    "SAVE OUTFIT (✓) LAYS ITS PIECES OUT AND RATES IT.",
  ],
  outfit: [
    "THE RATING AND NOTES ARE MADE BY AI WHEN AN OUTFIT IS SAVED, AND AGAIN WHEN ITS PIECES CHANGE.",
    "WORE IT TODAY KEEPS COUNT OF WHAT YOU WEAR, FOR RECENTLY WORN.",
  ],
  piece: [
    "WHAT AI READ FROM THE PHOTO: ITS COLORS, MATERIAL, AND THE COLORS AND PIECES TO PAIR IT WITH.",
    "THE PENCIL FIXES ANYTHING IT GOT WRONG. BUILD OUTFIT WITH THIS PIECE STARTS AN OUTFIT AROUND IT.",
  ],
  sizing: [
    "FILL IN YOUR STATS ONCE. TAPE MEASUREMENTS ARE OPTIONAL, AND MORE ACCURATE THAN AN ESTIMATE.",
    "ADD CHART (+) READS A PHOTO OR SCREENSHOT OF A BRAND'S SIZE CHART AND PICKS YOUR SIZE.",
  ],
  analytics: [
    "THE RATING IS WORKED OUT FROM YOUR PIECES. RATE MY WARDROBE HAS AI JUDGE THEIR QUALITY, STYLE AND MATERIALS.",
    "WORE IT TODAY ON AN OUTFIT COUNTS ITS PIECES' WEARS. PURCHASE COST ADDS UP EACH PIECE'S PRICE: ADD PRICES FILLS THEM IN.",
  ],
}

// The pages with the phone's bar along the bottom (components/PhoneNav.tsx).
const ABOVE_PHONE_NAV: TipsPage[] = ["closet", "outfits", "analytics", "sizing"]

const EXAMPLES_TIP =
  "PIECES MARKED EXAMPLE ARE HERE TO TRY THINGS WITH. EACH KIND GOES WHEN YOU ADD YOUR OWN: YOUR FIRST SHIRT REPLACES THE EXAMPLE SHIRTS."

const link =
  "text-[10px] tracking-widest text-black/50 transition-colors duration-150 hover:text-black dark:text-white/50 dark:hover:text-white"

export function Tips({ page }: { page: TipsPage }) {
  const hydrated = useHydrated()
  const [tutorials, setTutorials] = useTutorials()
  const [seen, setSeen] = useTipsSeen()
  const seenPages = seen.split(",").filter(Boolean)
  const showing = hydrated && tutorials && !seenPages.includes(page)
  // Only the closet's card asks, and only while it shows.
  const examples = useDeviceQuery(api.examples.exampleCount, showing && page === "closet" ? {} : "skip")
  const removeExamples = useDeviceMutation(api.examples.removeExamplePieces)
  const [confirming, setConfirming] = useState(false)
  const [removing, setRemoving] = useState(false)

  // Not while hydrating: the server can't see what's been put away, and the
  // card would flash up for everyone who already has.
  if (!showing) return null

  const tips = [...TIPS[page], ...(examples ? [EXAMPLES_TIP] : [])]

  async function remove() {
    setRemoving(true)
    try {
      await removeExamples()
    } finally {
      setRemoving(false)
      setConfirming(false)
    }
  }

  return (
    <aside
      aria-label="Tips"
      className={`animate-fade-in-up fixed right-4 z-40 flex w-[340px] max-w-[calc(100vw-2rem)] flex-col gap-4 rounded-2xl border border-black/10 bg-white p-5 shadow-lg dark:border-white/10 dark:bg-neutral-900 ${
        // Over the bar along the bottom on a phone (components/PhoneNav.tsx),
        // on the pages that have it, rather than on top of it.
        ABOVE_PHONE_NAV.includes(page) ? "bottom-[calc(72px+max(10px,calc(env(safe-area-inset-bottom,0px)-14px)))] sm:bottom-4" : "bottom-4"
      }`}
      style={{ animationDelay: "600ms" }}
    >
      <h2 className="text-[11px] tracking-[0.25em]">TIPS</h2>
      <ul className="flex flex-col gap-2.5">
        {tips.map((tip) => (
          <li
            key={tip}
            className="flex gap-2.5 text-[10px] leading-relaxed tracking-widest text-black/60 dark:text-white/60"
          >
            <span aria-hidden className="mt-[5px] h-1 w-1 shrink-0 rounded-full bg-current" />
            <span>{tip}</span>
          </li>
        ))}
      </ul>

      {examples !== undefined && examples > 0 && (
        <div className="flex flex-col gap-2 border-t border-black/10 pt-3 dark:border-white/10">
          {confirming ? (
            <>
              <p className="text-[10px] leading-relaxed tracking-widest text-black/60 dark:text-white/60">
                REMOVE ALL {examples} EXAMPLE PIECE{examples === 1 ? "" : "S"}, AND THE OUTFITS MADE WITH THEM?
              </p>
              <div className="flex gap-4">
                <button
                  type="button"
                  onClick={remove}
                  disabled={removing}
                  className="text-[10px] tracking-widest text-red-500 disabled:opacity-50"
                >
                  {removing ? "REMOVING…" : "REMOVE"}
                </button>
                <button type="button" onClick={() => setConfirming(false)} className={link}>
                  KEEP THEM
                </button>
              </div>
            </>
          ) : (
            <button type="button" onClick={() => setConfirming(true)} className={`self-start ${link}`}>
              REMOVE EXAMPLE PIECES
            </button>
          )}
        </div>
      )}

      <div className="flex items-center justify-between gap-3">
        <button type="button" onClick={() => setTutorials(false)} className={link}>
          DON&apos;T SHOW TUTORIALS
        </button>
        <button
          type="button"
          onClick={() => setSeen([...seenPages, page].join(","))}
          className="rounded-lg bg-black px-4 py-2 text-[10px] tracking-widest text-white dark:bg-neutral-200 dark:text-black"
        >
          GOT IT
        </button>
      </div>
    </aside>
  )
}
