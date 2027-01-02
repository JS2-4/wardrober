"use client"

import Link from "next/link"
import { ChartIcon } from "./icons"

// ANALYTICS, at the top of WARDROBE and of OUTFITS on a phone. A wider screen
// has it in the menu (./MenuPanel.tsx).

type Section = "wardrobe" | "outfits"

// Which of them it was last opened from, which it goes back to. WARDROBE, for
// one that's opened by itself.
let from: Section = "wardrobe"
export const openedFrom = (): Section => from

export function AnalyticsButton({ on }: { on: Section }) {
  return (
    <Link
      href="/analytics"
      onClick={() => (from = on)}
      aria-label="Analytics"
      className="-ml-2.5 flex h-11 w-11 items-center justify-center sm:hidden"
    >
      <ChartIcon className="h-[22px] w-[22px]" />
    </Link>
  )
}
