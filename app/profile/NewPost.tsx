"use client"

import { useId, useRef, useState } from "react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import { api } from "@/convex/_generated/api"
import type { Id } from "@/convex/_generated/dataModel"
import { LONGEST_PROFILE } from "@/convex/profileRules"
import { useDeviceMutation, useDeviceQuery } from "@/contexts/device"
import { storedSetting } from "@/contexts/storedSetting"
import { HelpNote } from "@/components/HelpNote"
import { Foot } from "@/components/MenuFoot"
import { Sheet } from "@/components/Sheet"
import { Skeleton, SkeletonPage } from "@/components/Skeleton"
import { AddIcon, CalendarIcon, CameraIcon, ChevronLeftIcon, ChevronRightIcon, CloseIcon, HangerDrawing } from "@/components/icons"
import { dayOf, dayTitle } from "../outfits/days"
import { titleOf, useOutfits } from "../outfits/useOutfits"
import { MOST_A_DAY, SELFIE_SIDE } from "../outfits/WearCalendar"
import { usePendingUploads } from "../PendingUploadsContext"
import { smallJpeg, uploadImage } from "../photoPipeline"
import { useObjectUrl } from "../useObjectUrl"
import { smallBack, smallFront } from "../smallPhotos"
import { TilePicture, tileClass } from "./Post"
import { doneButton, field, fieldName, note, Problem, Reacting, Setting, useAttempt } from "./parts"
import { makeToPost, type Kind, type Posting } from "./postAsked"

// NEW POST: a piece or an outfit out of the closet, or a new one, then a
// caption for it if you like (convex/posts.ts), and for an outfit, a selfie in
// it to go beside it, and the day it was worn: it's marked worn then on the
// calendar, with the selfie, unless that's switched off. The demo's pieces
// aren't offered, nor outfits with one in: they're not yours to post.

const KINDS = ["OUTFITS", "CLOTHES"] as const
// What people can do with it, as it was for the last one. Kept in this browser.
const useCanLike = storedSetting<boolean>("postLikes", true, (stored) => stored !== "false")
const useCanRate = storedSetting<boolean>("postStars", false, (stored) => stored === "true")
const useOnCalendar = storedSetting<boolean>("postWorn", true, (stored) => stored !== "false")
// An outfit marked worn within this long is taken to have been worn then, so
// posting it a day or two later doesn't count it twice.
const LATELY_MS = 7 * 24 * 60 * 60 * 1000

type Choice = {
  of: { itemId: Id<"items"> } | { outfitId: Id<"outfits"> }
  id: string
  title: string
  picture: React.ReactNode
  /** An outfit's: when it was last marked worn. */
  lastWornAt?: number
}

/** The day an outfit's marked worn on, till another's picked. */
const dayWorn = ({ lastWornAt = 0 }: Choice) => dayOf(Date.now() - lastWornAt < LATELY_MS ? new Date(lastWornAt) : new Date())

