"use client"

import { useEffect, useState, type ReactNode } from "react"
import { useTheme } from "@/contexts/ThemeContext"
import { HelpNote } from "@/components/HelpNote"
import { HangerDrawing } from "@/components/icons"
import { Sheet } from "@/components/Sheet"
import type { NoteId } from "@/components/tipsLeft"
import { api } from "@/convex/_generated/api"
import { useDeviceQuery } from "@/contexts/device"
import { IPHONE_APP, siteOrigin } from "../address"
import { dayOf } from "../outfits/days"
import { saveFile } from "../saveFile"
import { postAddress } from "./openPost"
import { postTitle, type Post } from "./Post"
import { makePostPicture } from "./postPicture"
import { doneButton, note as noteClass, Problem, softButton } from "./parts"

const profileUrl = (username: string) => `${siteOrigin()}/u/${encodeURIComponent(username)}`

// SHARE PROFILE: its link, which opens the same page for everyone
// (app/u/[username]/page.web.tsx) and shows each what they can see of it.
export function ShareProfileSheet({ username, isPrivate, own, onClose }: { username: string; isPrivate: boolean; own: boolean; onClose: () => void }) {
  return (
    <ShareSheet title="SHARE PROFILE" url={profileUrl(username)} of="this profile" says={`${username} on Wardrober`} note="shareProfile" onClose={onClose}>
      {own
        ? isPrivate
          ? "Your profile is private, so this link shows your name, photo, banner and log streak. Only followers you approve see your posts."
          : "Anyone with this link can see your posts."
        : "The link shows each person only what they can see of this profile."}
    </ShareSheet>
  )
}

// SHARE POST: the same link, opened at the post. It's seen by whoever can see
// the profile it's on, and no one else. And, for one of your own, the picture
// of it, to save: nobody else's is yours to take out of here.
export function SharePostSheet({ post, username, isPrivate, onClose }: { post: Post; username: string; isPrivate: boolean; onClose: () => void }) {
  const own = !!post.source
  return (
    <ShareSheet title="SHARE POST" url={`${profileUrl(username)}${postAddress(post._id)}`} of="this post" says={`${postTitle(post)}, from ${username} on Wardrober`} note={isPrivate ? null : "sharePost"} onClose={onClose} after={own && <SavePicture post={post} />}>
      {own
        ? isPrivate
          ? "Your profile is private, so only followers you approve can open this post."
          : "Anyone with this link can see this post, and the rest of your profile."
        : isPrivate
          ? "This profile is private, so only its followers can open this post."
          : "Anyone with this link can see this post."}
    </ShareSheet>
  )
}

const DAY_MS = 24 * 60 * 60 * 1000

/**
 * The day an outfit's post is for, off your calendar: "JAN 2, 2027". null if
 * there isn't one, or for a piece, and undefined while it's on its way. It's
 * looked for in the months before it was posted, and the one after.
 */
function useDayWorn(post: Post): string | null | undefined {
  const outfit = post.kind === "OUTFIT" ? post.source : null
  const near = (days: number) => dayOf(new Date(post.createdAt + days * DAY_MS))
  const worn = useDeviceQuery(api.wears.getWears, outfit ? { from: near(-120), to: near(31) } : "skip")
  if (!outfit) return null
  const day = worn?.find((wear) => wear.outfitId === outfit && wear.posted)?.day
  if (!day) return worn && null
  const [year, month, date] = day.split("-").map(Number)
  return new Date(year, month - 1, date).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" }).toUpperCase()
}

/** SAVE IMAGE, and what it saves (./postPicture.ts): made as the sheet opens, since a phone only takes one that's there when it's tapped. */
function SavePicture({ post }: { post: Post }) {
  // As it was as this opened: it's made once.
  const [of] = useState(post)
  const { darkMode } = useTheme()
  const day = useDayWorn(of)
  const [made, setMade] = useState<{ file: File; url: string } | null>(null)
  const [problem, setProblem] = useState<string | null>(null)
  const [turn, setTurn] = useState(0)
  useEffect(() => {
    if (day === undefined) return
    let over = false
    let url: string | null = null
    makePostPicture(of, { dark: darkMode, day }).then(
      (file) => {
        if (over) return
        url = URL.createObjectURL(file)
        setMade({ file, url })
      },
      (error) => {
        console.warn("Couldn't make the post's picture:", error)
        if (!over) setProblem("The image couldn't be made. Check your connection and try again.")
      }
    )
    return () => {
      over = true
      if (url) URL.revokeObjectURL(url)
    }
  }, [of, darkMode, day, turn])

  async function press() {
    setProblem(null)
    if (!made) return setTurn(turn + 1)
    // The app has nowhere of its own to put one.
    if (IPHONE_APP && !navigator.canShare?.({ files: [made.file] })) return setProblem("This iPhone can't save it from here. Open the post on wardrober.app to save it.")
    await saveFile(made.file)
  }

  return (
    <div className="flex items-center gap-4 border-t border-black/10 pt-4 dark:border-white/10">
      <span className="relative block aspect-[4/5] w-[112px] shrink-0 overflow-hidden rounded-lg bg-black/[0.04] dark:bg-white/[0.06]">
        {made ? (
          <img key={made.url} src={made.url} alt="The image that's saved" className="animate-pop-in absolute inset-0 h-full w-full object-cover motion-reduce:animate-none" />
        ) : (
          <span className="absolute inset-0 flex items-center justify-center">{!problem && <HangerDrawing className="breathe w-[34%]" />}</span>
        )}
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-3">
        <button type="button" onClick={press} disabled={!made && !problem} className={`${softButton} h-12 w-full`}>
          {made ? "SAVE IMAGE" : problem ? "TRY AGAIN" : "MAKING IT…"}
        </button>
        {problem ? <Problem>{problem}</Problem> : <span className={noteClass}>To keep, or to post somewhere else.</span>}
      </span>
    </div>
  )
}

function ShareSheet({
  title,
  url,
  of,
  says,
  note,
  onClose,
  after,
  children,
}: {
  title: string
  url: string
  /** What the link's to, for a screen reader. */
  of: string
  /** What goes with it, sent by SHARE…. */
  says: string
  /** The note it's in, which can be put away; null for what's always to be said. */
  note: NoteId | null
  onClose: () => void
  after?: ReactNode
  /** Who can see it. */
  children: string
}) {
  const [copied, setCopied] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const canShare = typeof navigator.share === "function"

  async function copy() {
    try {
      await navigator.clipboard.writeText(url)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      setProblem("Select the link above to copy it.")
    }
  }

  return (
    <Sheet title={title} onClose={onClose}>
      <div className="flex flex-col gap-4 pb-1">
        {note ? <HelpNote id={note}>{children}</HelpNote> : <p className={noteClass}>{children}</p>}
        <input
          readOnly
          value={url}
          aria-label={`Link to ${of}`}
          onFocus={(event) => event.currentTarget.select()}
          className="h-11 min-w-0 rounded-lg border border-black/15 bg-black/[0.03] px-3 font-mono text-xs text-black outline-none dark:border-white/15 dark:bg-white/[0.05] dark:text-white"
        />
        <Problem>{problem}</Problem>
        <button type="button" onClick={copy} className={doneButton}>
          {copied ? "COPIED" : "COPY LINK"}
        </button>
        {canShare && (
          <button type="button" onClick={() => navigator.share({ title: says, url }).catch(() => {})} className={`${softButton} h-12`}>
            SHARE…
          </button>
        )}
        {after}
      </div>
    </Sheet>
  )
}
