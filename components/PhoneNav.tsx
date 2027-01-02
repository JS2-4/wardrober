"use client"

import Link from "next/link"
import { useLayoutEffect, useRef, useState } from "react"
import { FloatingAddButton } from "./FloatingAddButton"
import { useGlassBar } from "./glassBar"
import { isGoingOn } from "./OpensOn"
import { useSmallBar } from "./useSmallBar"
import { FeedIcon, PersonIcon } from "./icons"

// On a phone, the way between the app's sections: a pill of glass floating
// over the bottom of the page, with OUTFITS (a shirt) and WARDROBE (a hanger),
// the add button in the middle, then FEED and PROFILE, in place of the
// slide-out menu (MenuPanel), which wider screens keep. ANALYTICS is at the top
// of WARDROBE and OUTFITS, SETTINGS at the top of PROFILE, and SIZING HELP in
// SETTINGS.
//
// Icons only: each one's name is for a screen reader. The page you're on (the
// one that leads to it, for a page that isn't one of the four: WARDROBE or
// OUTFITS for ANALYTICS) has a smaller pill behind its icon, which slides to the next one
// as you tap it, and the whole bar gives a little with it, all of a piece:
// nothing in it moves against the rest. The add button
// (FloatingAddButton) is ADD ITEM on WARDROBE, NEW OUTFIT on OUTFITS and NEW
// POST on FEED and PROFILE, and dimmed on the pages with nothing to add from
// it. Each page renders the bar with its own add action, and pads its
// scrolling content with clearsPhoneNav so the last of it clears the bar.
//
// It's 15% smaller while you scroll down (./useSmallBar.ts).
//
// In the iPhone app, from iOS 26, the app draws it in Apple's Liquid Glass
// over this one (./glassBar.ts).

export type NavPage = "wardrobe" | "outfits" | "feed" | "profile"

// How far up the bar floats: just over the line an iPhone has along its
// bottom, which is well within the 34px it keeps for it, or 10px on a phone
// that keeps nothing. Then its 60px, and 24 more so the last row isn't tight
// against it. Wider screens keep their pb-14. (Tips sits over the bar by the
// same sums.)
const floats = "bottom-[max(10px,calc(env(safe-area-inset-bottom,0px)-14px))]"
export const clearsPhoneNav = "pb-[calc(84px+max(10px,calc(env(safe-area-inset-bottom,0px)-14px)))] sm:pb-14"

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
    page: "outfits",
    at: 0,
    href: "/outfits",
    label: "OUTFITS",
    icon: icon(<path d="M8.5 4.5 4.6 6.3 2.6 10.2l2.9 1.6 1.5-1.4V20h10v-9.6l1.5 1.4 2.9-1.6-2-3.9-3.9-1.8c-.6 1.2-1.9 2-3.5 2s-2.9-.8-3.5-2z" />),
  },
  {
    page: "wardrobe",
    at: 1,
    href: "/",
    label: "WARDROBE",
    icon: icon(
      <>
        <path d="M9.6 7.1a2.4 2.4 0 1 1 3.4 2.2c-.6.3-1 .8-1 1.5v.9" />
        <path d="M12 11.7 21 17.6c.9.6.5 2-.6 2H3.6c-1.1 0-1.5-1.4-.6-2z" />
      </>
    ),
  },
  { page: "feed", at: 3, href: "/feed", label: "FEED", icon: <FeedIcon className="h-6 w-6" /> },
  { page: "profile", at: 4, href: "/profile", label: "PROFILE", icon: <PersonIcon className="h-6 w-6" /> },
]

// How the small pill slides on from one page's bar to the next's, the same as
// it does within one (.nav-slide in app/globals.css).
const SLIDE = { duration: 380, easing: "cubic-bezier(0.32, 0.72, 0, 1)" }

// Where on the screen the small pill was last seen. Each page draws a bar of
// its own, so a new page's starts from there and carries on to its place,
// part-way through a slide or not. Not on the first page of a visit, or the one
// the app opens on by way of it (./OpensOn.tsx).
let lastSeen: number | null = null
// And how big the bar was, for the same: tapped while it's small, it's still
// growing back when the new page comes.
let lastSize = 1