export function NewPostSheet({ first, pick, day: wornDay, onClose }: Posting & { onClose: () => void }) {
  const pathname = usePathname()
  const { pendingUploads } = usePendingUploads()
  const items = useDeviceQuery(api.items.getAllItems)
  const outfits = useOutfits()
  const posted = useDeviceQuery(api.posts.posted)
  const add = useDeviceMutation(api.posts.add)
  const generateUploadUrl = useDeviceMutation(api.items.generateUploadUrl)
  const discardUploads = useDeviceMutation(api.backup.discardUploads)
  const { busy, problem, setProblem, attempt } = useAttempt()
  const form = useId()
  const [kind, setKind] = useState<Kind>(first)
  const [choice, setChoice] = useState<Choice | null>(null)
  const [caption, setCaption] = useState("")
  const [selfie, setSelfie] = useState<File | null>(null)
  const [canLike, setCanLike] = useCanLike()
  const [canRate, setCanRate] = useCanRate()
  const [onCalendar, setOnCalendar] = useOnCalendar()
  const [day, setDay] = useState<string | null>(wornDay ?? null)

  const examples = new Set((items ?? []).filter((item) => item.example).map((item) => item._id as string))
  const done = new Set<string>(posted ?? [])
  const choices: Choice[] =
    kind === "CLOTHES"
      ? (items ?? [])
          .filter((item) => !item.example && (item.frontImageUrl || item.backImageUrl))
          .reverse()
          .map((item) => {
            const back = (item.backFirst || !item.frontImageUrl) && item.backImageUrl
            const title = item.name ?? item.code
            return {
              of: { itemId: item._id },
              id: item._id,
              title,
              picture: <TilePicture photo={back ? smallBack(item) : smallFront(item)} flip={!back && item.needsFlip} label="" />,
            }
          })
      : (outfits ?? [])
          .filter((outfit) => outfit.pieces.some((piece) => piece.frontImageUrl) && !outfit.pieces.some((piece) => examples.has(piece._id)))
          .map((outfit) => ({
            of: { outfitId: outfit._id },
            id: outfit._id,
            title: titleOf(outfit),
            lastWornAt: outfit.lastWornAt,
            picture: <TilePicture pieces={outfit.pieces} picture={outfit.pictureUrl} label="" />,
          }))
  const loading = items === undefined || outfits === undefined || posted === undefined

  // Come back with an outfit just made for it, or opened for one: it's the
  // one, unless it can't be posted after all.
  const [picked, setPicked] = useState(false)
  if (pick && !picked && !loading) {
    setPicked(true)
    const made = choices.find(({ id }) => id === pick)
    if (made) setChoice(made)
    else setProblem("That outfit has an example piece in it, so it can't be posted.")
  }

  async function post(chosen: Choice) {
    const { of } = chosen
    const wornOn = "outfitId" in of && onCalendar ? { day: day ?? dayWorn(chosen), tzOffset: new Date().getTimezoneOffset() } : undefined
    if (!selfie || !("outfitId" in of)) {
      await add({ ...of, caption, canLike, canRate, wornOn })
      return
    }
    // Shrunk here first, which leaves where it was taken behind too. The
    // calendar's is a copy of its own: either can go without the other.
    const photo = await smallJpeg(selfie, SELFIE_SIDE)
    const uploaded: Id<"_storage">[] = []
    try {
      for (let i = 0; i < (wornOn ? 2 : 1); i++) uploaded.push(await uploadImage(generateUploadUrl, photo))
      await add({ ...of, caption, canLike, canRate, selfie: uploaded[0], wornOn: wornOn && { ...wornOn, selfie: uploaded[1] } })
    } catch (error) {
      // Not left behind in storage for nothing.
      if (uploaded.length > 0) discardUploads({ storageIds: uploaded }).catch(() => {})
      throw error
    }
  }

  return (
    <Sheet title="NEW POST" onClose={onClose} width="sm:w-[520px]">
      {(close) =>
        choice ? (
          <form
            id={form}
            data-swipe
            onSubmit={async (event) => {
              event.preventDefault()
              if (await attempt("post", () => post(choice))) close()
            }}
            className="flex flex-col gap-5 pb-1"
          >
            <button
              type="button"
              data-back
              onClick={() => {
                setChoice(null)
                setSelfie(null)
                setDay(null)
                setProblem(null)
              }}
              className="-ml-1.5 flex min-h-9 items-center gap-1 self-start text-[10px] tracking-[0.2em] text-black/55 hover:text-black dark:text-white/55 dark:hover:text-white"
            >
              <ChevronLeftIcon className="h-4 w-4" />
              PICK SOMETHING ELSE
            </button>
            {"outfitId" in choice.of ? (
              <div className="flex flex-col gap-3">
                <span className="text-[14px] leading-snug tracking-[0.12em]">{choice.title}</span>
                <div className="grid max-w-[312px] grid-cols-2 gap-3">
                  <span className={`${tileClass} pointer-events-none rounded-lg`}>{choice.picture}</span>
                  <SelfieTile selfie={selfie} onPick={setSelfie} disabled={busy !== null} />
                </div>
              </div>
            ) : (
              <div className="flex items-center gap-4">
                <span className={`${tileClass} pointer-events-none !w-28 shrink-0 rounded-lg`}>{choice.picture}</span>
                <span className="text-[14px] leading-snug tracking-[0.12em]">{choice.title}</span>
              </div>
            )}
            <label className="flex flex-col gap-2">
              <span className={fieldName}>CAPTION</span>
              <textarea
                value={caption}
                onChange={(event) => setCaption(event.target.value)}
                maxLength={LONGEST_PROFILE.caption}
                rows={3}
                placeholder="OPTIONAL"
                className={`${field} resize-none py-2.5 leading-relaxed`}
              />
            </label>
            {/* Where it goes on the calendar, and what people can do with it. */}
            <div className="flex flex-col gap-5 border-y border-black/10 py-5 dark:border-white/10">
              {"outfitId" in choice.of && (
                <OnCalendar
                  outfitId={choice.of.outfitId}
                  on={onCalendar}
                  onSwitch={setOnCalendar}
                  day={day ?? dayWorn(choice)}
                  onDay={setDay}
                  selfie={selfie !== null}
                />
              )}
              <Reacting canLike={canLike} onLike={setCanLike} canRate={canRate} onRate={setCanRate} />
            </div>
            <HelpNote id="newPost">
              Shows its photos, name and brand{"outfitId" in choice.of ? ", its pieces and tags" : ""}. Never what it cost or how
              often it&apos;s worn.{selfie ? " Whoever can see your posts sees the selfie too." : ""}
            </HelpNote>
            <Foot>
              <Problem>{problem}</Problem>
              <button type="submit" form={form} disabled={busy !== null} className={doneButton}>
                {busy ? "POSTING…" : "POST"}
              </button>
            </Foot>
          </form>
        ) : (
          <div className="flex flex-col gap-4">
            <div role="group" aria-label="What to post" className="flex gap-0.5 rounded-lg border border-black/10 p-0.5 dark:border-white/10">
              {KINDS.map((option) => (
                <button
                  key={option}
                  type="button"
                  aria-pressed={kind === option}
                  onClick={() => setKind(option)}
                  className={`flex-1 rounded-md py-2 text-[10px] tracking-widest transition-colors duration-200 ${
                    kind === option
                      ? "bg-black text-white dark:bg-neutral-200 dark:text-black"
                      : "text-black/55 hover:text-black dark:text-white/50 dark:hover:text-white"
                  }`}
                >
                  {option}
                </button>
              ))}
            </div>
            {loading ? (
              <SkeletonPage label="Loading your closet" className="grid grid-cols-3 gap-1">
                {Array.from({ length: 9 }, (_, i) => (
                  <Skeleton key={i} className="aspect-[4/5]" />
                ))}
              </SkeletonPage>
            ) : (
              <>
                <Problem>{problem}</Problem>
                <ul className="grid grid-cols-3 gap-1">
                  {/* A new one first, which comes back here (./postAsked.ts). */}
                  <li>
                    <Link
                      href={makeToPost(kind, pathname)}
                      className="flex aspect-[4/5] w-full flex-col items-center justify-center gap-2.5 rounded-md border border-dashed border-black/30 text-black/70 transition-colors hover:border-black/55 hover:text-black dark:border-white/30 dark:text-white/75 dark:hover:border-white/55 dark:hover:text-white"
                    >
                      <AddIcon className="h-6 w-6" />
                      <span className="text-[10px] tracking-[0.16em]">{kind === "CLOTHES" ? "NEW PIECE" : "NEW OUTFIT"}</span>
                    </Link>
                  </li>
                  {/* Pieces on their way into the closet, till they can be posted. */}
                  {kind === "CLOTHES" &&
                    pendingUploads
                      .filter(({ itemId }) => itemId === null)
                      .map(({ localId }) => (
                        <li key={localId} role="status" className={`${tileClass} flex flex-col items-center justify-center gap-3 rounded-md`}>
                          <HangerDrawing className="breathe w-[40%]" />
                          <span className="text-[8px] tracking-[0.2em] text-black/60 dark:text-white/60">ADDING…</span>
                        </li>
                      ))}
                  {choices.map((option) => (
                    <li key={option.id}>
                      <button
                        type="button"
                        disabled={done.has(option.id)}
                        onClick={() => setChoice(option)}
                        aria-label={`${option.title}${done.has(option.id) ? " (posted)" : ""}`}
                        className={`${tileClass} rounded-md`}
                      >
                        <span className={done.has(option.id) ? "opacity-35" : ""}>{option.picture}</span>
                        {done.has(option.id) && (
                          <span className="absolute inset-x-0 bottom-2 text-center text-[8px] tracking-[0.2em] text-black/60 dark:text-white/60">POSTED</span>
                        )}
                      </button>
                    </li>
                  ))}
                </ul>
                {choices.length === 0 && (
                  <p className={`${note} text-center`}>
                    {kind === "CLOTHES" ? "Add a piece of your own to post it." : "Make an outfit of your own pieces to post it."}
                    {examples.size > 0 ? " The example pieces can't be posted." : ""}
                  </p>
                )}
              </>
            )}
          </div>
        )
      }
    </Sheet>
  )
}

