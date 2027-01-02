"use client"

import { useEffect, useRef, useState } from "react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import { createPortal } from "react-dom"
import { storedSetting, useHydrated } from "@/contexts/storedSetting"
import { ConvexError } from "convex/values"
import { asSentence, problemText } from "@/components/problemText"
import { api } from "@/convex/_generated/api"
import type { Id } from "@/convex/_generated/dataModel"
import { useDeviceMutation, useDeviceQuery } from "@/contexts/device"
import { FlatLay } from "@/components/FlatLay"
import { SheetGrabber, sheetCardClass, useSheetDrag } from "@/components/BottomSheet"
import { useAsLeft } from "@/components/asLeft"
import { AddIcon, CameraIcon, ChevronRightIcon, CloseIcon } from "@/components/icons"
import { smallJpeg } from "../photoPipeline"
import { buildFor, forgetDay, useDayAsked } from "./dayAsked"
import { dayOf, dayTitle } from "./days"
import { LoadingMonth, MonthBar, MonthDays, MonthName, monthOf, thisMonth, useMonth, Weekdays, type Month, type MonthOn } from "./Month"
import { Months, usePicturesAhead } from "./Months"
import type { PieceView } from "./OutfitParts"
import { ShareWorn } from "./ShareWorn"
import { titleOf } from "./useOutfits"

// CALENDAR on the outfits page: a month of the days you wore an outfit, each
// with the outfit laid flat, or, switched to SELFIES, the selfie you took of
// it (a day without one still shows its outfit). A day tapped
// opens it: what you wore, a fit selfie on each (taken or from your photos;
// only this closet sees it), whether it's shared on your profile
// (./ShareWorn.tsx), and the outfits to add, or a new one to make for it, for
// today or a day before. The days are kept in convex/wears.ts.
//
// A selfie is made a JPEG of at most SELFIE_SIDE on its longer side on the
// phone first, which also leaves behind what the camera wrote into it
// (where it was taken, the phone it was taken on).
//
// Also CALENDAR on your own profile (app/profile/ProfileView.tsx), swiped from
// month to month (./Months.tsx); its month is what your followers see of it
// too, if you let them (app/profile/FollowerCalendar.tsx).

export type CalendarOutfit = {
  _id: Id<"outfits">
  name?: string
  pieceCount: number
  lastWornAt?: number
  createdAt: number
  tags?: string[]
  pieces: PieceView[]
  pictureUrl?: string | null
}

// What the days show. Kept in this browser.
const SHOWS = ["OUTFITS", "SELFIES"] as const
type Shows = (typeof SHOWS)[number]
const useShows = storedSetting<Shows>("calendarShows", "OUTFITS", (stored) => (stored === "SELFIES" ? "SELFIES" : "OUTFITS"))

export const SELFIE_SIDE = 1600
// The most outfits a day can have, as the server has it (MOST_A_DAY in
// convex/wears.ts).
export const MOST_A_DAY = 6
/** A day with something worn, for whoever shows it their own way (`look`). */
export type DayWorn = {
  day: string
  outfits: (CalendarOutfit & { selfieUrl: string | null; shared?: boolean })[]
  onClose: () => void
  onEdit: () => void
}

/** CALENDAR on the outfits page. */
export function OutfitsCalendar({ outfits }: { outfits: CalendarOutfit[] }) {
  const month = useMonth(useAsLeft("outfits' month", thisMonth()))
  return <WearCalendar outfits={outfits} month={month} />
}

