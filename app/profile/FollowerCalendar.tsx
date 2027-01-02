"use client"

import { useState } from "react"
import { api } from "@/convex/_generated/api"
import { useDeviceQuery } from "@/contexts/device"
import { MonthDays, monthOf, type MonthOn } from "../outfits/Month"
import { Months, usePicturesAhead } from "../outfits/Months"
import { DayLook } from "./DayLook"

// Someone else's CALENDAR, for a follower they let see it (convex/profiles.ts
// calendar): the outfits worn each day, to look at, and the selfies taken in
// them if they show those too. If they don't, the server never says there's
// one.
export function FollowerCalendar({ username, month }: { username: string; month: MonthOn }) {
  const seen = useDeviceQuery(api.profiles.calendar, { username, from: month.from, to: month.to })
  // With the months to either side, where they're swiped to.
  const [before, after] = [monthOf(month.name, -1), monthOf(month.name, 1)]
  const seenBefore = useDeviceQuery(api.profiles.calendar, { username, from: before.from, to: before.to })
  const seenAfter = useDeviceQuery(api.profiles.calendar, month.isThisMonth ? "skip" : { username, from: after.from, to: after.to })
  usePicturesAhead([...(seenBefore?.outfits ?? []), ...(seenAfter?.outfits ?? [])])
  const [day, setDay] = useState<string | null>(null)

  const seenIn = new Map([
    [before.name, seenBefore],
    [month.name, seen],
    [after.name, seenAfter],
  ])
  const onThis = (on: string) => {
    const there = seenIn.get(on.slice(0, 7))
    return (there?.wears ?? []).flatMap((wear) => {
      const outfit = wear.day === on && there?.outfits.find((one) => one._id === wear.outfitId)
      return outfit ? [{ ...outfit, selfieUrl: wear.selfieUrl }] : []
    })
  }

  return (
    <div className="mx-auto flex w-full max-w-[720px] flex-col gap-5">
      <Months
        month={month}
        daysWorn={(of) => {
          const there = seenIn.get(of.name)
          return there ? new Set(there.wears.map((wear) => wear.day)).size : undefined
        }}
        loading={seen === undefined}
      >
        {(of) => (
          <MonthDays
            month={of}
            emptyOpens={false}
            shown={(on) => {
              const outfits = onThis(on)
              return {
                worn: outfits.length,
                names: outfits.map((outfit) => outfit.name ?? "an outfit").join(", "),
                pieces: outfits[0]?.pieces,
                picture: outfits[0]?.pictureUrl,
              }
            }}
            onDay={setDay}
          />
        )}
      </Months>
      {day && <DayLook day={day} outfits={onThis(day)} onClose={() => setDay(null)} />}
    </div>
  )
}
