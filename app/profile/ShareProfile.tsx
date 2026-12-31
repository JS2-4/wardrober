"use client"

import { useState } from "react"
import { HelpNote } from "@/components/HelpNote"
import { Sheet } from "@/components/Sheet"
import { siteOrigin } from "../address"
import { doneButton, Problem, softButton } from "./parts"

// SHARE PROFILE: its link, which opens the same page for everyone
// (app/u/[username]/page.web.tsx) and shows each what they can see of it.
export function ShareProfileSheet({ username, isPrivate, own, onClose }: { username: string; isPrivate: boolean; own: boolean; onClose: () => void }) {
  const url = `${siteOrigin()}/u/${encodeURIComponent(username)}`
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
    <Sheet title="SHARE PROFILE" onClose={onClose}>
      <div className="flex flex-col gap-4 pb-1">
        <HelpNote id="shareProfile">
          {own
            ? isPrivate
              ? "Your profile is private, so this link shows your name, photo, banner and bio. Only followers you approve see your posts."
              : "Anyone with this link can see your posts."
            : "The link shows each person only what they can see of this profile."}
        </HelpNote>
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
