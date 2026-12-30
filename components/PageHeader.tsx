"use client"

import { useState, type ReactNode } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { isGoingBack } from "./asLeft"
import { ChevronLeftIcon } from "./icons"

// The top of a page that's only read, and how what's under it comes in:
// PRIVACY, TERMS and ACCESSIBILITY (./PolicyPage.tsx), and the reports. ‹ goes
// back to wherever it was opened from, and stays at the top however far down
// it's read.
export function PageHeader({ title }: { title?: string }) {
  const router = useRouter()
  return (
    <header className="sticky top-[env(safe-area-inset-top,0px)] z-10 grid h-[60px] shrink-0 grid-cols-[1fr_auto_1fr] items-center bg-white px-3 sm:h-[72px] sm:px-6 dark:bg-neutral-950">
      <button
        type="button"
        data-back
        // Opened by its link, or in a tab of its own, there's nothing to go back to.
        onClick={() => (window.history.length > 1 ? router.back() : router.push("/"))}
        aria-label="Back"
        className="flex h-11 w-11 items-center justify-center"
      >
        <ChevronLeftIcon className="h-6 w-6" />
      </button>
      {title ? (
        <h1 className="text-center text-sm tracking-[0.2em] sm:text-xs">{title}</h1>
      ) : (
        <Link href="/" className="py-2 text-xs tracking-[0.3em]">
          WARDROBER
        </Link>
      )}
    </header>
  )
}

/** In from the right, as a page further in does, and from the left when it's gone back to. */
export function PageIn({ className = "", children }: { className?: string; children: ReactNode }) {
  const [back] = useState(isGoingBack)
  return <div className={`${back ? "tab-from-left" : "tab-from-right"} ${className}`}>{children}</div>
}
