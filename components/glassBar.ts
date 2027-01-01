import { useEffect, useLayoutEffect, type RefObject } from "react"
import { IPHONE_APP } from "@/app/address"
import { isClosing } from "./CloseDown"

// The bar along the bottom (PhoneNav) in Apple's Liquid Glass, which only the
// iPhone app can draw, and only from iOS 26 (GlassBar in
// ios/App/App/CapacitorView.swift). The site, and an older iPhone, never have
// it: they've the bar PhoneNav draws.
//
// Where there is glass, PhoneNav's bar is still on the page, unseen, and does
// all it ever did: a tap on the glass is passed on to the link or button
// that's under it. And it's seen again wherever the glass can't be: the glass
// is over the whole page, so it would be over a sheet or a popup too, and goes
// while there's one. If the app can't be told for any reason, there's no glass
// and the page's own bar stays.

type Said = { shown: boolean; at: number; canAdd: boolean; dark: boolean; small: boolean }
type GlassBar = {
  update(said: Said): Promise<void>
  addListener(event: "tap", heard: (tap: { at: number }) => void): Promise<unknown>
}

// The app says there's glass before the page loads.
const hasGlass = () => IPHONE_APP && typeof window !== "undefined" && (window as { wardroberGlassBar?: boolean }).wardroberGlassBar === true

// The bar of the page that's open, if it has one, and how it is.
let bar: HTMLElement | null = null
let at = 0
let canAdd = false
let small = false

let app: Promise<GlassBar> | null = null
let failed = false
let said: Said | null = null
// It's hidden for something over it, rather than for a page without a bar.
let under = false
// Going from a page to the next, the one's bar is gone before the other's is
// here, and the glass stays through it.
let between: ReturnType<typeof setTimeout> | undefined
// What was over it is on its way out.
let clearing: ReturnType<typeof setTimeout> | undefined
let looking = 0

function connect(): Promise<GlassBar> {
  app ??= import("@capacitor/core").then(async ({ registerPlugin }) => {
    const glass = registerPlugin<GlassBar>("GlassBar")
    await glass.addListener("tap", (tap) => bar?.querySelector<HTMLElement>(`[data-at="${tap.at}"] :is(a, button)`)?.click())
    // Not the plugin by itself: a promise asks what it's given for `then`,
    // and Capacitor takes that for something to call.
    return { update: (next) => glass.update(next), addListener: (event, heard) => glass.addListener(event, heard) }
  })
  return app
}

/**
 * Whether something's over the bar: a sheet or a popup, or the shade behind
 * one. Not what's see-through, like what catches a tap outside a small menu.
 */
function covered(element: HTMLElement): boolean {
  const box = element.getBoundingClientRect()
  // Not drawn, on a phone on its side.
  if (box.width === 0) return true
  const front = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2)
  if (!front || element.contains(front)) return false
  for (let over: Element | null = front; over; over = over.parentElement) {
    const { backgroundColor, position } = getComputedStyle(over)
    if (backgroundColor !== "rgba(0, 0, 0, 0)") return true
    if (position === "fixed") return false
  }
  return false
}

const unseen = (yes: boolean) => document.documentElement.classList.toggle("glass-bar", yes)

function look() {
  if (failed || between !== undefined) return
  const dark = document.documentElement.classList.contains("dark")
  // Nor over a page that's still on its way down, off this one.
  const shown = bar !== null && !isClosing() && !covered(bar)
  // Back once the shade has gone, not over it as it goes.
  if (shown && under && clearing === undefined) {
    clearing = setTimeout(() => {
      look()
      clearing = undefined
    }, 160)
    return
  }
  const next: Said = { shown, at, canAdd, dark, small }
  if (said && said.shown === shown && said.at === at && said.canAdd === canAdd && said.dark === dark && said.small === small) return
  said = next
  under = !shown && bar !== null
  if (!shown) unseen(false)
  connect()
    .then((glass) => glass.update(next))
    .then(() => {
      if (said?.shown) unseen(true)
    })
    .catch((error) => {
      console.error(error)
      failed = true
      unseen(false)
    })
}

function lookSoon() {
  if (looking) return
  looking = requestAnimationFrame(() => {
    looking = 0
    look()
  })
}

let watching = false
function watch() {
  if (watching) return
  watching = true
  // What comes over the page is put on it, or told it's open.
  new MutationObserver(lookSoon).observe(document.documentElement, {
    subtree: true,
    childList: true,
    attributes: true,
    attributeFilter: ["class", "inert"],
  })
  window.addEventListener("resize", lookSoon)
}

/** Has the app draw this bar in glass, where it can: which place is lit, whether there's something to add, and if it's small. */
export function useGlassBar(element: RefObject<HTMLElement | null>, place: number, adds: boolean, isSmall: boolean) {
  useLayoutEffect(() => {
    const mine = element.current
    if (!mine || !hasGlass()) return
    clearTimeout(between)
    between = undefined
    bar = mine
    watch()
    return () => {
      between = setTimeout(() => {
        between = undefined
        if (bar === mine) bar = null
        look()
      }, 60)
    }
  }, [element])

  useEffect(() => {
    if (!hasGlass()) return
    at = place
    canAdd = adds
    small = isSmall
    look()
  }, [place, adds, isSmall])
}
