"use client"

import Link from "next/link"
import { useLayoutEffect, useRef, useState } from "react"
import { FloatingAddButton } from "./FloatingAddButton"
import { FeedIcon, PersonIcon } from "./icons"

// On a phone, the way between the app's sections: a pill of glass floating
// over the bottom of the page, with WARDROBE and OUTFITS, the add button in
// the middle, then FEED and PROFILE, in place of the slide-out menu
// (MenuPanel), which wider screens keep. ANALYTICS is at the top of WARDROBE,
// SETTINGS at the top of PROFILE, and SIZING HELP in SETTINGS.
//
// Icons only: each one's name is for a screen reader. The page you're on (the
// one that leads to it, for a page that isn't one of the four: WARDROBE for
// ANALYTICS) has a smaller pill behind its icon, which slides to the next one
// as you tap it. Nothing else in the bar ever moves. The add button
// (FloatingAddButton) is ADD ITEM on WARDROBE, NEW OUTFIT on OUTFITS and NEW
// POST on FEED and PROFILE, and dimmed on the pages with nothing to add from
// it. Each page renders the bar with its own add action, and pads its
// scrolling content with clearsPhoneNav so the last of it clears the bar.

export type NavPage = "wardrobe" | "outfits" | "feed" | "profile"

// How far up the bar floats: over what an iPhone keeps along its bottom, or
// as far as it is from the sides on a phone that keeps nothing. Then its 64px,
// and 24 more so the last row isn't tight against it. Wider screens keep
// their pb-14. (Tips sits over the bar by the same sums.)
const floats = "bottom-[max(16px,env(safe-area-inset-bottom,0px))]"
export const clearsPhoneNav = "pb-[calc(88px+max(16px,env(safe-area-inset-bottom,0px)))] sm:pb-14"

const icon = (paths: React.ReactNode) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.5"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
    className="h-6 w-6"
  >
    {paths}
  </svg>
)

// `at`: which of the bar's five places it has. The add button has the third.
const PAGES: { page: NavPage; at: number; href: string; label: string; icon: React.ReactNode }[] = [
  {
    page: "wardrobe",
    at: 0,
    href: "/",
    label: "WARDROBE",
    icon: icon(<path d="M8.5 4.5 4.6 6.3 2.6 10.2l2.9 1.6 1.5-1.4V20h10v-9.6l1.5 1.4 2.9-1.6-2-3.9-3.9-1.8c-.6 1.2-1.9 2-3.5 2s-2.9-.8-3.5-2z" />),
  },
  {
    page: "outfits",
    at: 1,
    href: "/outfits",
    label: "OUTFITS",
    icon: icon(
      <>
        <path d="M12 4 3 8.5l9 4.5 9-4.5z" />
        <path d="m3 12.5 9 4.5 9-4.5" />
        <path d="m3 16.5 9 4.5 9-4.5" />
      </>
    ),
  },
  { page: "feed", at: 3, href: "/feed", label: "FEED", icon: <FeedIcon className="h-6 w-6" /> },
  { page: "profile", at: 4, href: "/profile", label: "PROFILE", icon: <PersonIcon className="h-6 w-6" /> },
]

// How the small pill slides on from one page's bar to the next's, the same as
// it does within one (.nav-pill in app/globals.css).
const SLIDE = { duration: 380, easing: "cubic-bezier(0.32, 0.72, 0, 1)" }

// Where on the screen the small pill was last seen. Each page draws a bar of
// its own, so a new page's starts from there and carries on to its place,
// part-way through a slide or not. Not on the first page of a visit.
let lastSeen: number | null = null

export function PhoneNav({
  current,
  add,
  onAgain,
}: {
  current: NavPage
  // Tapping the page you're on: FEED goes back to its top.
  onAgain?: () => void
  // What the add button does on this page; without one it's dimmed.
  add?: { label: string; href?: string; onClick?: () => void }
}) {
  // The one that's been tapped, till its page is here: the pill sets off at
  // once rather than waiting for it.
  const [going, setGoing] = useState<NavPage | null>(null)
  const on = going ?? current
  const at = PAGES.find(({ page }) => page === on)!.at

  const pill = useRef<HTMLSpanElement>(null)
  useLayoutEffect(() => {
    const drawn = pill.current
    if (!drawn) return
    const from = lastSeen === null ? 0 : lastSeen - drawn.getBoundingClientRect().left
    if (Math.abs(from) > 1 && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      drawn.animate({ translate: [`${from}px`, "0px"] }, SLIDE)
    }
    return () => {
      // Nowhere, on a screen too wide for the bar.
      if (drawn.offsetWidth > 0) lastSeen = drawn.getBoundingClientRect().left
    }
  }, [])

  const spot = ({ page, href, label, icon }: (typeof PAGES)[number]) => (
    <li key={page}>
      <Link
        href={href}
        onClick={page === current ? onAgain : undefined}
        onNavigate={() => setGoing(page)}
        aria-label={label}
        aria-current={page === current ? "page" : undefined}
        className={`flex h-full w-full items-center justify-center rounded-full transition-colors duration-200 [-webkit-tap-highlight-color:transparent] ${
          page === on ? "text-black dark:text-white" : "text-black/60 hover:text-black/80 dark:text-white/65 dark:hover:text-white/85"
        }`}
      >
        {icon}
      </Link>
    </li>
  )

  return (
    <nav aria-label="Sections" className={`nav-glass fixed inset-x-4 z-30 h-16 rounded-full border sm:hidden ${floats}`}>
      {/* A fifth of the bar wide, as each place in it is, so moving it by its
          own width puts it on the next, however wide the phone. 5px in from
          the bar's 1px edge: 6 all round. */}
      <span
        ref={pill}
        aria-hidden
        className="nav-pill absolute inset-y-[5px] left-[5px] w-[calc((100%-10px)/5)] rounded-full"
        style={{ transform: `translateX(${at * 100}%)` }}
      />
      <ul className="relative grid h-full grid-cols-5 px-[5px]">
        {PAGES.slice(0, 2).map(spot)}
        <li className="flex items-center justify-center">
          <FloatingAddButton label={add?.label ?? "ADD"} href={add?.href} onClick={add?.onClick} dimmed={!add} />
        </li>
        {PAGES.slice(2).map(spot)}
      </ul>
    </nav>
  )
}
