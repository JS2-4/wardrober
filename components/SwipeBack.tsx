"use client"

import { Component, Suspense } from "react"
import { usePathname, useRouter, useSearchParams } from "next/navigation"
import { IPHONE_APP } from "@/app/address"

// Swiping right to go back, as an iPhone's own apps do: the page follows the
// finger, with the one it came from under it, and goes if it's let go of past
// a third of the way or with a flick. It does what the page's back button
// does, by pressing it, so a piece goes back to its own tab of the closet.
//
// - In the iPhone app, on any page but the four the bar along the bottom has.
//   A browser has a swipe of its own for pages, so the site leaves them to it.
// - In both, on what's over a page and has pages of its own, or is one:
//   SETTINGS, and a piece's details.
//
// It starts anywhere but on what's swiped sideways itself (a row of tabs, a
// piece's photos), where it starts from the screen's edge, as it does
// everywhere on a page marked `data-swipe-edge`. Not under a popup or a
// sheet, which are closed their own way.
//
// How a page says what it has:
//   data-back    its back button; without one, it's the browser's back
//   data-swipe   something over a page that's gone back from by itself
//   data-moves   what of that follows the finger, if not all of it

// The pages the bar along the bottom has (components/PhoneNav.tsx).
const FIRST = ["/", "/outfits", "/feed", "/profile"]
// How near the screen's edge counts as from it.
const EDGE = 30
// How far, before it's a swipe and not a tap or a scroll.
const SLOP = 9
// How far across, or how fast (pixels a millisecond), it has to be let go.
const FAR = 0.35
const FAST = 0.3
// How far to the left the page under it starts, and how dark it is.
const BEHIND = 0.28
const SHADE = 0.14
const EASE = "cubic-bezier(0.22, 0.8, 0.3, 1)"
// How long a page that's been gone back to has to have been as it was, and the
// longest that's waited for, before the picture of it goes.
const SETTLED_MS = 100
const ARRIVE_MS = 900
// How many pages are kept to show under another.
const MOST_KEPT = 4

type Way = {
  // What follows the finger, and pressing what goes back.
  moves: HTMLElement
  go: () => void
  // The page it goes to, when it's a page and it's known.
  to: string | null
  page: boolean
  // Whether it's the whole of what's over the page that goes.
  whole: boolean
}

// A page as it was left: a copy of it, how much there is to it, and how far down
// each part was.
type Left = { copy: HTMLElement; size: number; top: number; scrolled: { at: number; top: number; left: number; className: string; nth: number }[] }

type Swipe = { x: number; y: number; way: Way; going: boolean; dx: number; past: { x: number; at: number }[] }

/** A page's address, as far as which page it is goes. */
const nameOf = (url: URL) => {
  const id = url.searchParams.get("id")
  return url.pathname.replace(/(.)\/$/, "$1") + (id ? `?id=${id}` : "")
}

/** The page that's open, not the picture of one under it, which can come before it in <body>. */
const pageNow = () => document.querySelector<HTMLElement>("main:not(.page-under *)")

const isShown = (element: HTMLElement) => element.getClientRects().length > 0 && !element.closest("[inert]")

const quiet = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches

/**
 * A page that's part-way off the screen isn't room for the screen to widen
 * into, which a phone would do. On both, since what <body> has by itself is
 * taken for the screen's.
 */
function clipSides(yes: boolean) {
  for (const { style } of [document.documentElement, document.body]) style.overflowX = yes ? "clip" : ""
}

/** Whether what's under the finger is something that's swiped sideways itself. */
function isSideways(target: Element, within: HTMLElement): boolean {
  if (target.closest("input, textarea, select")) return true
  for (let element: Element | null = target; element && element !== within; element = element.parentElement) {
    const own = (element as HTMLElement).dataset?.swipes
    if (own === "false") return false
    const { overflowX, touchAction } = getComputedStyle(element)
    if (touchAction !== "auto" && touchAction !== "manipulation") return true
    if ((overflowX === "auto" || overflowX === "scroll") && element.scrollWidth > element.clientWidth + 1) return true
  }
  return false
}

type Props = { address: string; back: () => void }

