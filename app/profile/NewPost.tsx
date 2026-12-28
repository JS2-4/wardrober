"use client"

import { useState } from "react"
import Link from "next/link"
import { api } from "@/convex/_generated/api"
import type { Id } from "@/convex/_generated/dataModel"
import { LONGEST_PROFILE } from "@/convex/profileRules"
import { useDeviceMutation, useDeviceQuery } from "@/contexts/device"
import { storedSetting } from "@/contexts/storedSetting"
import { Sheet } from "@/components/Sheet"
import { Skeleton, SkeletonPage } from "@/components/Skeleton"
import { ChevronLeftIcon } from "@/components/icons"
import { smallBack, smallFront } from "../smallPhotos"
import { TilePicture, tileClass } from "./Post"
import { doneButton, field, fieldName, note, Problem, Setting, useAttempt } from "./parts"

// NEW POST: a piece or an outfit out of the closet, then a caption for it if
// you like (convex/posts.ts). The demo's pieces aren't offered, nor outfits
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
  const { busy, problem, setProblem, attempt } = useAttempt()
  const [kind, setKind] = useState<Kind>(first)
  const [choice, setChoice] = useState<Choice | null>(null)
  const [caption, setCaption] = useState("")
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

  return (
    <Sheet title="NEW POST" onClose={onClose} width="sm:w-[520px]">
      {(close) =>
        choice ? (
          <form
            onSubmit={async (event) => {
              event.preventDefault()
              if (await attempt("post", () => add({ ...choice.of, caption, canLike, canRate }))) close()
            }}
            className="flex flex-col gap-5 pb-1"
          >
            <button
              type="button"
              onClick={() => {
                setChoice(null)
                setProblem(null)
              }}
              className="-ml-1.5 flex min-h-9 items-center gap-1 self-start text-[10px] tracking-[0.2em] text-black/55 hover:text-black dark:text-white/55 dark:hover:text-white"
            >
              <ChevronLeftIcon className="h-4 w-4" />
              PICK SOMETHING ELSE
            </button>
            <div className="flex items-center gap-4">
              <span className={`${tileClass} pointer-events-none !w-28 shrink-0 rounded-lg`}>{choice.picture}</span>
              <span className="text-[17px] leading-snug">{choice.title}</span>
            </div>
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
              HOW OFTEN IT&apos;S WORN.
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
