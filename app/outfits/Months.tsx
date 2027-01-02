"use client"

import { useEffect, type ReactNode } from "react"
import { useSlides } from "@/components/useSlides"
import { loadAhead } from "../loadAhead"
import { smallFront } from "../smallPhotos"
import { LoadingMonth, monthOf, MonthBar, MonthName, Weekdays, type Month, type MonthOn } from "./Month"

// A profile's calendar, a month at a time, swiped on the month's name or gone
// through with the arrows beside it (components/useSlides.ts). What's under the
// calendar goes up or down with how many weeks the month has.
//
// The days, as the rest of the page, are swiped between POSTS and CALENDAR
// (components/SwipeTabs.tsx), and from the screen's edge, in the app, someone
// else's is gone back from (components/SwipeBack.tsx). Both leave what has a
// `touch-action` of its own, as the name's row has, to itself.

// How far a month's name goes as its days go all the way: clear of the other's.
const NAME_GOES = 160

/** Has what the days of a month show here before it's gone to. */
export function usePicturesAhead(outfits: ({ pictureUrl?: string | null; pieces: Parameters<typeof smallFront>[0][] } | undefined)[]) {
  const pictures = outfits.flatMap((outfit) => outfit?.pictureUrl ?? outfit?.pieces.map(smallFront) ?? []).join(" ")
  useEffect(() => {
    if (pictures) loadAhead(pictures.split(" "))
  }, [pictures])
}

export function Months({
  month,
  daysWorn,
  loading,
  children,
}: {
  month: MonthOn
  daysWorn: (of: Month) => number | undefined
  /** Whether this month's are still on their way. */
  loading: boolean
  /** A month's days. */
  children: (of: Month) => ReactNode
}) {
  const { area, grip, box, both, press } = useSlides<Month>({
    on: month,
    step: month.step,
    beside: (one, by) => monthOf(one.name, by),
    isLast: (one) => one.isThisMonth,
    nameGoes: NAME_GOES,
  })
  const isOn = (one: Month) => one.name === month.name
  return (
    <div ref={area} className="flex flex-col gap-5">
      {/* With a little room over and under it for a finger. */}
      <div ref={grip} className="-my-2.5 touch-pan-y py-2.5">
        <MonthBar month={{ ...month, step: press }}>
          {/* They fade out before they're at the arrows. */}
          <div className="relative flex-1 overflow-x-clip [mask-image:linear-gradient(to_right,transparent,black_1rem,black_calc(100%-1rem),transparent)]">
            {both.map((one) => (
              <div key={one.name} data-name={one.name} aria-hidden={!isOn(one)} className={isOn(one) ? "" : "absolute inset-x-0 top-0"}>
                <MonthName month={one} daysWorn={daysWorn(one)} />
              </div>
            ))}
          </div>
        </MonthBar>
      </div>
      <Weekdays>
        <div className="relative">
          {/* As wide as the page, for them to go all the way off it. */}
          <div
            ref={box}
            className="relative -mx-6 overflow-x-clip px-6 sm:-mx-8 sm:px-8 sm:[mask-image:linear-gradient(to_right,transparent,black_2rem,black_calc(100%-2rem),transparent)]"
          >
            {both.map((one) => (
              <div key={one.name} data-days={one.name} inert={!isOn(one)} className={isOn(one) ? "" : "absolute inset-x-6 top-0 sm:inset-x-8"}>
                {children(one)}
              </div>
            ))}
          </div>
          {loading && (
            <div className="absolute inset-x-0 top-full pt-4">
              <LoadingMonth />
            </div>
          )}
        </div>
      </Weekdays>
    </div>
  )
}
