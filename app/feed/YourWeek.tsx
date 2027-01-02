"use client"

import { useState } from "react"
import Link from "next/link"
import { api } from "@/convex/_generated/api"
import { useDeviceQuery } from "@/contexts/device"
import { FlatLay } from "@/components/FlatLay"
import { CalendarIcon, ChevronLeftIcon, ChevronRightIcon, FeedIcon } from "@/components/icons"
import { useSlides } from "@/components/useSlides"
import { calendarAt, useDayAsked } from "../outfits/dayAsked"
import { dayOf, dayTitle } from "../outfits/days"
import { usePicturesAhead } from "../outfits/Months"
import { useOutfits } from "../outfits/useOutfits"
import { useDays, type CalendarOutfit, type Wear } from "../outfits/WearCalendar"
import { DayLook } from "../profile/DayLook"
import type { Posting } from "../profile/postAsked"
import { mainPieces, weekOf, weekTitle, type Week } from "./week"

// YOUR OUTFITS, over the feed's posts: what you wore each day of a week, from
// your calendar (convex/wears.ts). Only you see it. A day opens what was worn
// on it, as on your profile's calendar; one with nothing on it, its sheet, to
// add to it. Today's the one that's filled in, whatever's on it, and a day
// that hasn't come yet can't be pressed. One whose outfit you've posted for it
// has the feed's icon beside its letter.
//
// The arrows beside the dates, or a swipe anywhere on it, go to the week
// before or after (components/useSlides.ts).

// How far the dates go as the days go all the way: clear of the other's.
const DATES_GO = 92

/** The week it's on, kept by the page (./page.tsx), so it stays between its tabs. Back from making an outfit for a day, it's that day's. */
export function useWeek() {
  const [name, setName] = useState(() => weekOf(dayOf(new Date())).name)
  const asked = useDayAsked()
  const [answered, setAnswered] = useState<string | null>(null)
  if (asked && asked !== answered) {
    setAnswered(asked)
    if (asked <= dayOf(new Date())) setName(weekOf(asked).name)
  }
  return { ...weekOf(name), step: (by: 1 | -1) => setName(weekOf(name, by).name) }
}
export type WeekOn = ReturnType<typeof useWeek>

const arrow =
  "group/arrow flex h-11 w-9 shrink-0 items-center justify-center text-black transition-[color,opacity] duration-300 disabled:opacity-30 max-[359px]:w-7 dark:text-white"
const nudge = "h-6 w-6 transition-transform duration-200 ease-out motion-reduce:transform-none"

export function YourWeek({ week, onPost }: { week: WeekOn; onPost: (posting: Posting) => void }) {
  const outfits = useOutfits()
  const wears = useDeviceQuery(api.wears.getWears, { from: week.from, to: week.to })
  // With the weeks to either side, where they're swiped to.
  const [before, after] = [weekOf(week.name, -1), weekOf(week.name, 1)]
  const wearsBefore = useDeviceQuery(api.wears.getWears, { from: before.from, to: before.to })
  const wearsAfter = useDeviceQuery(api.wears.getWears, week.isThisWeek ? "skip" : { from: after.from, to: after.to })
  const byId = new Map((outfits ?? []).map((outfit) => [outfit._id as string, outfit]))
  usePicturesAhead(
    [...(wearsBefore ?? []), ...(wearsAfter ?? [])].flatMap((wear) => {
      const outfit = byId.get(wear.outfitId)
      return outfit ? [{ pieces: mainPieces(outfit.pieces) }] : []
    })
  )
  const wornIn = new Map([
    [before.name, wearsBefore],
    [week.name, wears],
    [after.name, wearsAfter],
  ])
  const onThis = (day: string): Wear[] => (wornIn.get(weekOf(day).name) ?? []).filter((wear) => wear.day === day && byId.has(wear.outfitId))
  const { open, sheets } = useDays({ outfits: outfits ?? [], onThis, look: (worn) => <DayLook {...worn} onPost={onPost} /> })

  const { area, box, both, press } = useSlides<Week>({
    on: week,
    step: week.step,
    beside: (one, by) => weekOf(one.name, by),
    isLast: (one) => one.isThisWeek,
    nameGoes: DATES_GO,
  })
  const isOn = (one: Week) => one.name === week.name
  return (
    <section ref={area} aria-label="Your outfits" className="touch-pan-y border-b border-black/10 pb-3.5 dark:border-white/10">
      <div className="flex h-[50px] items-center pt-1.5">
        <h2 className="text-[13px] tracking-[0.12em] whitespace-nowrap max-[359px]:text-[11px]">YOUR OUTFITS</h2>
        <div className="ml-auto flex items-center">
          <button type="button" onClick={() => press(-1)} aria-label="The week before" className={arrow}>
            <ChevronLeftIcon className={`${nudge} group-active/arrow:-translate-x-1`} />
          </button>
          {/* They fade out before they're at the arrows. */}
          <div className="relative min-w-[94px] overflow-x-clip px-2 [mask-image:linear-gradient(to_right,transparent,black_0.5rem,black_calc(100%-0.5rem),transparent)] max-[359px]:min-w-[84px] max-[359px]:px-1">
            {both.map((one) => (
              <p
                key={one.name}
                data-name={one.name}
                aria-hidden={!isOn(one)}
                className={`text-center text-[10.5px] tracking-[0.06em] whitespace-nowrap text-black/60 tabular-nums max-[359px]:text-[9px] dark:text-white/65 ${isOn(one) ? "" : "absolute inset-x-0 top-0"}`}
              >
                {weekTitle(one)}
              </p>
            ))}
          </div>
          <button type="button" onClick={() => press(1)} disabled={week.isThisWeek} aria-label="The week after" className={arrow}>
            <ChevronRightIcon className={`${nudge} group-active/arrow:translate-x-1`} />
          </button>
        </div>
        <Link
          href={calendarAt((week.isThisWeek ? dayOf(new Date()) : week.to).slice(0, 7))}
          aria-label="Your calendar"
          title="CALENDAR"
          className="-mr-2.5 flex h-11 w-10 shrink-0 items-center justify-center transition-transform duration-200 active:scale-90"
        >
          <CalendarIcon className="h-5 w-5" />
        </Link>
      </div>
      {/* As wide as the page on a phone, for them to go all the way off it. */}
      <div
        ref={box}
        className="relative -mx-5 overflow-x-clip px-5 sm:[mask-image:linear-gradient(to_right,transparent,black_1.25rem,black_calc(100%-1.25rem),transparent)]"
      >
        {both.map((one) => (
          <ul key={one.name} data-days={one.name} inert={!isOn(one)} className={`grid grid-cols-7 gap-1.5 ${isOn(one) ? "" : "absolute inset-x-5 top-0"}`}>
            {one.days.map((day, i) => {
              const worn = onThis(day)
              return <Tile key={day} day={day} nth={i} worn={worn} outfit={worn[0] && byId.get(worn[0].outfitId)} names={worn.map((wear) => byId.get(wear.outfitId)?.name ?? "an outfit")} onOpen={() => open(day)} />
            })}
          </ul>
        ))}
      </div>
      {sheets}
    </section>
  )
}

