"use client"

import { useSyncExternalStore } from "react"

// When an outfit was worn, in the words the outfits pages use, against when
// today began where you are (the server can't know: outfits.setWornToday).

/** When today began, here. */
export function startOfToday(): number {
  const now = new Date()
  return new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()
}

// Looked at again every minute, so a page left open past midnight moves on.
function everyMinute(onChange: () => void): () => void {
  const timer = setInterval(onChange, 60_000)
  return () => clearInterval(timer)
}

/** startOfToday, kept current. 0 on the server, where there's no "here". */
export function useToday(): number {
  return useSyncExternalStore(everyMinute, startOfToday, () => 0)
}

/** "TODAY", "YESTERDAY", "3 DAYS AGO", or the date. */
export function wornWhen(at: number, today: number): string {
  if (at >= today) return "TODAY"
  const day = new Date(at)
  const startOfThatDay = new Date(day.getFullYear(), day.getMonth(), day.getDate()).getTime()
  // Rounded, as a day either side of a clock change is an hour short or long.
  const days = Math.round((today - startOfThatDay) / (24 * 60 * 60 * 1000))
  if (days === 1) return "YESTERDAY"
  if (days < 7) return `${days} DAYS AGO`
  const sameYear = day.getFullYear() === new Date(today).getFullYear()
  return day
    .toLocaleDateString(undefined, { day: "numeric", month: "short", ...(sameYear ? {} : { year: "numeric" }) })
    .toUpperCase()
}
