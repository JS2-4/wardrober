"use client"

import { useState } from "react"
import { ConvexError } from "convex/values"
import { HelpNote } from "@/components/HelpNote"
import type { NoteId } from "@/components/tipsLeft"

// What the profile's parts share: how its buttons and notes look, a person's
// picture, and running something that might not work.

// Side by side under the top of a profile, soft and filled.
export const softButton =
  "flex h-10 items-center justify-center rounded-lg bg-black/[0.055] px-4 text-[11px] tracking-[0.14em] whitespace-nowrap transition-colors hover:bg-black/[0.1] disabled:opacity-40 dark:bg-white/[0.11] dark:hover:bg-white/[0.17]"
export const filledButton =
  "flex h-10 items-center justify-center rounded-lg bg-black px-4 text-[11px] tracking-[0.14em] whitespace-nowrap text-white transition-opacity hover:opacity-85 disabled:opacity-40 dark:bg-white dark:text-black"
// The one that finishes a form.
export const doneButton =
  "flex min-h-12 w-full items-center justify-center rounded-lg bg-black text-xs tracking-[0.2em] text-white transition-opacity hover:opacity-85 disabled:opacity-40 dark:bg-white dark:text-black"
export const quietButton =
  "min-h-11 text-[10px] tracking-[0.2em] text-black/55 transition-colors hover:text-black disabled:opacity-40 dark:text-white/50 dark:hover:text-white"
export const note = "sentence text-black/60 dark:text-white/60"
/** What the feed ends with, in capitals, at the size of SETTINGS' (app/globals.css). */
export const caughtUp = `${note} text-center text-[11px] tracking-[0.08em]`
export const fieldName = "text-[11px] tracking-[0.2em] text-black/55 dark:text-white/50"
export const field =
  "min-w-0 rounded-lg border border-black/15 bg-transparent px-3 text-base text-black outline-none placeholder:text-black/55 focus:border-black/40 sm:text-sm dark:border-white/15 dark:text-white dark:placeholder:text-white/50 dark:focus:border-white/40"

// Small, with room round it to be tapped: 44px of it, whatever its size.
export const tapRoom = "relative after:absolute after:top-1/2 after:left-1/2 after:h-11 after:w-full after:min-w-11 after:-translate-1/2"

/** Someone's picture, or their initial. */
export function Avatar({ username, url, className }: { username: string; url: string | null; className: string }) {
  return url ? (
    <img src={url} alt="" className={`shrink-0 rounded-full border border-black/10 object-cover dark:border-white/10 ${className}`} />
  ) : (
    <span
      aria-hidden
      className={`flex shrink-0 items-center justify-center rounded-full border border-black/10 bg-black/[0.04] font-light text-black/55 uppercase dark:border-white/10 dark:bg-white/[0.07] dark:text-white/50 ${className}`}
    >
      {username.replace(/[._]/g, "").slice(0, 1)}
    </span>
  )
}

/**
 * Runs one thing at a time, and has what to say if it doesn't work: the
 * server's own reason, where it gave one.
 */
export function useAttempt() {
  const [busy, setBusy] = useState<string | null>(null)
  const [problem, setProblem] = useState<string | null>(null)
  async function attempt(what: string, work: () => Promise<unknown>): Promise<boolean> {
    setBusy(what)
    setProblem(null)
    try {
      await work()
      return true
    } catch (caught) {
      const said = caught instanceof ConvexError && typeof caught.data === "string" ? caught.data : null
      if (!said) console.error(caught)
      setProblem(said ? `${said}.` : "That didn't work. Try again.")
      return false
    } finally {
      setBusy(null)
    }
  }
  return { busy, problem, setProblem, attempt }
}

export function Problem({ children }: { children: string | null }) {
  if (!children) return null
  return (
    <p role="alert" className="sentence text-red-600 dark:text-red-400">
      {children}
    </p>
  )
}

/** A switch, on or off. `label` for one with no words of its own in a <label> round it. */
export function Switch({ label, checked, disabled, onChange }: { label?: string; checked: boolean; disabled?: boolean; onChange: (next: boolean) => void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`relative h-6 w-11 shrink-0 rounded-full transition-colors duration-200 after:absolute after:-inset-2.5 ${
        checked ? "bg-black dark:bg-white" : "bg-black/15 dark:bg-white/15"
      }`}
    >
      <span
        className={`absolute top-0.5 left-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform duration-200 dark:bg-neutral-900 ${
          checked ? "translate-x-5" : "translate-x-0"
        }`}
      />
    </button>
  )
}

/** A setting with a switch, and what it does under it: a note that can be hidden, if it's `help`. */
export function Setting({ label, checked, onChange, help, children }: { label: string; checked: boolean; onChange: (next: boolean) => void; help?: NoteId; children: React.ReactNode }) {
  return (
    <div data-setting={label} className="flex flex-col gap-2">
      <label className="flex items-center justify-between gap-4 text-xs tracking-widest">
        {label}
        <Switch checked={checked} onChange={onChange} />
      </label>
      {help ? <HelpNote id={help}>{children}</HelpNote> : children && <p className={note}>{children}</p>}
    </div>
  )
}

/**
 * What people can do with a post: like it, give it stars, or neither. Turned
 * off on one that has some (`likes`, `ratings`), they're kept out of sight.
 */
export function Reacting({
  canLike,
  onLike,
  canRate,
  onRate,
  likes = 0,
  ratings = 0,
}: {
  canLike: boolean
  onLike: (next: boolean) => void
  canRate: boolean
  onRate: (next: boolean) => void
  likes?: number
  ratings?: number
}) {
  // That there are some isn't only help: it's there whether or not that is.
  const kept = (count: number, one: string) =>
    count > 0 && <p className={`${note} -mt-3`}>{`Its ${count === 1 ? one : `${count} ${one}s`} ${count === 1 ? "is" : "are"} hidden, and back if you turn this on again.`}</p>
  return (
    <>
      <Setting label="LIKES" checked={canLike} onChange={onLike} help="likes">
        {canLike ? "People can like it, and see how many do." : "Nobody can like it."}
      </Setting>
      {!canLike && kept(likes, "like")}
      <Setting label="STAR RATINGS" checked={canRate} onChange={onRate} help="stars">
        {canRate ? "People can give it 1 to 5 stars. Only you see them." : "Nobody can rate it."}
      </Setting>
      {!canRate && kept(ratings, "rating")}
    </>
  )
}
