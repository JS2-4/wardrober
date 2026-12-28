"use client"

import Link from "next/link"
import { useEffect, useState } from "react"
import { api } from "@/convex/_generated/api"
import { useDeviceQuery } from "@/contexts/device"
import { FloatingAddButton } from "./FloatingAddButton"
import { PersonIcon } from "./icons"

// On a phone, the way between the app's sections: a bar along the bottom with
// WARDROBE and OUTFITS, the add button in the middle, then ANALYTICS and
// PROFILE, in place of the slide-out menu (MenuPanel), which wider screens
// keep. SETTINGS is at the top of PROFILE, and SIZING HELP in SETTINGS. The
// page you're on is drawn darker, with its name under it (PROFILE for SIZING
// HELP, which it leads to). A dot on PROFILE says someone's asked to follow
// you. The add button (FloatingAddButton) is ADD ITEM on WARDROBE, NEW OUTFIT
// on OUTFITS and NEW POST on PROFILE, and dimmed on the pages with nothing to
// add from it. Each of the four pages renders the bar with its own add
// action, and pads its scrolling content with clearsPhoneNav so the last of
// it clears the bar.

export type NavPage = "wardrobe" | "outfits" | "analytics" | "profile"

// The bar's 66px, the 8px the add button rises over it, 24px more so the last
// row isn't tight against it, and what's under the bar (UNDER, below). Wider
// screens keep their pb-14.
export const clearsPhoneNav = "pb-[calc(98px+max(4px,calc(env(safe-area-inset-bottom,0px)-26px)))] sm:pb-14"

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

const PAGES: { page: NavPage; href: string; label: string; icon: React.ReactNode }[] = [
  {
    page: "wardrobe",
    href: "/",
    label: "WARDROBE",
    icon: icon(<path d="M8.5 4.5 4.6 6.3 2.6 10.2l2.9 1.6 1.5-1.4V20h10v-9.6l1.5 1.4 2.9-1.6-2-3.9-3.9-1.8c-.6 1.2-1.9 2-3.5 2s-2.9-.8-3.5-2z" />),
  },
  {
    page: "outfits",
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
  {
    page: "analytics",
    href: "/analytics",
    label: "ANALYTICS",
    icon: icon(<path d="M6 20v-5M12 20V10M18 20V5" />),
  },
  { page: "profile", href: "/profile", label: "PROFILE", icon: <PersonIcon className="h-6 w-6" /> },
]

// One spot in the bar: its icon, and its name under it, shown only for the
// page you're on (it's there, unseen, for the rest, so every icon sits at the
// same height and a screen reader still reads each one's name). `arriving`:
// the name animates in, rising into place as its letters close up
// (.nav-label-in, app/globals.css), for a page you've just come to from
// another in the bar. The letters start wide apart, so the one that moves is
// laid over the name's own place: in it, it pushed the rest of the bar aside,
// the add button most of all.
function Spot({ on, arriving = false, label, children }: { on: boolean; arriving?: boolean; label: string; children: React.ReactNode }) {
  return (
    <>
      {children}
      <span
        className={`relative text-[10px] leading-none tracking-[0.14em] whitespace-nowrap max-[359px]:tracking-[0.04em] ${
          on ? "" : "opacity-0"
        }`}
      >
        <span className={on && arriving ? "opacity-0" : ""}>{label}</span>
        {on && arriving && (
          <span aria-hidden className="absolute inset-0 flex justify-center">
            <span className="nav-label-in">{label}</span>
          </span>
        )}
      </span>
    </>
  )
}

// The page the bar was last shown on this visit. Coming to another page with
// the bar from it, the new page's name animates in; not on the first page of
// a visit, nor coming back to the same one (from a piece or an outfit, say).
let shownOn: NavPage | null = null

// How low the bar sits: as low as an iPhone's rounded corners let it. The
// phone keeps 34px along its bottom, more than the bar needs. Its first and
// last names are in from the sides by enough (px-5) to clear the corners from
// about 19px up, which 8px under the bar comes to: by 6px on a 15 Pro, and 2
// on the rounder ones since.
const UNDER = "pb-[max(4px,calc(env(safe-area-inset-bottom,0px)-26px))]"

const spotClass = (on: boolean) =>
  `flex h-full w-full flex-col items-center justify-center gap-2 pt-0.5 transition-colors duration-150 ${
    on ? "text-black dark:text-white" : "text-black/40 hover:text-black/70 dark:text-white/45 dark:hover:text-white/75"
  }`

export function PhoneNav({
  current,
  add,
}: {
  current: NavPage
  // What the add button does on this page; without one it's dimmed.
  add?: { label: string; href?: string; onClick?: () => void }
}) {
  const waiting = useDeviceQuery(api.follows.waiting) ?? 0
  const [arrived] = useState(() => shownOn !== null && shownOn !== current)
  useEffect(() => {
    shownOn = current
  }, [current])

  const spot = ({ page, href, label, icon }: (typeof PAGES)[number]) => {
    const on = page === current
    return (
      <li key={page}>
        <Link href={href} aria-current={on ? "page" : undefined} className={spotClass(on)}>
          <Spot on={on} arriving={on && arrived} label={label}>
            {page === "profile" && waiting > 0 ? (
              <span className="relative">
                {icon}
                <span className="absolute -top-0.5 -right-1 h-2 w-2 rounded-full bg-black ring-2 ring-white dark:bg-white dark:ring-neutral-950">
                  <span className="sr-only">{waiting === 1 ? "1 follow request" : `${waiting} follow requests`}</span>
                </span>
              </span>
            ) : (
              icon
            )}
          </Spot>
        </Link>
      </li>
    )
  }

  return (
    <nav
      aria-label="Sections"
      className={`fixed inset-x-0 bottom-0 z-30 border-t border-black/10 bg-white sm:hidden dark:border-white/10 dark:bg-neutral-950 ${UNDER}`}
    >
      {/* The middle's wider, to keep ANALYTICS off the add button. */}
      <ul className="grid h-[66px] grid-cols-[1fr_1fr_1.2fr_1fr_1fr] px-5 max-[359px]:px-2">
        {PAGES.slice(0, 2).map(spot)}
        {/* The add button, raised 8px over the bar's top edge. */}
        <li className="flex items-start justify-center">
          <span className="-mt-2">
            <FloatingAddButton label={add?.label ?? "ADD"} href={add?.href} onClick={add?.onClick} dimmed={!add} />
          </span>
        </li>
        {PAGES.slice(2).map(spot)}
      </ul>
    </nav>
  )
}