export function WearCalendar({
  outfits,
  month,
  look,
  marksKept = false,
}: {
  outfits: CalendarOutfit[]
  month: MonthOn
  // Whether the days with nothing shared on them have a lock: only where
  // others can see the rest.
  marksKept?: boolean
  // In place of the day's sheet, for a day with something on it; `onEdit`
  // opens the sheet, to change what was worn or its selfies. With it, the
  // days show their outfits, with no switch to selfies: the profile's
  // calendar, which followers can see too.
  look?: (worn: DayWorn) => React.ReactNode
}) {
  const [chosen, setShows] = useShows()
  const shows = look ? "OUTFITS" : chosen
  const wears = useDeviceQuery(api.wears.getWears, { from: month.from, to: month.to })
  // With the months to either side, where they're swiped to.
  const [before, after] = [monthOf(month.name, -1), monthOf(month.name, 1)]
  const wearsBefore = useDeviceQuery(api.wears.getWears, look ? { from: before.from, to: before.to } : "skip")
  const wearsAfter = useDeviceQuery(api.wears.getWears, look && !month.isThisMonth ? { from: after.from, to: after.to } : "skip")
  const byId = new Map(outfits.map((outfit) => [outfit._id as string, outfit]))
  usePicturesAhead([...(wearsBefore ?? []), ...(wearsAfter ?? [])].map((wear) => byId.get(wear.outfitId)))

  const wornIn = new Map([
    [before.name, wearsBefore],
    [month.name, wears],
    [after.name, wearsAfter],
  ])
  const onThis = (day: string) => (wornIn.get(day.slice(0, 7)) ?? []).filter((wear) => wear.day === day && byId.has(wear.outfitId))
  const { open, sheets } = useDays({ outfits, onThis, look })
  const daysWorn = (of: Month) => {
    const worn = wornIn.get(of.name)
    return worn && new Set(worn.filter((wear) => byId.has(wear.outfitId)).map((wear) => wear.day)).size
  }
  const daysOf = (of: Month) => (
    <MonthDays
      month={of}
      emptyOpens
      shown={(day) => {
        const worn = onThis(day)
        const first = worn[0] && byId.get(worn[0].outfitId)
        return {
          worn: worn.length,
          names: worn.map((wear) => byId.get(wear.outfitId)?.name ?? "an outfit").join(", "),
          pieces: first?.pieces,
          picture: first?.pictureUrl,
          selfie: shows === "SELFIES" ? worn.find((wear) => wear.selfieUrl)?.selfieUrl : null,
          kept: marksKept && worn.length > 0 && worn.every((wear) => wear.shared === false),
        }
      }}
      onDay={open}
    />
  )

  return (
    <div className="mx-auto flex w-full max-w-[720px] flex-col gap-5">
      {look ? (
        <Months month={month} daysWorn={daysWorn} loading={wears === undefined}>
          {daysOf}
        </Months>
      ) : (
        <>
          <MonthBar month={month}>
            <MonthName month={month} daysWorn={daysWorn(month)} />
          </MonthBar>
          <div
            role="group"
            aria-label="What each day shows"
            className="flex w-52 gap-0.5 self-center rounded-lg border border-black/10 p-0.5 dark:border-white/10"
          >
            {SHOWS.map((option) => (
              <button
                key={option}
                type="button"
                aria-pressed={shows === option}
                onClick={() => setShows(option)}
                className={`flex-1 rounded-md py-2 text-[10px] tracking-widest transition-colors duration-200 ${
                  shows === option
                    ? "bg-black text-white dark:bg-neutral-200 dark:text-black"
                    : "text-black/50 hover:text-black dark:text-white/50 dark:hover:text-white"
                }`}
              >
                {option}
              </button>
            ))}
          </div>
          <Weekdays>{daysOf(month)}</Weekdays>
          {wears === undefined && <LoadingMonth />}
        </>
      )}

      {sheets}
    </div>
  )
}

/** An outfit, worn on a day. `shared` and `posted` are missing from a server that's yet to have them. */
export type Wear = { _id: Id<"wears">; day: string; outfitId: Id<"outfits">; selfieUrl: string | null; shared?: boolean; posted?: boolean }

// Whether the outfits worn before there was a calendar have been given their
// days, this visit.
let seeded = false

