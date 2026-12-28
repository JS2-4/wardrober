"use client"

import { useRef, useState } from "react"
import Link from "next/link"
import { api } from "@/convex/_generated/api"
import type { Id } from "@/convex/_generated/dataModel"
import { LONGEST_PROFILE } from "@/convex/profileRules"
import { useDeviceMutation, useDeviceQuery } from "@/contexts/device"
import { storedSetting } from "@/contexts/storedSetting"
import { Sheet } from "@/components/Sheet"
import { Skeleton, SkeletonPage } from "@/components/Skeleton"
import { CameraIcon, ChevronLeftIcon, CloseIcon } from "@/components/icons"
import { SELFIE_SIDE } from "../outfits/WearCalendar"
import { smallJpeg, uploadImage } from "../photoPipeline"
import { useObjectUrl } from "../useObjectUrl"
import { smallBack, smallFront } from "../smallPhotos"
import { TilePicture, tileClass } from "./Post"
import { doneButton, field, fieldName, note, Problem, Setting, useAttempt } from "./parts"

// NEW POST: a piece or an outfit out of the closet, then a caption for it if
// you like (convex/posts.ts), and for an outfit, a selfie in it to go beside
// it. The demo's pieces aren't offered, nor outfits
// with one in: they're not yours to post.

const KINDS = ["OUTFITS", "CLOTHES"] as const
export type Kind = (typeof KINDS)[number]
// What people can do with it, as it was for the last one. Kept in this browser.
const useCanLike = storedSetting<boolean>("postLikes", true, (stored) => stored !== "false")
const useCanRate = storedSetting<boolean>("postStars", false, (stored) => stored === "true")

type Choice = {
  of: { itemId: Id<"items"> } | { outfitId: Id<"outfits"> }
  id: string
  title: string
  picture: React.ReactNode
}