/** ADD TO MY CALENDAR: the day an outfit's marked worn as it's posted, and whether it is. */
function OnCalendar({
  outfitId,
  on,
  onSwitch,
  day,
  onDay,
  selfie,
}: {
  outfitId: Id<"outfits">
  on: boolean
  onSwitch: (on: boolean) => void
  day: string
  onDay: (day: string) => void
  selfie: boolean
}) {
  const today = dayOf(new Date())
  const worn = useDeviceQuery(api.wears.getWears, on ? { from: day, to: day } : "skip")
  const already = worn?.find((wear) => wear.outfitId === outfitId)
  // Something about that day, rather than only what the switch does.
  const said = !on
    ? null
    : already
      ? `It's on your calendar that day already${selfie ? (already.selfieUrl ? ", with a selfie, which stays" : ". Your selfie goes with it") : ""}.`
      : worn && worn.length >= MOST_A_DAY
        ? "That day has all the outfits it can. Pick another."
        : null
  const step = (by: number) => {
    const [year, month, date] = day.split("-").map(Number)
    onDay(dayOf(new Date(year, month - 1, date + by)))
  }
  const arrow = "flex h-11 w-11 shrink-0 items-center justify-center text-black/70 transition-colors hover:text-black disabled:opacity-20 dark:text-white/70 dark:hover:text-white"
  return (
    <div className="flex flex-col gap-3">
      <Setting label="ADD TO MY CALENDAR" checked={on} onChange={onSwitch} help={said ? undefined : "worn"}>
        {said ?? (!on ? "It stays off your calendar." : `Marks it worn that day${selfie ? ", with your selfie" : ""}.`)}
      </Setting>
      {on && (
        <div className="flex items-center rounded-lg border border-black/15 dark:border-white/20">
          <button type="button" onClick={() => step(-1)} aria-label="The day before" className={arrow}>
            <ChevronLeftIcon className="h-5 w-5" />
          </button>
          <span className="relative flex h-11 min-w-0 flex-1 items-center justify-center gap-2.5 text-[12px] tracking-[0.14em]">
            <CalendarIcon className="h-[18px] w-[18px]" />
            {day === today ? "TODAY" : dayTitle(day, "short")}
            {/* Over it, unseen: the phone's own way to pick a date. */}
            <input
              type="date"
              value={day}
              max={today}
              min="2000-01-01"
              aria-label="The day it was worn"
              onChange={(event) => event.target.value && event.target.value <= today && onDay(event.target.value)}
              onClick={(event) => {
                try {
                  event.currentTarget.showPicker()
                } catch {}
              }}
              className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
            />
          </span>
          <button type="button" onClick={() => step(1)} disabled={day >= today} aria-label="The day after" className={arrow}>
            <ChevronRightIcon className="h-5 w-5" />
          </button>
        </div>
      )}
    </div>
  )
}

