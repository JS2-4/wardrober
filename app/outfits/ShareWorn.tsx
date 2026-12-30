"use client"

import { useState } from "react"
import { api } from "@/convex/_generated/api"
import type { Id } from "@/convex/_generated/dataModel"
import { useDeviceMutation, useDeviceQuery } from "@/contexts/device"
import { note, Problem, softButton, Switch, useAttempt } from "../profile/parts"

// SHARE ON MY PROFILE, under each outfit on a day of your calendar (the day's
// sheet, ./WearCalendar.tsx, and the day on your profile,
// app/profile/DayLook.tsx): whether the calendar your followers see has it
// that day (convex/wears.ts setWearShared).
//
// They only see a calendar at all with SHOW MY CALENDAR on, so until it is,
// every one of these is off, and switching one on asks about that first.
//
// Nothing without a profile, which is where they'd see it.
export function ShareWorn({
  outfitId,
  name,
  day,
  shared,
  className = "",
}: {
  outfitId: Id<"outfits">
  name: string
  day: string
  /** Missing until the server has it to say. */
  shared: boolean | undefined
  className?: string
}) {
  const mine = useDeviceQuery(api.profiles.mine)
  const setShared = useDeviceMutation(api.wears.setWearShared)
  const setShowCalendar = useDeviceMutation(api.profiles.setShowCalendar)
  const { busy, problem, attempt } = useAttempt()
  // Tapped, and not yet what the server says.
  const [next, setNext] = useState<boolean | null>(null)
  const [asking, setAsking] = useState(false)
  if (!mine || shared === undefined) return null
  const on = mine.showCalendar && (next ?? shared)

  async function flip() {
    if (!mine!.showCalendar) return setAsking(!asking)
    setNext(!on)
    await attempt("share", () => setShared({ id: outfitId, day, shared: !on }))
    setNext(null)
  }

  return (
    <div className={`flex flex-col ${className}`}>
      <div className="flex min-h-11 items-center justify-between gap-4">
        <span className="flex min-w-0 flex-col gap-0.5">
          <span className="text-[10.5px] tracking-[0.16em]">SHARE ON MY PROFILE</span>
          <span className="sentence text-[12px]! text-black/55 dark:text-white/55">{on ? "Your followers can see it." : "Only you can see it."}</span>
        </span>
        <Switch label={`Share ${name} on your profile's calendar`} checked={on} disabled={busy !== null} onChange={() => void flip()} />
      </div>
      {/* Folds open and closed. */}
      <div className={`grid transition-[grid-template-rows] duration-300 ease-out ${asking && !mine.showCalendar ? "grid-rows-[1fr]" : "grid-rows-[0fr]"}`}>
        <div inert={!asking || mine.showCalendar} className="overflow-hidden">
          <div className="mt-2 flex flex-col gap-3 rounded-lg border border-black/10 p-3.5 dark:border-white/12">
            <p className={note}>
              Your calendar isn&apos;t shared yet. Turn it on, and your followers see every outfit on it, except the ones you switch off.
            </p>
            <button
              type="button"
              disabled={busy !== null}
              onClick={() =>
                attempt("calendar", async () => {
                  await setShared({ id: outfitId, day, shared: true })
                  await setShowCalendar({ show: true })
                })
              }
              className={`${softButton} h-11!`}
            >
              {busy === "calendar" ? "ONE MOMENT…" : "SHOW MY CALENDAR"}
            </button>
          </div>
        </div>
      </div>
      <Problem>{problem}</Problem>
    </div>
  )
}