// The bar's give as you go to another section: it swells and leans the way
// the small pill's going, and settles. It starts with the tap and is carried
// on by the next page's bar from as far as it had got. `from` is how it was
// drawn at the tap: part-way through the last one, if they come quickly.
const GIVE = 640
let given: { at: number; way: 1 | -1; from: string } | null = null

const still = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches

function startGiving(bar: HTMLElement, way: 1 | -1) {
  given = { at: performance.now(), way, from: getComputedStyle(bar).transform }
  give(bar)
}

function give(bar: HTMLElement) {
  const since = given ? performance.now() - given.at : GIVE
  if (!given || since >= GIVE || still()) return
  const { way, from } = given
  for (const last of bar.getAnimations()) last.cancel()
  const drawn = bar.animate(
    [
      { transform: from, offset: 0 },
      { transform: `translateX(${4 * way}px) scale(1.03, 1.07)`, offset: 0.2 },
      { transform: `translateX(${-2.5 * way}px) scale(0.986, 0.965)`, offset: 0.45 },
      { transform: `translateX(${1.2 * way}px) scale(1.007, 1.015)`, offset: 0.7 },
      { transform: "none", offset: 1 },
    ].map((frame) => ({ ...frame, easing: "ease-in-out" })),
    { duration: GIVE }
  )
  drawn.currentTime = since
}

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

  const bar = useRef<HTMLElement>(null)
  const pill = useRef<HTMLSpanElement>(null)
  useLayoutEffect(() => {
    const drawn = pill.current
    if (!drawn || !bar.current) return
    give(bar.current)
    const whole = bar.current
    if (lastSize < 0.995 && !still()) {
      whole.animate({ scale: [`${lastSize}`, "1"], translate: [`0 ${(1 - lastSize) * 30}px`, "0 0"] }, { duration: 200, easing: "ease-out" })
    }
    const from = lastSeen === null ? 0 : lastSeen - drawn.getBoundingClientRect().left
    if (Math.abs(from) > 1 && !still()) {
      drawn.animate({ translate: [`${from}px`, "0px"] }, SLIDE)
    }
    return () => {
      // Nowhere, on a screen too wide for the bar.
      if (drawn.offsetWidth > 0 && !isGoingOn()) lastSeen = drawn.getBoundingClientRect().left
      lastSize = parseFloat(getComputedStyle(whole).scale) || 1
    }
  }, [])

  const [small, restore] = useSmallBar()
  useGlassBar(bar, at, add !== undefined, small)

  function go(to: (typeof PAGES)[number]) {
    setGoing(to.page)
    if (to.at !== at && bar.current) startGiving(bar.current, to.at > at ? 1 : -1)
  }

  const spot = (to: (typeof PAGES)[number]) => {
    const { page, href, label, icon } = to
    return (
      <li key={page} data-at={to.at}>
        <Link
          href={href}
          onClick={page === current ? onAgain : undefined}
          onNavigate={() => go(to)}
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
  }

  return (
    <nav
      ref={bar}
      aria-label="Sections"
      data-small={small || undefined}
      data-stays
      onPointerDown={restore}
      onClick={restore}
      onFocus={restore}
      className={`nav-glass fixed inset-x-4 z-30 h-[60px] rounded-full border sm:hidden ${floats}`}
    >
      {/* A fifth of the bar wide, as each place in it is, so moving it by its
          own width puts it on the next, however wide the phone. What's drawn
          is 4px wider than that either side, and 2 in from the bar's edge
          all round. */}
      <span aria-hidden className="absolute inset-x-[6px] inset-y-[2px]">
        <span ref={pill} className="nav-slide relative block h-full w-1/5" style={{ transform: `translateX(${at * 100}%)` }}>
          <span className="nav-pill absolute inset-y-0 -inset-x-1 rounded-full" />
        </span>
      </span>
      <ul className="relative grid h-full grid-cols-5 px-[6px]">
        {PAGES.slice(0, 2).map(spot)}
        <li data-at={2} className="flex items-center justify-center">
          <FloatingAddButton label={add?.label ?? "ADD"} href={add?.href} onClick={add?.onClick} dimmed={!add} />
        </li>
        {PAGES.slice(2).map(spot)}
      </ul>
    </nav>
  )
}
