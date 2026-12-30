"use client"

import { useState } from "react"
import { useDeviceMutation, useDeviceQuery } from "@/contexts/device"
import { api } from "@/convex/_generated/api"
import { storedSetting, useHydrated } from "@/contexts/storedSetting"
import { useAiOff } from "./AiPermission"

// The small tutorial each page opens with: a card in the corner with a tip,
// or a few, in capitals. GOT IT puts away this page's card; DON'T SHOW
// TUTORIALS puts them all away for good, until SETTINGS → TUTORIALS brings
// them back. Both are kept in this browser, so a new device starts with them
// showing. On the closet, with example pieces in it, the card also offers to
// remove them.

export type TipsPage = "closet" | "outfits" | "builder" | "outfit" | "piece" | "sizing" | "analytics" | "feed"

// On unless switched off.
export const useTutorials = storedSetting<boolean>("tutorials", true, (stored) => stored !== "false")
// The pages whose card has been put away, comma-separated.
export const useTipsSeen = storedSetting<string>("tipsSeen", "", (stored) => stored ?? "")

const TIPS: Record<TipsPage, string[]> = {
  closet: ["Add your first piece to start your closet."],
  outfits: ["Pick a top, bottoms, and shoes to build a look."],
  builder: [
    "Pick a piece for each part by moving along its row, or tap the model to jump to a part.",
    "A shirt, pants and footwear are needed; the rest is up to you.",
    "SHUFFLE fills the rest at random. GUIDED SHUFFLE has AI pick for where you're going.",
    "SAVE OUTFIT (✓) lays its pieces out and rates it.",
  ],
  outfit: [
    "The rating and notes are made by AI when an outfit is saved, and again when its pieces change.",
    "WORE IT TODAY keeps count of what you wear, for RECENTLY WORN.",
    "Swipe through its pieces at the top, and double-tap one to open it.",
  ],
  piece: [
    "What AI read from the photo: its colors, material, and the colors and pieces to pair it with.",
    "EDIT fixes anything it got wrong. BUILD OUTFIT starts an outfit around it.",
  ],
  sizing: ["Add a size chart to compare it with your measurements."],
  feed: ["Follow friends to see the looks they share."],
  analytics: [
    "The rating is worked out from your pieces. RATE MY WARDROBE has AI judge their quality, style and materials.",
    "WORE IT TODAY on an outfit counts its pieces' wears. PURCHASE COST adds up each piece's price: ADD PRICES fills them in.",
  ],
}

// The ones that say something else with AI off (useAiOff).
const WITHOUT_AI: Partial<Record<TipsPage, string[]>> = {
  builder: [...TIPS.builder.slice(0, 3), "SAVE OUTFIT (✓) lays its pieces out."],
  outfit: TIPS.outfit.slice(1),
  analytics: ["BALANCE is worked out from your pieces. The other ratings use AI, which is off.", ...TIPS.analytics.slice(1)],
}

// The pages with the phone's bar along the bottom (components/PhoneNav.tsx).
// And a piece's, with BUILD OUTFIT there.
const ABOVE_PHONE_NAV: TipsPage[] = ["closet", "outfits", "analytics", "sizing", "feed", "piece"]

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
  const aiOff = useAiOff()
  const [confirming, setConfirming] = useState(false)
  const [removing, setRemoving] = useState(false)

  // Not while hydrating: the server can't see what's been put away, and the
  // card would flash up for everyone who already has.
  if (!showing || (page in WITHOUT_AI && aiOff === undefined)) return null

  const tips = (aiOff && WITHOUT_AI[page]) || TIPS[page]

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
            className="flex gap-2.5 text-[11px] leading-relaxed tracking-[0.1em] text-black/65 dark:text-white/65"
          >
            {tips.length > 1 && <span aria-hidden className="mt-[7px] h-1 w-1 shrink-0 rounded-full bg-current" />}
            <span className="text-pretty">{tip}</span>
          </li>
        ))}
      </ul>

      {examples !== undefined && examples > 0 && (
        <div className="flex flex-col gap-2 border-t border-black/10 pt-3 dark:border-white/10">
          {confirming ? (
            <>
              <p className="sentence text-black/65 dark:text-white/65">
                Remove all {examples} example piece{examples === 1 ? "" : "s"}, and the outfits made with them?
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