/**
 * What a day opens, tapped: what was worn on it, the way `look` shows it, or
 * its own sheet, to add to it. For a calendar, and the feed's week
 * (app/feed/YourWeek.tsx), which draw `sheets`.
 */
export function useDays({ outfits, onThis, look }: { outfits: CalendarOutfit[]; onThis: (day: string) => Wear[]; look?: (worn: DayWorn) => React.ReactNode }) {
  const today = dayOf(new Date())
  const [openDay, setOpenDay] = useState<string | null>(null)
  // The last day opened, kept while its sheet slides away.
  const [shownDay, setShownDay] = useState<string | null>(null)
  const [lookingAt, setLookingAt] = useState<string | null>(null)
  const edit = (day: string) => {
    setOpenDay(day)
    setShownDay(day)
  }

  // Back from the builder, with an outfit made for a day (./dayAsked.ts).
  const asked = useDayAsked()
  const [answered, setAnswered] = useState<string | null>(null)
  if (asked && asked !== answered) {
    setAnswered(asked)
    if (asked <= today) edit(asked)
  }
  useEffect(() => {
    if (answered) forgetDay()
  }, [answered])

  const seed = useDeviceMutation(api.wears.seedWears)
  useEffect(() => {
    if (seeded) return
    seeded = true
    seed({ tzOffset: new Date().getTimezoneOffset() }).catch((error) => console.warn("Couldn't fill in the calendar:", error))
  }, [seed])

  const byId = new Map(outfits.map((outfit) => [outfit._id as string, outfit]))
  const sheets = (
    <>
      {look &&
        lookingAt &&
        look({
          day: lookingAt,
          outfits: onThis(lookingAt).map((wear) => ({ ...byId.get(wear.outfitId)!, selfieUrl: wear.selfieUrl, shared: wear.shared })),
          onClose: () => setLookingAt(null),
          onEdit: () => {
            setLookingAt(null)
            edit(lookingAt)
          },
        })}

      <DaySheet
        open={openDay !== null}
        day={shownDay}
        today={today}
        worn={shownDay ? onThis(shownDay) : []}
        outfits={outfits}
        onClose={() => setOpenDay(null)}
      />
    </>
  )
  return { open: (day: string) => (look && onThis(day).length > 0 ? setLookingAt(day) : edit(day)), sheets }
}