function Tile({ day, nth, worn, outfit, names, onOpen }: { day: string; nth: number; worn: Wear[]; outfit?: CalendarOutfit; names: string[]; onOpen: () => void }) {
  const today = dayOf(new Date())
  const [isToday, ahead] = [day === today, day > today]
  const posted = worn.some((wear) => wear.posted)
  // What comes once the tile's here pops in: one that's just been worn, or
  // posted, or a week that's only just loaded. A week that's gone to has its
  // own already, and they're just there.
  const [had] = useState({ outfit: outfit?._id, posted })
  const pops = (is: boolean) => (is ? "animate-pop-in motion-reduce:animate-none" : "")
  const letter = new Date(`${day}T12:00`).toLocaleDateString(undefined, { weekday: "narrow" })
  return (
    <li>
      <button
        type="button"
        disabled={ahead}
        onClick={onOpen}
        aria-current={isToday ? "date" : undefined}
        aria-label={`${dayTitle(day)}${names.length > 0 ? `: ${names.join(", ")}${posted ? ". Posted" : ""}` : ahead ? "" : ". Add what you wore"}`}
        className={`relative flex w-full flex-col overflow-hidden rounded-lg border transition-[transform,border-color,background-color] duration-200 ease-out active:scale-[0.95] disabled:pointer-events-none motion-reduce:active:scale-100 ${
          isToday
            ? "border-black bg-black/[0.02] shadow-[inset_0_0_0_1px_black] dark:border-white dark:bg-[#191919] dark:shadow-[inset_0_0_0_1px_white]"
            : ahead
              ? "border-black/[0.07] dark:border-white/[0.08] dark:bg-white/[0.02]"
              : "border-black/15 bg-black/[0.02] hover:border-black/40 dark:border-white/20 dark:bg-[#191919] dark:hover:border-white/45"
        }`}
      >
        {/* Behind clothes, lighter than the page in the dark, and darker in the light, so they stand out from it. */}
        <span className="relative block aspect-[4/5] w-full">
          {outfit && (
            <span
              key={outfit._id}
              className={`absolute inset-0 bg-[#E6E6E6] dark:bg-[#474747] ${isToday ? "shadow-[inset_0_0_0_2px_black] dark:shadow-[inset_0_0_0_2px_white]" : ""} ${pops(outfit._id !== had.outfit)}`}
              style={{ animationDelay: `${nth * 45}ms`, animationDuration: "320ms" }}
            >
              <span className="absolute inset-[7%]">
                <FlatLay pieces={mainPieces(outfit.pieces)} label="" />
              </span>
            </span>
          )}
          {worn.length > 1 && (
            <span className="absolute right-1 bottom-1 rounded-full bg-black px-1 text-[8px] leading-[13px] text-white dark:bg-white dark:text-black">{worn.length}</span>
          )}
        </span>
        <span className={`relative flex h-7 w-full items-center justify-center text-[12.5px] ${isToday ? "bg-black font-medium text-white dark:bg-white dark:text-black" : ahead ? "text-black/35 dark:text-white/35" : ""}`}>
          <span className="relative flex items-center">
            {letter}
            {posted && (
              <FeedIcon className={`absolute left-full ml-[3px] h-[11px] w-[11px] shrink-0 max-[359px]:static [&_*]:[stroke-width:2.4] ${had.posted ? "" : "animate-fade-in"}`} />
            )}
          </span>
        </span>
      </button>
    </li>
  )
}