class Swipes extends Component<Props> {
  private swipe: Swipe | null = null
  private left = new Map<string, Left>()
  // The page that's open, as it's named here.
  private here = ""
  // The page under the one being swiped, while there is one.
  private under: HTMLElement | null = null
  // Undoes what's been done to the page that's going, once the next is here.
  private finish: (() => void) | null = null
  private timers = new Set<number>()
  // When the screen was last touched.
  private touched = 0

  componentDidMount() {
    this.here = nameOf(new URL(window.location.href))
    document.addEventListener("touchstart", this.onStart, { passive: true })
    // Not passive: a swipe that's begun stops the page scrolling with it.
    document.addEventListener("touchmove", this.onMove, { passive: false })
    document.addEventListener("touchend", this.onEnd)
    document.addEventListener("touchcancel", this.onCancel)
  }

  componentWillUnmount() {
    document.removeEventListener("touchstart", this.onStart)
    document.removeEventListener("touchmove", this.onMove)
    document.removeEventListener("touchend", this.onEnd)
    document.removeEventListener("touchcancel", this.onCancel)
    this.timers.forEach((timer) => window.clearTimeout(timer))
    this.under?.remove()
  }

  render() {
    return null
  }

  // Just before the next page takes this one's place: how it looks is kept, to
  // be shown under another that goes back to it.
  getSnapshotBeforeUpdate(before: Props): null {
    if (!IPHONE_APP || before.address === this.props.address || this.finish) return null
    const main = pageNow()
    if (!main || !this.here || window.innerWidth >= 640) return null
    const scrolled: Left["scrolled"] = []
    const all = [...main.querySelectorAll("*")]
    all.forEach((element, at) => {
      if (element.scrollTop <= 0 && element.scrollLeft <= 0) return
      const { className } = element
      const nth = all.slice(0, at).filter((other) => other.className === className).length
      scrolled.push({ at, top: element.scrollTop, left: element.scrollLeft, className, nth })
    })
    this.left.delete(this.here)
    const copy = main.cloneNode(true) as HTMLElement
    // React names what it's about to move from this page to the next, and no
    // two can have one name.
    for (const named of copy.querySelectorAll<HTMLElement>('[style*="view-transition"]')) named.style.removeProperty("view-transition-name")
    this.left.set(this.here, { copy, size: all.length, top: window.scrollY, scrolled })
    for (const oldest of this.left.keys()) {
      if (this.left.size <= MOST_KEPT) break
      this.left.delete(oldest)
    }
    return null
  }

  componentDidUpdate(before: Props) {
    if (before.address === this.props.address) return
    this.here = nameOf(new URL(window.location.href))
    this.finish?.()
  }

  private later(ms: number, then: () => void) {
    const timer = window.setTimeout(() => {
      this.timers.delete(timer)
      then()
    }, ms)
    this.timers.add(timer)
  }

  /** What a swipe that starts here would go back from, if anything. */
  private wayFrom(target: Element): Way | null {
    for (let element: Element | null = target; element; element = element.parentElement) {
      if (!(element instanceof HTMLElement)) continue
      if (element.dataset.swipe !== undefined) return this.wayOver(element)
      if (element.tagName === "MAIN") return this.wayOffPage(element)
      // A popup, a sheet, or something else that floats over the page.
      if (getComputedStyle(element).position === "fixed") return null
    }
    return null
  }

  private wayOver(over: HTMLElement): Way | null {
    const button = over.querySelector<HTMLElement>("[data-back]")
    if (!button || !isShown(over)) return null
    const moves = over.querySelector<HTMLElement>("[data-moves]") ?? over
    return { moves, go: () => button.click(), to: null, page: false, whole: moves === over }
  }

  private wayOffPage(main: HTMLElement): Way | null {
    // Something over the page that's to be gone back from first.
    const over = [...main.querySelectorAll<HTMLElement>("[data-swipe]")].find(isShown)
    if (over) return this.wayOver(over)
    if (!IPHONE_APP || window.innerWidth >= 640 || FIRST.includes(this.here)) return null
    const button = [...main.querySelectorAll<HTMLElement>("[data-back]")].find(isShown)
    if (button) {
      const href = button.getAttribute("href")
      const to = href ? nameOf(new URL(href, window.location.href)) : this.lastLeft()
      return { moves: main, go: () => button.click(), to, page: true, whole: true }
    }
    if (window.history.length <= 1) return null
    return { moves: main, go: this.props.back, to: this.lastLeft(), page: true, whole: true }
  }

