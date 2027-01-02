"use client"

import { useState } from "react"
import { HelpNote } from "@/components/HelpNote"
import { Sheet } from "@/components/Sheet"
import type { NoteId } from "@/components/tipsLeft"
import { siteOrigin } from "../address"
import { postAddress } from "./openPost"
import { postTitle, type Post } from "./Post"
import { doneButton, note as noteClass, Problem, softButton } from "./parts"

const profileUrl = (username: string) => `${siteOrigin()}/u/${encodeURIComponent(username)}`

// SHARE PROFILE: its link, which opens the same page for everyone
// (app/u/[username]/page.web.tsx) and shows each what they can see of it.
export function ShareProfileSheet({ username, isPrivate, own, onClose }: { username: string; isPrivate: boolean; own: boolean; onClose: () => void }) {
  return (
    <ShareSheet title="SHARE PROFILE" url={profileUrl(username)} of="this profile" says={`${username} on Wardrober`} note="shareProfile" onClose={onClose}>
      {own
        ? isPrivate
          ? "Your profile is private, so this link shows your name, photo, banner and bio. Only followers you approve see your posts."
          : "Anyone with this link can see your posts."
        : "The link shows each person only what they can see of this profile."}
    </ShareSheet>
  )
}

// SHARE POST: the same link, opened at the post. It's seen by whoever can see
// the profile it's on, and no one else.
export function SharePostSheet({ post, username, isPrivate, onClose }: { post: Post; username: string; isPrivate: boolean; onClose: () => void }) {
  const own = !!post.source
  return (
    <ShareSheet title="SHARE POST" url={`${profileUrl(username)}${postAddress(post._id)}`} of="this post" says={`${postTitle(post)}, from ${username} on Wardrober`} note={isPrivate ? null : "sharePost"} onClose={onClose}>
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

function ShareSheet({
  title,
  url,
  of,
  says,
  note,
  onClose,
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
      </div>
    </Sheet>
  )
}