// A day: what you wore, each with its selfie, and the outfits to add. On a
// phone a sheet from the bottom, as OUTFIT OPTIONS is; on a wider screen a
// card in the middle. Drawn at the end of the page (a portal), since the
// tab it's in fades in, and anything inside that sits under the bar along
// the bottom, whatever its z-index.
function DaySheet({
  open,
  day,
  today,
  worn,
  outfits,
  onClose,
}: {
  open: boolean
  day: string | null
  today: string
  worn: Wear[]
  outfits: CalendarOutfit[]
  onClose: () => void
}) {
  const drag = useSheetDrag(onClose)
  const hydrated = useHydrated()
  const pathname = usePathname()
  const logWear = useDeviceMutation(api.wears.logWearOn)
  const unlogWear = useDeviceMutation(api.wears.unlogWearOn)
  const setSelfie = useDeviceMutation(api.wears.setWearSelfie)
  const generateUploadUrl = useDeviceMutation(api.items.generateUploadUrl)
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [adding, setAdding] = useState(false)
  const [looking, setLooking] = useState<{ url: string; outfitId: Id<"outfits"> } | null>(null)
  const photoInput = useRef<HTMLInputElement>(null)
  const selfieFor = useRef<Id<"outfits"> | null>(null)

  // A fresh start each time a day opens.
  const [openedFor, setOpenedFor] = useState<string | null>(null)
  if (open && day !== openedFor) {
    setOpenedFor(day)
    setError(null)
    setAdding(false)
    setLooking(null)
  }

  useEffect(() => {
    if (!open) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return
      if (looking) setLooking(null)
      else onClose()
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [open, looking, onClose])

  const tzOffset = () => new Date().getTimezoneOffset()
  const wornIds = new Set(worn.map((wear) => wear.outfitId as string))
  const byId = new Map(outfits.map((outfit) => [outfit._id as string, outfit]))
  // Worn lately first, then the newest.
  const toAdd = outfits
    .filter((outfit) => !wornIds.has(outfit._id))
    .sort((a, b) => (b.lastWornAt ?? 0) - (a.lastWornAt ?? 0) || b.createdAt - a.createdAt)

  async function act(key: string, run: () => Promise<unknown>, fallback: string) {
    setBusy(key)
    setError(null)
    try {
      await run()
    } catch (caught) {
      if (!(caught instanceof ConvexError)) console.error(caught)
      setError(problemText(caught, fallback))
    } finally {
      setBusy(null)
    }
  }

  async function addSelfie(outfitId: Id<"outfits">, file: File) {
    if (!day) return
    await act(
      `selfie-${outfitId}`,
      async () => {
        const photo = await smallJpeg(file, SELFIE_SIDE)
        const response = await fetch(await generateUploadUrl(), {
          method: "POST",
          headers: { "Content-Type": photo.type },
          body: photo,
        })
        if (!response.ok) throw new Error(`Upload failed (${response.status})`)
        const { storageId } = await response.json()
        const problem = await setSelfie({ id: outfitId, day, selfie: storageId })
        if (problem) setError(asSentence(problem))
      },
      "Couldn't add the selfie. Try again."
    )
  }

  const row = "flex items-center gap-3.5 py-3"
  const thumb = "relative h-[70px] w-14 shrink-0 overflow-hidden rounded-lg border border-black/10 bg-black/[0.02] dark:border-white/10 dark:bg-white/[0.03]"

  if (!hydrated) return null
  return createPortal(
    <div
      aria-hidden={!open}
      inert={!open}
      onClick={onClose}
      className={`fixed inset-0 z-40 flex items-end justify-center bg-black/30 transition-opacity duration-200 sm:items-center sm:p-4 ${
        open ? "opacity-100" : "pointer-events-none opacity-0"
      }`}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="calendar-day-title"
        onClick={(event) => event.stopPropagation()}
        style={drag.style}
        className={`flex overflow-hidden! p-0! ${sheetCardClass(open)}`}
      >
        {/* It and its × stay at the top as the day's outfits scroll. */}
        <div {...drag.handle} className="flex shrink-0 touch-none flex-col gap-4 px-5 pt-2.5 pb-4 select-none sm:touch-auto sm:px-7 sm:pt-7 sm:select-auto">
          <SheetGrabber />
          <div className="flex items-start justify-between gap-4">
            <div className="flex min-w-0 flex-col gap-1.5 pt-1">
              <h2 id="calendar-day-title" className="text-sm tracking-[0.2em]">
                {day ? dayTitle(day) : ""}
              </h2>
              <p className="text-[10px] tracking-[0.2em] text-black/45 dark:text-white/45">
                {day === today ? "TODAY · " : ""}
                {worn.length === 0 ? "NOTHING WORN" : worn.length === 1 ? "1 OUTFIT" : `${worn.length} OUTFITS`}
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="-mr-2 flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-black/80 transition-colors hover:bg-black/5 hover:text-black dark:text-white/80 dark:hover:bg-white/10 dark:hover:text-white"
            >
              <CloseIcon className="h-5 w-5" />
            </button>
          </div>
        </div>

        <div className="no-scrollbar flex min-h-0 flex-col overflow-y-auto overscroll-contain px-5 pb-[calc(1.5rem+env(safe-area-inset-bottom,0px))] sm:px-7 sm:pb-7">
        {/* Behind each ADD SELFIE: the camera or your photos, as the phone
            offers. Emptied after each pick, so the same photo counts again. */}
        <input
          ref={photoInput}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(event) => {
            const file = event.target.files?.[0]
            event.target.value = ""
            if (file && selfieFor.current) void addSelfie(selfieFor.current, file)
          }}
        />

        {worn.length > 0 && (
          <ul className="flex flex-col divide-y divide-black/10 border-y border-black/10 dark:divide-white/10 dark:border-white/10">
            {worn.map((wear) => {
              const outfit = byId.get(wear.outfitId)
              if (!outfit) return null
              const name = titleOf(outfit)
              return (
                <li key={wear._id}>
                  <div className={row}>
                    <span className={thumb}>
                      {outfit.pieces.some((piece) => piece.frontImageUrl) && (
                        <span className="absolute inset-[8%]">
                          <FlatLay pieces={outfit.pieces} picture={outfit.pictureUrl} label="" />
                        </span>
                      )}
                    </span>
                    <span className="flex min-w-0 flex-1 flex-col gap-1">
                      <span className="line-clamp-2 text-[12px] tracking-[0.15em] uppercase">{name}</span>
                      <span className="text-[10px] tracking-[0.2em] text-black/45 dark:text-white/45">
                        {outfit.pieceCount === 1 ? "1 PIECE" : `${outfit.pieceCount} PIECES`}
                      </span>
                    </span>
                    {/* The fit selfie, or the way to add one. */}
                    {wear.selfieUrl ? (
                      <button
                        type="button"
                        onClick={() => setLooking({ url: wear.selfieUrl!, outfitId: wear.outfitId })}
                        aria-label={`See the selfie with ${name}`}
                        className="h-[70px] w-[52px] shrink-0 overflow-hidden rounded-lg border border-black/10 dark:border-white/10"
                      >
                        <img src={wear.selfieUrl} alt="" className="h-full w-full object-cover" />
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={busy !== null}
                        onClick={() => {
                          selfieFor.current = wear.outfitId
                          photoInput.current?.click()
                        }}
                        aria-label={`Add a selfie with ${name}`}
                        className="flex h-[70px] w-[52px] shrink-0 flex-col items-center justify-center gap-1 rounded-lg border border-dashed border-black/25 text-black/60 transition-colors hover:border-black/45 hover:text-black disabled:opacity-40 dark:border-white/25 dark:text-white/60 dark:hover:border-white/45 dark:hover:text-white"
                      >
                        {busy === `selfie-${wear.outfitId}` ? (
                          <span className="text-[8px] tracking-[0.15em]">ADDING…</span>
                        ) : (
                          <>
                            <CameraIcon className="h-4 w-4" />
                            <span className="text-[8px] tracking-[0.15em]">SELFIE</span>
                          </>
                        )}
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={busy !== null}
                      onClick={() =>
                        day &&
                        act(`remove-${wear.outfitId}`, () => unlogWear({ id: wear.outfitId, day, tzOffset: tzOffset() }), "Couldn't take it off. Try again.")
                      }
                      aria-label={`Take ${name} off this day`}
                      className="-mr-2 flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-black/45 transition-colors hover:bg-black/5 hover:text-black disabled:opacity-40 dark:text-white/45 dark:hover:bg-white/10 dark:hover:text-white"
                    >
                      <CloseIcon className="h-4 w-4" />
                    </button>
                  </div>
                  {day && <ShareWorn outfitId={wear.outfitId} name={name} day={day} shared={wear.shared} className="-mt-1 pb-3" />}
                </li>
              )
            })}
          </ul>
        )}

        {error && (
          <p role="alert" className="sentence pt-3 text-red-500">
            {error}
          </p>
        )}

        {/* What else to add: a new one, or one there is, worn lately first. */}
        {day && worn.length < MOST_A_DAY &&
          (adding || worn.length === 0 ? (
            <div className="flex flex-col pt-4">
              <p className="pb-1 text-[11px] tracking-[0.2em] text-black/50 dark:text-white/50">
                {worn.length === 0 ? "WHAT DID YOU WEAR?" : "ADD AN OUTFIT"}
              </p>
              <ul className="flex flex-col divide-y divide-black/[0.07] dark:divide-white/[0.08]">
                <li>
                  <Link href={buildFor(day, pathname)} className={row}>
                    <span className="flex h-[55px] w-11 shrink-0 items-center justify-center rounded-lg border border-dashed border-black/30 dark:border-white/30">
                      <AddIcon className="h-4 w-4" />
                    </span>
                    <span className="flex min-w-0 flex-1 flex-col gap-1">
                      <span className="text-[12px] tracking-[0.15em]">NEW OUTFIT</span>
                      <span className="sentence text-black/55 dark:text-white/55">Build it, and it goes on this day.</span>
                    </span>
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center text-black/55 dark:text-white/55">
                      <ChevronRightIcon className="h-4 w-4" />
                    </span>
                  </Link>
                </li>
                {toAdd.map((outfit) => (
                  <li key={outfit._id}>
                    <button
                      type="button"
                      disabled={busy !== null}
                      onClick={() =>
                        day &&
                        act(`add-${outfit._id}`, () => logWear({ id: outfit._id, day, tzOffset: tzOffset() }), "Couldn't add it. Try again.")
                      }
                      className={`${row} w-full text-left transition-opacity disabled:opacity-50`}
                    >
                      <span className={`${thumb} h-[55px] w-11`}>
                        {outfit.pieces.some((piece) => piece.frontImageUrl) && (
                          <span className="absolute inset-[8%]">
                            <FlatLay pieces={outfit.pieces} picture={outfit.pictureUrl} label="" />
                          </span>
                        )}
                      </span>
                      <span className="min-w-0 flex-1 truncate text-[12px] tracking-[0.15em] uppercase">
                        {titleOf(outfit)}
                      </span>
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center text-black/55 dark:text-white/55">
                        {busy === `add-${outfit._id}` ? <span className="text-[8px] tracking-[0.1em]">…</span> : <AddIcon className="h-4 w-4" />}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setAdding(true)}
              className="mt-4 flex min-h-11 items-center justify-center gap-2 rounded-lg border border-black/15 text-[11px] tracking-[0.2em] transition-colors hover:border-black/40 dark:border-white/15 dark:hover:border-white/40"
            >
              <AddIcon className="h-4 w-4" />
              ADD AN OUTFIT
            </button>
          ))}
        </div>
      </div>

      {/* A selfie, big, with the way to take it off. */}
      {looking && (
        <div
          className="animate-fade-in fixed inset-0 z-50 flex flex-col items-center justify-center gap-4 bg-black/90 p-6"
          onClick={(event) => {
            event.stopPropagation()
            setLooking(null)
          }}
        >
          <img src={looking.url} alt="Your fit selfie" className="max-h-[75dvh] max-w-full rounded-xl object-contain" />
          <div className="flex gap-3" onClick={(event) => event.stopPropagation()}>
            <button
              type="button"
              disabled={busy !== null}
              onClick={async () => {
                if (!day) return
                const outfitId = looking.outfitId
                await act(
                  `unselfie-${outfitId}`,
                  async () => {
                    const problem = await setSelfie({ id: outfitId, day, selfie: null })
                    if (problem) setError(asSentence(problem))
                  },
                  "Couldn't take the selfie off. Try again."
                )
                setLooking(null)
              }}
              className="min-h-11 rounded-lg border border-white/25 px-5 text-[11px] tracking-[0.2em] text-white transition-colors hover:border-white/50 disabled:opacity-40"
            >
              REMOVE SELFIE
            </button>
            <button
              type="button"
              onClick={() => setLooking(null)}
              className="min-h-11 rounded-lg bg-white px-6 text-[11px] tracking-[0.2em] text-black"
            >
              DONE
            </button>
          </div>
        </div>
      )}
    </div>,
    document.body
  )
}
