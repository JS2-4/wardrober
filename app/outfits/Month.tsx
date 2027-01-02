import { useState, type ReactNode } from "react"
import { ChevronLeftIcon, ChevronRightIcon, LockIcon } from "@/components/icons"
import { FlatLay, type FlatLayInput } from "@/components/FlatLay"
import { Skeleton, SkeletonPage } from "@/components/Skeleton"
import { useDayAsked } from "./dayAsked"

// A month of a calendar: which one it is, its name between its arrows, and its
// days, each with what was worn. The outfits page's has one at a time
// (./WearCalendar.tsx), and a profile's are slid between (./Months.tsx).

const WEEKDAYS = ["S", "M", "T", "W", "T", "F", "S"]

/** A date's day, where you are: "2026-06-15". */
export function dayOf(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0")
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

/** "SATURDAY, JUNE 13", or "SAT, JUN 13", and the year when it isn't this one. */
export function dayTitle(day: string, length: "long" | "short" = "long"): string {
  const [year, month, date] = day.split("-").map(Number)
  const at = new Date(year, month - 1, date)
  return at
    .toLocaleDateString(undefined, {
      weekday: length,
      month: length,
      day: "numeric",
      ...(year === new Date().getFullYear() ? {} : { year: "numeric" }),
    })
    .toUpperCase()
}

/** This month, as they're named here: "2026-06". */
export const thisMonth = () => dayOf(new Date()).slice(0, 7)

/** A month, or the one that's `by` after it: its first day and its last. */
export function monthOf(name: string, by = 0) {
  const [year, month] = name.split("-").map(Number)
  const first = new Date(year, month - 1 + by, 1)
  const from = dayOf(first)
  return { name: from.slice(0, 7), first, from, to: dayOf(new Date(year, month + by, 0)), isThisMonth: from.slice(0, 7) === thisMonth() }
}
export type Month = ReturnType<typeof monthOf>

/**
 * The month a calendar's on, and going to the one before or after. It's given the
 * state it's kept in. Back from making an outfit for a day
 * (./dayAsked.ts), it's that day's.
 */
export function useMonth([name, setName]: readonly [string, (name: string) => void]) {
  const asked = useDayAsked()
  const [answered, setAnswered] = useState<string | null>(null)
  if (asked && asked !== answered) {
    setAnswered(asked)
    if (asked <= dayOf(new Date())) setName(asked.slice(0, 7))
  }
  return { ...monthOf(name), step: (by: 1 | -1) => setName(monthOf(name, by).name) }
}
export type MonthOn = ReturnType<typeof useMonth>

/** The arrows to the month before and after, on either side of the month's name. */
export function MonthBar({ month, children }: { month: MonthOn; children: ReactNode }) {
  const arrow =
    "flex h-10 w-10 items-center justify-center rounded-full text-black/70 transition-colors hover:bg-black/5 hover:text-black disabled:opacity-20 disabled:hover:bg-transparent dark:text-white/70 dark:hover:bg-white/10 dark:hover:text-white"
  return (
    <div className="flex items-center justify-between">
      <button type="button" onClick={() => month.step(-1)} aria-label="The month before" className={arrow}>
        <ChevronLeftIcon className="h-5 w-5" />
      </button>
      {children}
      <button type="button" onClick={() => month.step(1)} disabled={month.isThisMonth} aria-label="The month after" className={arrow}>
        <ChevronRightIcon className="h-5 w-5" />
      </button>
    </div>
  )
}

/** The month's name, and how many of its days were worn (undefined: not known yet). */
export const MonthName = ({ month, daysWorn }: { month: Month; daysWorn: number | undefined }) => (
  <div className="flex flex-col items-center gap-1">
    <h2 className="text-[13px] tracking-[0.2em]">
      {month.first.toLocaleDateString(undefined, { month: "long", year: "numeric" }).toUpperCase()}
    </h2>
    <p className="h-3 text-[10px] tracking-[0.2em] text-black/45 dark:text-white/45">
      {daysWorn === undefined ? "" : daysWorn === 0 ? "NOTHING WORN" : daysWorn === 1 ? "1 DAY WORN" : `${daysWorn} DAYS WORN`}
    </p>
  </div>
)

/** What a day of the month shows: how many outfits, their names, and the first laid flat, or a selfie. `kept`: none of them are shared. */
export type DayShown = { worn: number; names: string; pieces?: FlatLayInput[]; picture?: string | null; selfie?: string | null; kept?: boolean }

const SEVEN = "grid grid-cols-7 gap-1.5 sm:gap-2.5"

/** What each column of the days is, over them. */
export const Weekdays = ({ children }: { children: ReactNode }) => (
  <div className="flex flex-col gap-1.5 sm:gap-2.5">
    <div aria-hidden className={SEVEN}>
      {WEEKDAYS.map((weekday, i) => (
        <span key={i} className="text-center text-[10px] tracking-[0.2em] text-black/40 dark:text-white/40">
          {weekday}
        </span>
      ))}
    </div>
    {children}
  </div>
)

/** The month's days. `emptyOpens`: whether a day with nothing worn can be tapped, to add to it. */
export function MonthDays({
  month,
  shown,
  emptyOpens,
  onDay,
}: {
  month: Month
  shown: (day: string) => DayShown
  emptyOpens: boolean
  onDay: (day: string) => void
}) {
  const today = dayOf(new Date())
  const daysIn = Number(month.to.slice(8))
  return (
    <div className={SEVEN}>
      {Array.from({ length: month.first.getDay() }, (_, i) => (
        <span key={`blank-${i}`} aria-hidden />
      ))}
      {Array.from({ length: daysIn }, (_, i) => {
        const day = `${month.from.slice(0, 8)}${String(i + 1).padStart(2, "0")}`
        const { worn, names, pieces, picture, selfie, kept } = shown(day)
        const future = day > today
        return (
          <button
            key={day}
            type="button"
            disabled={future || (worn === 0 && !emptyOpens)}
            onClick={() => onDay(day)}
            aria-label={`${dayTitle(day)}${worn > 0 ? `: ${names}` : ""}${kept ? ". Only you see it" : ""}`}
            // One that can't be tapped is still swiped from (components/SwipeTabs.tsx).
            className={`relative flex aspect-[4/5] flex-col disabled:pointer-events-none overflow-hidden rounded-lg border text-left transition-colors duration-150 ${
              day === today
                ? "border-black dark:border-white"
                : worn > 0
                  ? "border-black/10 dark:border-white/12"
                  : `border-black/[0.06] dark:border-white/[0.07] ${emptyOpens ? "hover:border-black/25 dark:hover:border-white/25" : ""}`
            } ${future ? "opacity-30" : ""} ${worn > 0 ? "bg-black/[0.02] dark:bg-white/[0.03]" : ""}`}
          >
            {selfie ? (
              <img src={selfie} alt="" className="absolute inset-0 h-full w-full object-cover" />
            ) : pieces?.some((piece) => piece.frontImageUrl) ? (
              <span className="absolute inset-[10%] top-[22%]">
                <FlatLay pieces={pieces} picture={picture} label="" />
              </span>
            ) : null}
            <span
              className={`relative m-1 self-start rounded-full px-1 text-[9px] leading-[14px] tabular-nums sm:m-1.5 sm:text-[10px] ${
                selfie ? "bg-black/55 text-white" : day === today ? "font-medium" : "text-black/60 dark:text-white/60"
              }`}
            >
              {i + 1}
            </span>
            {kept && <LockIcon className="absolute bottom-1 left-1 h-3 w-3 text-black/55 sm:bottom-1.5 sm:left-1.5 sm:h-3.5 sm:w-3.5 dark:text-white/60" />}
            {worn > 1 && (
              <span className="absolute right-1 bottom-1 rounded-full bg-black px-1 text-[8px] leading-[13px] text-white sm:text-[9px] dark:bg-white dark:text-black">
                {worn}
              </span>
            )}
          </button>
        )
      })}
    </div>
  )
}

/** While a month's days are on their way. */
export const LoadingMonth = () => (
  <SkeletonPage label="Loading the month" className="-mt-2 flex justify-center">
    <Skeleton className="h-2 w-24 rounded-full" />
  </SkeletonPage>
)