  private lastLeft = () => [...this.left.keys()].at(-1) ?? null

  private onStart = (event: TouchEvent) => {
    this.swipe = null
    this.touched = performance.now()
    if (event.touches.length !== 1 || this.finish || !(event.target instanceof Element)) return
    const { clientX: x, clientY: y } = event.touches[0]
    const way = this.wayFrom(event.target)
    if (!way) return
    const fromEdge = x <= EDGE
    if (!fromEdge && (way.moves.dataset.swipeEdge !== undefined || isSideways(event.target, way.moves))) return
    this.swipe = { x, y, way, going: false, dx: 0, past: [{ x, at: event.timeStamp }] }
  }

  private onMove = (event: TouchEvent) => {
    const swipe = this.swipe
    if (!swipe) return
    const { clientX: x, clientY: y } = event.touches[0]
    const [dx, dy] = [x - swipe.x, Math.abs(y - swipe.y)]
    if (!swipe.going) {
      if (event.touches.length > 1 || dy > SLOP || dx < -SLOP) return void (this.swipe = null)
      if (dx <= SLOP || dx < dy * 1.3) return
      // The page's scrolling already.
      if (!event.cancelable) return void (this.swipe = null)
      swipe.going = true
      // From here, so it doesn't jump by how far it took to be sure.
      swipe.x = x
      this.begin(swipe.way)
    }
    if (event.cancelable) event.preventDefault()
    swipe.dx = Math.max(0, x - swipe.x)
    swipe.past = [...swipe.past.filter(({ at }) => event.timeStamp - at < 90), { x, at: event.timeStamp }]
    this.place(swipe.way, swipe.dx)
  }

  private onEnd = (event: TouchEvent) => {
    const swipe = this.swipe
    this.swipe = null
    if (!swipe?.going) return
    const first = swipe.past[0]
    const last = swipe.past.at(-1)!
    const speed = event.timeStamp - last.at > 60 ? 0 : (last.x - first.x) / Math.max(1, last.at - first.at)
    const width = this.widthOf(swipe.way)
    this.settle(swipe.way, swipe.dx > width * FAR ? speed > -FAST : speed > FAST && swipe.dx > 20, swipe.dx, speed)
  }

  private onCancel = () => {
    const swipe = this.swipe
    this.swipe = null
    if (swipe?.going) this.settle(swipe.way, false, swipe.dx, 0)
  }

  private widthOf = (way: Way) => (way.page ? window.innerWidth : way.moves.getBoundingClientRect().width)

  private begin(way: Way) {
    // What was pressed isn't, once it's a swipe.
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
    // How it came in still holds it where it ended (piece-details-in), and
    // would keep it there.
    for (const done of way.moves.getAnimations()) if (done.playState === "finished") done.cancel()
    way.moves.style.transition = "none"
    way.moves.style.willChange = "transform"
    if (!way.page) return
    clipSides(true)
    way.moves.style.boxShadow = "0 0 28px rgb(0 0 0 / 0.18)"
    this.show(way.to)
  }

  /** Puts the page it's going back to under this one, as it was left; or only paper, if it isn't known. */
  private show(name: string | null) {
    this.under?.remove()
    const under = document.createElement("div")
    under.className = "page-under"
    under.inert = true
    under.setAttribute("aria-hidden", "true")
    const left = name === null ? undefined : this.left.get(name)
    if (left) {
      const copy = left.copy
      copy.removeAttribute("style")
      copy.style.marginTop = left.top ? `${-left.top}px` : ""
      copy.querySelectorAll("img").forEach((image) => (image.loading = "eager"))
      under.append(copy)
      document.body.append(under)
      const parts = copy.querySelectorAll("*")
      for (const { at, top, left: across } of left.scrolled) parts[at]?.scrollTo({ top, left: across, behavior: "instant" })
    } else document.body.append(under)
    const shade = document.createElement("i")
    under.append(shade)
    this.under = under
  }

