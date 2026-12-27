"use client"

import Link from "next/link"
import { useEffect, useState } from "react"
import { FloatingAddButton } from "./FloatingAddButton"
import { SettingsModal } from "./SettingsModal"

// On a phone, the way between the app's sections: a bar along the bottom with
// WARDROBE and OUTFITS, the add button in the middle, then ANALYTICS and
// SETTINGS, in place of the slide-out menu (MenuPanel), which wider screens
// keep. SIZING HELP is in SETTINGS. The page you're on is drawn darker, with
// its name under it (SETTINGS for SIZING HELP, which it opens). The add
// button (FloatingAddButton) is ADD ITEM on WARDROBE and NEW OUTFIT on
// OUTFITS, and dimmed on the pages with nothing to add from it. Each of the
// four pages renders the bar with its own add action, and pads its scrolling
// content with clearsPhoneNav so the last of it clears the bar.

export type NavPage = "wardrobe" | "outfits" | "analytics" | "settings"

// The bar's 76px, the 8px the add button rises over it, 24px more so the last
// row isn't tight against it, and the safe area under the bar. Wider screens
// keep their pb-14.
export const clearsPhoneNav = "pb-[calc(6.75rem+env(safe-area-inset-bottom,0px))] sm:pb-14"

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
]

const GEAR = icon(
  <>
    <circle cx="12" cy="12" r="3" />
    <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
  </>
)

// One spot in the bar: its icon, and its name under it, shown only for the
// page you're on (it's there, unseen, for the rest, so every icon sits at the
// same height and a screen reader still reads each one's name). `arriving`:
// the name animates in, rising into place as its letters close up
// (.nav-label-in, app/globals.css), for a page you've just come to from
// another in the bar, or SETTINGS as it opens.
function Spot({ on, arriving = false, label, children }: { on: boolean; arriving?: boolean; label: string; children: React.ReactNode }) {
  return (
    <>
      {children}
      <span
        className={`text-[10px] leading-none tracking-[0.14em] whitespace-nowrap max-[359px]:tracking-[0.04em] transition-opacity duration-150 ${
          on ? (arriving ? "nav-label-in" : "opacity-100") : "opacity-0"
        }`}
      >
        {label}
      </span>
    </>
  )
}

// The page the bar was last shown on this visit. Coming to another page with
// the bar from it, the new page's name animates in; not on the first page of
// a visit, nor coming back to the same one (from a piece or an outfit, say).
let shownOn: NavPage | null = null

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
  const [settings, setSettings] = useState(false)
  const [arrived] = useState(() => shownOn !== null && shownOn !== current)
  useEffect(() => {
    shownOn = current
  }, [current])

  // ESC closes SETTINGS, as it does opened from the menu (MenuPanel).
  useEffect(() => {
    if (!settings) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setSettings(false)
    }
    document.addEventListener("keydown", onKey)
    return () => document.removeEventListener("keydown", onKey)
  }, [settings])

  const spot = ({ page, href, label, icon }: (typeof PAGES)[number]) => {
    const on = page === current
    return (
      <li key={page}>
        <Link href={href} aria-current={on ? "page" : undefined} className={spotClass(on)}>
          <Spot on={on} arriving={on && arrived} label={label}>
            {icon}
          </Spot>
        </Link>
      </li>
    )
  }
  const onSettings = settings || current === "settings"

  return (
    <>
      <nav
        aria-label="Sections"
        className="fixed inset-x-0 bottom-0 z-30 border-t border-black/10 bg-white pb-[env(safe-area-inset-bottom,0px)] sm:hidden dark:border-white/10 dark:bg-neutral-950"
      >
        {/* Tall enough that a page's name reads comfortably under its icon,
            clear of the screen's edge. */}
        <ul className="grid h-[76px] grid-cols-5">
          {PAGES.slice(0, 2).map(spot)}
          {/* The add button, raised 8px over the bar's top edge. */}
          <li className="flex items-start justify-center">
            <span className="-mt-2">
              <FloatingAddButton label={add?.label ?? "ADD"} href={add?.href} onClick={add?.onClick} dimmed={!add} />
            </span>
          </li>
          {PAGES.slice(2).map(spot)}
          <li>
            <button
              type="button"
              onClick={() => setSettings(true)}
              aria-haspopup="dialog"
              aria-current={current === "settings" ? "page" : undefined}
              className={spotClass(onSettings)}
            >
              <Spot on={onSettings} arriving={settings || (current === "settings" && arrived)} label="SETTINGS">
                {GEAR}
              </Spot>
            </button>
          </li>
        </ul>
      </nav>
      <SettingsModal isOpen={settings} onClose={() => setSettings(false)} />
    </>
  )
}
