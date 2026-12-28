"use client"

import { useState } from "react"
import { api } from "@/convex/_generated/api"
import { useDeviceQuery } from "@/contexts/device"
import { Sheet } from "@/components/Sheet"
import { dayTitle, LoadingMonth, MonthBar, MonthGrid, useMonth } from "../outfits/WearCalendar"
import { OutfitShown } from "./Post"

// Someone else's CALENDAR, for a follower they let see it (convex/profiles.ts
// calendar): the outfits worn each day, to look at. The server never says
// there's a selfie.
export function FollowerCalendar({ username }: { username: string }) {
  const month = useMonth()
  const seen = useDeviceQuery(api.profiles.calendar, { username, from: month.from, to: month.to })
  const [day, setDay] = useState<string | null>(null)
  const byId = new Map((seen?.outfits ?? []).map((outfit) => [outfit._id as string, outfit]))
  const onThis = (on: string) =>
    (seen?.wears ?? []).flatMap((wear) => (wear.day === on ? (byId.get(wear.outfitId) ?? []) : []))

  return (
    <div className="mx-auto flex w-full max-w-[720px] flex-col gap-5">
      <MonthBar month={month} daysWorn={seen ? new Set(seen.wears.map((wear) => wear.day)).size : undefined} />
      <MonthGrid
        month={month}
        emptyOpens={false}
        shown={(on) => {
          const outfits = onThis(on)
          return { worn: outfits.length, names: outfits.map((outfit) => outfit.name ?? "an outfit").join(", "), pieces: outfits[0]?.pieces }
        }}
        onDay={setDay}
      />
      {seen === undefined && <LoadingMonth />}
      {day && (
        <Sheet title={dayTitle(day)} onClose={() => setDay(null)} width="sm:w-[520px]">
          <div className="flex flex-col gap-10 pb-1">
            {onThis(day).map((outfit) => (
              <section key={outfit._id} className="flex flex-col gap-4">
                <h3 className="text-[20px] leading-tight tracking-wide">{outfit.name ?? "Untitled outfit"}</h3>
                <OutfitShown name={outfit.name ?? "Untitled outfit"} pieces={outfit.pieces} />
              </section>
            ))}
          </div>
        </Sheet>
      )}
    </div>
  )
}
