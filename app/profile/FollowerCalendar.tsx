"use client"

import { useState } from "react"
import { api } from "@/convex/_generated/api"
import { useDeviceQuery } from "@/contexts/device"
import { LoadingMonth, MonthBar, MonthGrid, useMonth } from "../outfits/WearCalendar"
import { DayLook } from "./DayLook"

// Someone else's CALENDAR, for a follower they let see it (convex/profiles.ts
// calendar): the outfits worn each day, to look at, and the selfies taken in
// them if they show those too. If they don't, the server never says there's
// one.
export function FollowerCalendar({ username }: { username: string }) {
  const month = useMonth(`@${username}`)
  const seen = useDeviceQuery(api.profiles.calendar, { username, from: month.from, to: month.to })
  const [day, setDay] = useState<string | null>(null)
  const byId = new Map((seen?.outfits ?? []).map((outfit) => [outfit._id as string, outfit]))
  const onThis = (on: string) =>
    (seen?.wears ?? []).flatMap((wear) => {
      const outfit = wear.day === on && byId.get(wear.outfitId)
      return outfit ? [{ ...outfit, selfieUrl: wear.selfieUrl }] : []
    })

  return (
    <div className="mx-auto flex w-full max-w-[720px] flex-col gap-5">
      <MonthBar month={month} daysWorn={seen ? new Set(seen.wears.map((wear) => wear.day)).size : undefined} />
      <MonthGrid
        month={month}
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
      {seen === undefined && <LoadingMonth />}
      {day && <DayLook day={day} outfits={onThis(day)} onClose={() => setDay(null)} />}
    </div>
  )
}
