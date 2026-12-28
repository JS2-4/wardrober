"use client"

import { useState } from "react"
import { Sheet } from "@/components/Sheet"
import { profileHref } from "./People"
import { doneButton, note, Problem, softButton } from "./parts"

// SHARE PROFILE: its link, which opens the same page for everyone
// (app/u/[username]/page.tsx) and shows each what they can see of it.
export function ShareProfileSheet({ username, isPrivate, own, onClose }: { username: string; isPrivate: boolean; own: boolean; onClose: () => void }) {
  const url = `${window.location.origin}${profileHref(username)}`
  const [copied, setCopied] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const canShare = typeof navigator.share === "function"

  async function copy() {
    try {
      await navigator.clipboard.writeText(url)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      setProblem("SELECT THE LINK ABOVE TO COPY IT")
    }
  }

  return (
    <Sheet title="SHARE PROFILE" onClose={onClose}>
      <div className="flex flex-col gap-4 pb-1">
        <p className={note}>
          {own
            ? isPrivate
              ? "YOUR PROFILE IS PRIVATE, SO THIS LINK SHOWS YOUR NAME, PHOTO AND BIO. YOUR POSTS TAKE FOLLOWING YOU, AND YOU SAYING YES."
              : "ANYONE WITH THIS LINK CAN SEE YOUR POSTS."
            : "THE LINK SHOWS EACH PERSON ONLY WHAT THEY CAN SEE OF THIS PROFILE."}
        </p>
        <input
          readOnly
          value={url}
          aria-label="Link to this profile"
          onFocus={(event) => event.currentTarget.select()}
          className="h-11 min-w-0 rounded-lg border border-black/15 bg-black/[0.03] px-3 font-mono text-xs text-black outline-none dark:border-white/15 dark:bg-white/[0.05] dark:text-white"
        />
        <Problem>{problem}</Problem>
        <button type="button" onClick={copy} className={doneButton}>
          {copied ? "COPIED" : "COPY LINK"}
        </button>
        {canShare && (
          <button
            type="button"
            onClick={() => navigator.share({ title: `${username} on Wardrober`, url }).catch(() => {})}
            className={`${softButton} h-12`}
          >
            SHARE…
          </button>
        )}
      </div>
    </Sheet>
  )
}