  private place(way: Way, dx: number) {
    const part = Math.min(1, dx / this.widthOf(way))
    way.moves.style.transform = dx ? `translateX(${dx}px)` : ""
    if (!way.page) {
      way.moves.style.opacity = way.whole ? "" : String(1 - part * 0.6)
      return
    }
    if (!this.under) return
    this.under.style.transform = `translateX(${-BEHIND * 100 * (1 - part)}%)`
    ;(this.under.lastElementChild as HTMLElement).style.opacity = String(SHADE * (1 - part))
  }

  private settle(way: Way, goes: boolean, dx: number, speed: number) {
    const width = this.widthOf(way)
    const rest = goes ? width - dx : dx
    const ms = quiet() ? 0 : Math.round(Math.min(280, Math.max(110, rest / Math.max(1.1, Math.abs(speed)))))
    const moving = [way.moves, this.under, this.under?.lastElementChild].filter((one): one is HTMLElement => one instanceof HTMLElement)
    for (const one of moving) one.style.transition = `transform ${ms}ms ${EASE}, opacity ${ms}ms ${EASE}`
    // So it starts from where it is.
    void way.moves.offsetWidth
    this.place(way, goes ? width : 0)
    // Nothing else is swiped until this is done.
    this.finish = () => {}
    this.later(ms + 10, () => {
      if (!goes) return this.reset(way)
      if (way.page) {
        // It's reset as the next page takes its place, or if none does.
        const from = way.to === null ? undefined : this.left.get(way.to)
        this.finish = () => {
          this.finish = null
          this.arrive(way, from)
        }
        this.later(1500, () => this.finish?.())
        way.go()
        return
      }
      way.go()
      // What's inside has been changed for the page before it; or it's going,
      // and stays aside while it does.
      this.later(way.whole ? 320 : 16, () => this.reset(way))
    })
  }

  private reset(way: Way) {
    this.finish = null
    this.clear(way.moves)
    if (way.page) clipSides(false)
    this.under?.remove()
    this.under = null
  }

  private clear(element: HTMLElement) {
    for (const what of ["transition", "will-change", "transform", "opacity", "box-shadow"]) element.style.removeProperty(what)
  }

  /**
   * The page it went back to is here. It may still be getting its pieces, and
   * starts at its top, so the picture of it as it was left stays over it for
   * a moment while it's put back to where it was.
   */
  private arrive(way: Way, from: Left | undefined) {
    this.clear(way.moves)
    clipSides(false)
    const under = this.under
    this.under = null
    if (!under) return
    if (!from) return under.remove()
    under.style.zIndex = "35"
    const started = performance.now()
    let settled = started
    const check = () => {
      const now = performance.now()
      // Asked for each time: a page can be put up again as it gets its things.
      // It's as it was once it has about as much in it, and is as far down.
      const main = pageNow()
      const back = main && this.scrollBack(main, from) && main.querySelectorAll("*").length > from.size * 0.7
      if (!back || main.querySelector(".skeleton")) settled = now
      // Not once it's touched, or it'd be held against the finger.
      const wait = now - settled < SETTLED_MS && now - started < ARRIVE_MS && this.touched < started
      if (wait) return void requestAnimationFrame(check)
      under.style.transition = "opacity 140ms ease-out"
      under.style.opacity = "0"
      this.later(quiet() ? 0 : 160, () => under.remove())
    }
    requestAnimationFrame(check)
  }

  /** Puts a page back to how far down it was. Whether it could be, yet. */
  private scrollBack(main: HTMLElement, from: Left): boolean {
    if (from.top) window.scrollTo({ top: from.top, behavior: "instant" })
    let there = !from.top || window.scrollY >= from.top - 2
    for (const { top, className, nth } of from.scrolled) {
      if (top <= 0) continue
      const part = [...main.querySelectorAll<HTMLElement>("*")].filter((element) => element.className === className)[nth]
      if (!part) there = false
      else {
        part.scrollTop = top
        if (part.scrollTop < top - 2) there = false
      }
    }
    return there
  }
}

function Here() {
  const pathname = usePathname()
  const router = useRouter()
  const address = `${pathname}?${useSearchParams().toString()}`
  return <Swipes address={address} back={router.back} />
}

export function SwipeBack() {
  return (
    <Suspense>
      <Here />
    </Suspense>
  )
}