/** Beside the outfit: a selfie in it, or the way to take one. The phone offers its camera or its photos. */
function SelfieTile({ selfie, onPick, disabled }: { selfie: File | null; onPick: (selfie: File | null) => void; disabled: boolean }) {
  const input = useRef<HTMLInputElement>(null)
  const preview = useObjectUrl(selfie)
  return (
    <div className="relative">
      {/* Emptied after each pick, so the same photo counts again. */}
      <input
        ref={input}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(event) => {
          const file = event.target.files?.[0]
          event.target.value = ""
          if (file) onPick(file)
        }}
      />
      <button
        type="button"
        disabled={disabled}
        onClick={() => input.current?.click()}
        aria-label={selfie ? "Change the selfie" : "Add a selfie, if you like"}
        className={`flex aspect-[4/5] w-full flex-col items-center justify-center gap-2.5 overflow-hidden rounded-lg transition-colors ${
          preview
            ? "bg-black/[0.035] dark:bg-white/[0.05]"
            : "border border-dashed border-black/25 text-black/60 hover:border-black/45 hover:text-black dark:border-white/25 dark:text-white/60 dark:hover:border-white/45 dark:hover:text-white"
        }`}
      >
        {preview ? (
          <img src={preview} alt="Your selfie" className="h-full w-full object-cover" />
        ) : (
          <>
            <CameraIcon className="h-6 w-6" />
            <span className="flex flex-col gap-1 text-center">
              <span className="text-[10px] tracking-[0.18em]">ADD SELFIE</span>
              <span className="text-[10px] tracking-[0.12em] text-black/55 dark:text-white/50">OPTIONAL</span>
            </span>
          </>
        )}
      </button>
      {selfie && (
        <button
          type="button"
          disabled={disabled}
          onClick={() => onPick(null)}
          aria-label="Take the selfie off"
          className="absolute top-2 right-2 flex h-7 w-7 items-center justify-center rounded-full bg-white/90 text-black shadow-sm transition-colors hover:bg-white dark:bg-neutral-900/90 dark:text-white dark:hover:bg-neutral-900"
        >
          <CloseIcon className="h-3.5 w-3.5" />
        </button>
      )}
    </div>
  )
}