export function NewPostSheet({ first, onClose }: { first: Kind; onClose: () => void }) {
  const items = useDeviceQuery(api.items.getAllItems)
  const outfits = useDeviceQuery(api.outfits.getAllOutfits)
  const posted = useDeviceQuery(api.posts.posted)
  const add = useDeviceMutation(api.posts.add)
  const generateUploadUrl = useDeviceMutation(api.items.generateUploadUrl)
  const discardUploads = useDeviceMutation(api.backup.discardUploads)
  const { busy, problem, setProblem, attempt } = useAttempt()
  const [kind, setKind] = useState<Kind>(first)
  const [choice, setChoice] = useState<Choice | null>(null)
  const [caption, setCaption] = useState("")
  const [selfie, setSelfie] = useState<File | null>(null)
  const [canLike, setCanLike] = useCanLike()
  const [canRate, setCanRate] = useCanRate()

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
            title: outfit.name ?? "Untitled outfit",
            picture: <TilePicture pieces={outfit.pieces} picture={outfit.pictureUrl} label="" />,
          }))
  const loading = items === undefined || outfits === undefined || posted === undefined

  async function post({ of }: Choice) {
    if (!selfie || !("outfitId" in of)) {
      await add({ ...of, caption, canLike, canRate })
      return
    }
    // Shrunk here first, which leaves where it was taken behind too.
    const uploaded = await uploadImage(generateUploadUrl, await smallJpeg(selfie, SELFIE_SIDE))
    try {
      await add({ ...of, caption, canLike, canRate, selfie: uploaded })
    } catch (error) {
      // Not left behind in storage for nothing.
      discardUploads({ storageIds: [uploaded] }).catch(() => {})
      throw error
    }
  }

  return (
    <Sheet title="NEW POST" onClose={onClose} width="sm:w-[520px]">
      {(close) =>
        choice ? (
          <form
            onSubmit={async (event) => {
              event.preventDefault()
              if (await attempt("post", () => post(choice))) close()
            }}
            className="flex flex-col gap-5 pb-1"
          >
            <button
              type="button"
              onClick={() => {
                setChoice(null)
                setSelfie(null)
                setProblem(null)
              }}
              className="-ml-1.5 flex min-h-9 items-center gap-1 self-start text-[10px] tracking-[0.2em] text-black/55 hover:text-black dark:text-white/55 dark:hover:text-white"
            >
              <ChevronLeftIcon className="h-4 w-4" />
              PICK SOMETHING ELSE
            </button>
            {"outfitId" in choice.of ? (
              <div className="flex flex-col gap-3">
                <span className="text-[17px] leading-snug">{choice.title}</span>
                <div className="grid max-w-[312px] grid-cols-2 gap-3">
                  <span className={`${tileClass} pointer-events-none rounded-lg`}>{choice.picture}</span>
                  <SelfieTile selfie={selfie} onPick={setSelfie} disabled={busy !== null} />
                </div>
              </div>
            ) : (
              <div className="flex items-center gap-4">
                <span className={`${tileClass} pointer-events-none !w-28 shrink-0 rounded-lg`}>{choice.picture}</span>
                <span className="text-[17px] leading-snug">{choice.title}</span>
              </div>
            )}
            <label className="flex flex-col gap-2">
              <span className={fieldName}>CAPTION</span>
              <textarea
                value={caption}
                onChange={(event) => setCaption(event.target.value)}
                maxLength={LONGEST_PROFILE.caption}
                rows={3}
                placeholder="Optional"
                className={`${field} resize-none py-2.5 leading-relaxed`}
              />
            </label>
            {/* What people can do with it. */}
            <div className="flex flex-col gap-5 border-y border-black/10 py-5 dark:border-white/10">
              <Setting label="LIKES" checked={canLike} onChange={setCanLike}>
                {canLike ? "PEOPLE CAN LIKE IT, AND SEE HOW MANY DO." : "NOBODY CAN LIKE IT."}
              </Setting>
              <Setting label="STAR RATINGS" checked={canRate} onChange={setCanRate}>
                {canRate ? "PEOPLE CAN GIVE IT 1 TO 5 STARS. ONLY YOU SEE THEM." : "NOBODY CAN RATE IT."}
              </Setting>
            </div>
            <p className={note}>
              SHOWS ITS PHOTOS, NAME AND BRAND{choice.of && "outfitId" in choice.of ? ", ITS PIECES AND TAGS" : ""}. NEVER WHAT IT COST OR
              HOW OFTEN IT&apos;S WORN.{selfie ? " WHOEVER CAN SEE YOUR POSTS SEES THE SELFIE TOO." : ""}
            </p>
            <Problem>{problem}</Problem>
            <button type="submit" disabled={busy !== null} className={doneButton}>
              {busy ? "POSTING…" : "POST"}
            </button>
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
                      : "text-black/50 hover:text-black dark:text-white/50 dark:hover:text-white"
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
            ) : choices.length === 0 ? (
              <div className="flex flex-col items-center gap-4 py-10 text-center">
                <p className={note}>
                  {kind === "CLOTHES"
                    ? "ADD A PIECE OF YOUR OWN TO POST IT."
                    : "MAKE AN OUTFIT OF YOUR OWN PIECES TO POST IT."}
                  {examples.size > 0 ? " THE EXAMPLE PIECES CAN'T BE." : ""}
                </p>
                <Link href={kind === "CLOTHES" ? "/?add=1" : "/outfits/new"} className="text-[11px] tracking-[0.2em] underline underline-offset-4">
                  {kind === "CLOTHES" ? "ADD A PIECE" : "NEW OUTFIT"}
                </Link>
              </div>
            ) : (
              <ul className="grid grid-cols-3 gap-1">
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
            )}
          </div>
        )
      }
    </Sheet>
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
              <span className="text-[10px] tracking-[0.12em] text-black/45 dark:text-white/45">OPTIONAL</span>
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
