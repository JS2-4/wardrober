"use client"

import { useEffect, useState, type ReactNode } from "react"
import { clearsPhoneNav } from "@/components/PhoneNav"
import { note, softButton } from "../profile/parts"

// What the feed's two tabs share: the column they're in, and what they say
// when there's nothing to show.

export const width = "mx-auto w-full max-w-[520px] px-5 sm:px-0"
export const column = `${width} ${clearsPhoneNav}`

/** A quiet word in the middle of a tab, and what to do about it. */
export function Quiet({ icon, title, children, action }: { icon: ReactNode; title: string; children: ReactNode; action?: ReactNode }) {
  return (
    <div className="animate-fade-in mx-auto flex max-w-[320px] flex-col items-center pt-14 text-center">
      <span className="flex h-14 w-14 items-center justify-center rounded-full border border-black/20 text-black/75 dark:border-white/25 dark:text-white/80">{icon}</span>
      <h2 className="pt-5 text-[13px] tracking-[0.14em]">{title}</h2>
      <p className={`${note} pt-2 text-balance`}>{children}</p>
      {action && <div className="flex w-full flex-col items-center pt-6">{action}</div>}
    </div>
  )
}

/** Something that didn't load, or is taking its time about it. */
export function DidntLoad({ what, slow = false, onRetry }: { what: string; slow?: boolean; onRetry: () => void }) {
  return (
    <div role="alert" className="mx-auto flex max-w-[320px] flex-col items-center gap-5 pt-14 text-center">
      <p className={note}>{slow ? `${what} is taking a while. Check your connection.` : `${what} didn't load. Check your connection and try again.`}</p>
      <button type="button" onClick={onRetry} className={`${softButton} h-11!`}>
        TRY AGAIN
      </button>
    </div>
  )
}

/** Whether something's been on its way for longer than it should take. */
export function useSlow(loading: boolean, afterMs = 8000): boolean {
  const [slow, setSlow] = useState(false)
  useEffect(() => {
    if (!loading) return
    const timer = setTimeout(() => setSlow(true), afterMs)
    return () => {
      clearTimeout(timer)
      setSlow(false)
    }
  }, [loading, afterMs])
  return loading && slow
}
