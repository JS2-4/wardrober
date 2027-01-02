"use client"

import { Component, Suspense } from "react"
import { usePathname, useRouter, useSearchParams } from "next/navigation"
import { IPHONE_APP } from "@/app/address"
import { isGoingBack, isPassing, sayGoingBack, sayPassing } from "./asLeft"
import { isClosing } from "./CloseDown"
import { letPhotosFly } from "./FlyingPhoto"
import { SWIPE } from "./ownSwipe"
import { EDGE, isSideways } from "./sideways"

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
// everywhere on a page marked `data-swipe-edge`, or with something in it that
// is. Not under a popup or a
// sheet, which are closed their own way.
//
// How a page says what it has:
//   data-back    its back button; without one, it's the browser's back
//   data-swipe   something over a page that's gone back from by itself; "own",
//                if it moves in a way of its own (./ownSwipe.ts), as a post
//                does, back into its place in the grid
//   data-moves   what of that follows the finger, if not all of it
//   data-stays   what of a page keeps its place on the screen as the page goes
//   data-kept    a popup that's open still when its page is gone back to
//
// The page under it is a picture of it as it was left, put there and drawn
// while nothing's happening, so that a swipe only has to slide two things
// that are ready. The page itself takes the picture's place once it's the
// same: its pieces are still here (contexts/device.ts keeps them), its photos
// are drawn, and nothing in it comes in as it does the first time. Going from
// piece to piece (app/item/[id]) leaves it as it is.
//
// A page's back button, and the browser's, put it back as far down as it was
// left too, on the site as well, on any screen. What sees to that by itself,
// as the feed does, says so with `data-own-place`.

// The pages the bar along the bottom has (components/PhoneNav.tsx).
const FIRST = ["/", "/outfits", "/feed", "/profile"]
// How far, before it's a swipe and not a tap or a scroll.
const SLOP = 9
// How far across, or how fast (pixels a millisecond), it has to be let go.
const FAR = 0.35
const FAST = 0.3
// How far to the left the page under it starts, and how dark it is.
const BEHIND = 0.28
const SHADE = 0.14
// How long after a page's opened the one before it is put under it.
const READY_MS = 420
// How long a page that's been gone back to has to have been as it was, and the
// longest that's waited for, before the picture of it goes.
const SETTLED_MS = 100
const ARRIVE_MS = 1500
// How many pages are kept to show under another.
const MOST_KEPT = 4
// And of how many it's kept how far down they were.
const MOST_PLACES = 40

type Way = {
  // What follows the finger, and pressing what goes back.
  moves: HTMLElement
  go: () => void
  // The page it goes to, when it's a page and it's known.
  to: string | null
  page: boolean
  // Whether it's the whole of what's over the page that goes.
  whole: boolean
  // Whether it sees to how it moves itself.
  own?: boolean
  // How far it has to go. Measured once, not as it moves.
  width: number
  stays?: Staying[]
}

// Something that keeps its place: how much further down it'd be, now that what
// it's in moves, and what size it's drawn at.
type Staying = { element: HTMLElement; down: number; size: number }

// The picture of a page under the one that's open, and what darkens it.
type Under = { name: string | null; element: HTMLElement; shade: HTMLElement; left: Left | undefined }

// How a page was left: how much there is to it, and how far down it and each
// part of it was. And with a copy of it, to show.
type Place = { size: number; top: number; scrolled: { at: number; top: number; left: number; className: string; nth: number }[] }
type Left = Place & { copy: HTMLElement }

type Swipe = { x: number; y: number; way: Way; readied: boolean; going: boolean; dx: number; dy: number; past: { x: number; at: number }[] }

/** A page's address, as far as which page it is goes. */
const nameOf = (url: URL) => {
  const id = url.searchParams.get("id")
  return url.pathname.replace(/(.)\/$/, "$1") + (id ? `?id=${id}` : "")
}

/** The page that's open, not the picture of one under it, which can come before it in <body>, or one being swiped to. */
const pageNow = () => document.querySelector<HTMLElement>("main:not(.page-under *, [inert] *)")

const isShown = (element: HTMLElement) => element.getClientRects().length > 0 && !element.closest("[inert]")

const quiet = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches

const onScreen = (element: Element) => {
  const { top, bottom, width } = element.getBoundingClientRect()
  return width > 0 && bottom > 0 && top < window.innerHeight
}

type Props = { address: string; back: () => void }

class Swipes extends Component<Props> {
  private swipe: Swipe | null = null
  private left = new Map<string, Left>()
  private places = new Map<string, Place>()
  // The page that's open, as it's named here.
  private here = ""
  // The page under the one that's open, from a moment after it's opened.
  private under: Under | null = null
  private readying = 0
  private drawing = 0
  // Undoes what's been done to the page that's going, once the next is here.
  private finish: (() => void) | null = null
  private timers = new Set<number>()
  // When the screen was last touched.
  private touched = 0

  componentDidMount() {
    this.here = nameOf(new URL(window.location.href))
    // A page that's part-way off the screen isn't room for the screen to widen
    // into, which a phone would do. On both, since what <body> has by itself
    // is taken for the screen's.
    if (IPHONE_APP) for (const { style } of [document.documentElement, document.body]) style.overflowX = "clip"
    document.addEventListener("touchstart", this.onStart, { passive: true })
    // Not passive: a swipe that's begun stops the page scrolling with it.
    document.addEventListener("touchmove", this.onMove, { passive: false })
    document.addEventListener("touchend", this.onEnd)
    document.addEventListener("touchcancel", this.onCancel)
    document.addEventListener("click", this.onPress, { capture: true })
    // Whoever's looking has somewhere of their own to go.
    window.addEventListener("wheel", this.onMoved, { passive: true })
    window.addEventListener("keydown", this.onMoved)
  }

  componentWillUnmount() {
    document.removeEventListener("click", this.onPress, { capture: true })
    window.removeEventListener("wheel", this.onMoved)
    window.removeEventListener("keydown", this.onMoved)
    document.removeEventListener("touchstart", this.onStart)
    document.removeEventListener("touchmove", this.onMove)
    document.removeEventListener("touchend", this.onEnd)
    document.removeEventListener("touchcancel", this.onCancel)
    this.timers.forEach((timer) => window.clearTimeout(timer))
    window.clearTimeout(this.readying)
    cancelAnimationFrame(this.drawing)
    letPhotosFly(true)
    this.drop()
  }

  render() {
    return null
  }

  // Just before the next page takes this one's place: how it looks is kept, to
  // be shown under another that goes back to it.
  getSnapshotBeforeUpdate(before: Props): null {
    if (before.address === this.props.address || this.finish || isPassing()) return null
    const main = pageNow()
    if (!main || !this.here) return null
    const scrolled: Left["scrolled"] = []
    const all = [...main.querySelectorAll("*")]
    all.forEach((element, at) => {
      if (element.scrollTop <= 0 && element.scrollLeft <= 0) return
      const { className } = element
      const nth = all.slice(0, at).filter((other) => other.className === className).length
      scrolled.push({ at, top: element.scrollTop, left: element.scrollLeft, className, nth })
    })
    const place = { size: all.length, top: window.scrollY, scrolled }
    this.places.delete(this.here)
    this.places.set(this.here, place)
    for (const oldest of this.places.keys()) {
      if (this.places.size <= MOST_PLACES) break
      this.places.delete(oldest)
    }
    if (!IPHONE_APP || window.innerWidth >= 640) return null
    this.left.delete(this.here)
    const copy = main.cloneNode(true) as HTMLElement
    // React names what it's about to move from this page to the next, and no
    // two can have one name.
    for (const named of copy.querySelectorAll<HTMLElement>('[style*="view-transition"]')) named.style.removeProperty("view-transition-name")
    // Nor what's open over it, which won't be when it's gone back to, but for
    // what's `data-kept`.
    const copied = copy.querySelectorAll<HTMLElement>("*")
    for (const popup of main.querySelectorAll('[role="dialog"], [role="alertdialog"]')) {
      if (popup.closest("[data-kept]")) continue
      let over: Element | null = null
      for (let element: Element | null = popup; element && element !== main; element = element.parentElement) {
        if (getComputedStyle(element).position === "fixed") over = element
      }
      if (over) copied[all.indexOf(over)].style.display = "none"
    }
    // Nor two things one id, or a choice made in one undo the other's.
    for (const named of copy.querySelectorAll("[id]:not(svg *), [name]")) {
      named.removeAttribute("id")
      named.removeAttribute("name")
    }
    this.left.set(this.here, { ...place, copy })
    for (const oldest of this.left.keys()) {
      if (this.left.size <= MOST_KEPT) break
      this.left.delete(oldest)
    }
    return null
  }

  componentDidUpdate(before: Props) {
    if (before.address === this.props.address) return
    this.here = nameOf(new URL(window.location.href))
    if (isPassing()) return sayPassing(false)
    const back = isGoingBack()
    sayGoingBack(false)
    if (this.finish) this.finish()
    else {
      this.drop()
      if (back) this.putBack(isClosing())
    }
    this.readySoon()
  }

  /** Puts the page before this one under it, once this one's had time to come in. */
  private readySoon() {
    window.clearTimeout(this.readying)
    if (!IPHONE_APP) return
    this.readying = window.setTimeout(() => {
      if (this.finish || this.swipe) return this.readySoon()
      const main = pageNow()
      const way = main && this.wayOffPage(main, true)
      if (way) this.lay(way.to)
    }, READY_MS)
  }

  /**
   * Goes down a page that's been gone back to with a button to where it was
   * left. Straight away, for a piece's photo to fly back to its tile there,
   * and again as the rest of the page comes in, if it's still to. Or just has
   * it there, wherever it was left, for one that's closing over it
   * (./CloseDown.tsx).
   */
  private putBack(closing: boolean) {
    const place = this.places.get(this.here) ?? (closing ? { size: 0, top: 0, scrolled: [] } : undefined)
    if (!place || (!closing && place.top <= 0 && !place.scrolled.some(({ top }) => top > 0))) return
    const { here } = this
    const started = performance.now()
    let settled = started
    const check = () => {
      const now = performance.now()
      const main = pageNow()
      if (!main || !this.isBack(main, place)) settled = now
      const wait = now - settled < SETTLED_MS && now - started < ARRIVE_MS && this.touched < started && this.here === here
      if (wait) requestAnimationFrame(check)
    }
    check()
  }

  private onMoved = () => {
    this.touched = performance.now()
  }

  private drop() {
    this.under?.element.remove()
    this.under = null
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
    return { moves, go: () => button.click(), to: null, page: false, whole: moves === over, own: over.dataset.swipe === "own", width: moves.offsetWidth }
  }

  private wayOffPage(main: HTMLElement, whateversOver = false): Way | null {
    // Something over the page that's to be gone back from first.
    const over = whateversOver ? undefined : [...main.querySelectorAll<HTMLElement>("[data-swipe]")].find(isShown)
    if (over) return this.wayOver(over)
    const width = window.innerWidth
    if (!IPHONE_APP || width >= 640 || FIRST.includes(this.here)) return null
    const button = [...main.querySelectorAll<HTMLElement>("[data-back]")].find(isShown)
    if (button) {
      const href = button.getAttribute("href")
      const to = href ? nameOf(new URL(href, window.location.href)) : this.lastLeft()
      return { moves: main, go: () => button.click(), to, page: true, whole: true, width }
    }
    if (window.history.length <= 1) return null
    return { moves: main, go: this.props.back, to: this.lastLeft(), page: true, whole: true, width }
  }

  // A page's back button, by a finger or by a swipe: the page it goes to is
  // put back as it was left.
  private onPress = (event: MouseEvent) => {
    if (event.target instanceof Element) sayGoingBack(event.target.closest("[data-back]") !== null)
  }

  private lastLeft = () => [...this.left.keys()].at(-1) ?? null

  private onStart = (event: TouchEvent) => {
    this.forget()
    this.touched = performance.now()
    if (event.touches.length !== 1 || this.finish || !(event.target instanceof Element)) return
    const { clientX: x, clientY: y } = event.touches[0]
    const way = this.wayFrom(event.target)
    if (!way) return
    const fromEdge = x <= EDGE
    const edgeAlone = way.moves.matches("[data-swipe-edge]") || way.moves.querySelector("[data-swipe-edge]") !== null
    if (!fromEdge && (edgeAlone || isSideways(event.target, way.moves))) return
    this.swipe = { x, y, way, readied: false, going: false, dx: 0, dy: 0, past: [{ x, at: event.timeStamp }] }
  }

  private onMove = (event: TouchEvent) => {
    const swipe = this.swipe
    if (!swipe) return
    const { clientX: x, clientY: y } = event.touches[0]
    const [dx, dy] = [x - swipe.x, Math.abs(y - swipe.y)]
    if (!swipe.going) {
      if (event.touches.length > 1 || dy > SLOP || dx < -SLOP) return this.forget()
      // The first of a row of pictures, which is only swiped the other way: an
      // iPhone would take hold of the row before it's known to be this.
      if (swipe.way.own && dx >= 2 && dx > dy * 1.5 && event.cancelable) event.preventDefault()
      // On its way to being one, so it's ready by the time it is.
      if (!swipe.readied && dx > 1 && dx > dy) {
        swipe.readied = true
        this.ready(swipe.way)
      }
      if (dx <= SLOP || dx < dy * 1.3) return
      // The page's scrolling already.
      if (!event.cancelable) return this.forget()
      swipe.going = true
      // From here, so it doesn't jump by how far it took to be sure.
      swipe.x = x
      swipe.y = y
      this.begin(swipe.way)
      if (swipe.way.own) this.say(swipe.way, SWIPE.begins, { x, y })
    }
    if (event.cancelable) event.preventDefault()
    swipe.dx = Math.max(0, x - swipe.x)
    swipe.dy = y - swipe.y
    swipe.past = [...swipe.past.filter(({ at }) => event.timeStamp - at < 90), { x, at: event.timeStamp }]
    // Once each time the screen's drawn, however often the finger's heard from.
    this.drawing ||= requestAnimationFrame(() => {
      this.drawing = 0
      if (this.swipe?.going) this.place(this.swipe.way, this.swipe.dx, this.swipe.dy)
    })
  }

  /** It wasn't a swipe after all. */
  private forget() {
    if (this.swipe?.readied) this.clear(this.swipe.way)
    this.swipe = null
  }

  private onEnd = (event: TouchEvent) => {
    const swipe = this.swipe
    if (!swipe?.going) return this.forget()
    this.swipe = null
    const first = swipe.past[0]
    const last = swipe.past.at(-1)!
    const speed = event.timeStamp - last.at > 60 ? 0 : (last.x - first.x) / Math.max(1, last.at - first.at)
    this.settle(swipe.way, swipe.dx > swipe.way.width * FAR ? speed > -FAST : speed > FAST && swipe.dx > 20, swipe.dx, speed, swipe.dy)
  }

  private onCancel = () => {
    const swipe = this.swipe
    if (!swipe?.going) return this.forget()
    this.swipe = null
    this.settle(swipe.way, false, swipe.dx, 0, swipe.dy)
  }

  /** Has what's to move drawn by itself, so that moving it is only moving it. */
  private ready(way: Way) {
    if (!way.page) return void (way.moves.style.willChange = "transform, opacity")
    if (way.stays) return
    // What's fixed to the screen is fixed to the page instead, once it moves.
    const staying = [...way.moves.querySelectorAll<HTMLElement>("[data-stays]")].filter(isShown)
    const were = staying.map((element) => element.getBoundingClientRect().top)
    way.moves.style.willChange = "transform"
    way.moves.style.boxShadow = "0 0 28px rgb(0 0 0 / 0.18)"
    // Nor cut off where the page now ends.
    if (staying.length > 0) way.moves.style.overflow = "visible"
    way.stays = staying.map((element, i) => ({
      element,
      down: element.getBoundingClientRect().top - were[i],
      size: parseFloat(getComputedStyle(element).scale) || 1,
    }))
    this.keep(way, 0)
  }

  private keep(way: Way, dx: number) {
    for (const { element, down, size } of way.stays ?? []) {
      element.style.transform = `translate3d(${-dx / size}px, ${-down / size}px, 0)`
    }
  }

  private begin(way: Way) {
    // What was pressed isn't, once it's a swipe.
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
    // How it came in still holds it where it ended (piece-details-in), and
    // would keep it there.
    for (const done of way.moves.getAnimations()) if (done.playState === "finished") done.cancel()
    way.moves.style.transition = "none"
    this.ready(way)
    if (!way.page) return
    if (this.under?.name !== way.to) this.lay(way.to)
    const { dataset } = this.under!.element
    dataset.shown = ""
    // It's what's there already, not another that comes with the page.
    if (way.stays?.length) dataset.stays = ""
  }

  /**
   * Puts the page that's gone back to under this one, as it was left; or only
   * paper, if it isn't known. It's all but see-through until it's `data-shown`,
   * for a page that's pulled down past its top: drawn, though, unlike what's
   * hidden.
   */
  private lay(name: string | null) {
    this.drop()
    const element = document.createElement("div")
    element.className = "page-under"
    element.inert = true
    element.setAttribute("aria-hidden", "true")
    const left = name === null ? undefined : this.left.get(name)
    const shade = document.createElement("i")
    const within = document.createElement("div")
    element.append(within, shade)
    this.under = { name, element, shade, left }
    this.slide(this.under, 0, window.innerWidth)
    if (left) {
      left.copy.removeAttribute("style")
      within.append(left.copy)
    }
    document.body.append(element)
    if (!left) return
    within.scrollTop = left.top
    const parts = left.copy.querySelectorAll("*")
    for (const { at, top, left: across } of left.scrolled) parts[at]?.scrollTo({ top, left: across, behavior: "instant" })
    // Its photos too, but only what's seen of them.
    for (const image of left.copy.querySelectorAll("img")) {
      if (!onScreen(image)) continue
      image.loading = "eager"
      image.decoding = "sync"
    }
  }

  private slide({ element, shade }: Under, part: number, width: number) {
    element.style.transform = `translate3d(${-BEHIND * width * (1 - part)}px, 0, 0)`
    shade.style.opacity = String(SHADE * (1 - part))
  }

  private say(way: Way, what: string, detail: object) {
    way.moves.dispatchEvent(new CustomEvent(what, { detail }))
  }

  private place(way: Way, dx: number, dy = 0) {
    if (way.own) return this.say(way, SWIPE.moves, { dx, dy })
    const part = Math.min(1, dx / way.width)
    way.moves.style.transform = `translate3d(${dx}px, 0, 0)`
    if (!way.page) {
      way.moves.style.opacity = way.whole ? "" : String(1 - part * 0.6)
      return
    }
    this.keep(way, dx)
    if (this.under) this.slide(this.under, part, way.width)
  }

  private settle(way: Way, goes: boolean, dx: number, speed: number, dy: number) {
    cancelAnimationFrame(this.drawing)
    this.drawing = 0
    this.place(way, dx, dy)
    if (way.own) return this.say(way, SWIPE.ends, { goes })
    const rest = goes ? way.width - dx : dx
    // It carries on at the speed the finger had, and slows to its place.
    const pace = Math.max(0, goes ? speed : -speed)
    const ms = quiet() ? 0 : Math.round(Math.min(340, Math.max(200, (rest * 2) / Math.max(1, pace))))
    const start = Math.min(3.4, Math.max(1.4, (pace * ms) / Math.max(1, rest)))
    const how = `${ms}ms cubic-bezier(0.25, ${(0.25 * start).toFixed(3)}, 0.35, 1)`
    // So it starts from where it is.
    void way.moves.offsetWidth
    const staying = way.stays?.map(({ element }) => element) ?? []
    for (const one of way.page && this.under ? [way.moves, this.under.element, this.under.shade, ...staying] : [way.moves]) {
      one.style.transition = `transform ${how}, opacity ${how}`
    }
    this.place(way, goes ? way.width : 0)
    // Nothing else is swiped until this is done.
    this.finish = () => {}
    this.later(ms + 10, () => {
      if (!goes) return this.reset(way)
      if (way.page) {
        // It's reset as the next page takes its place, or if none does.
        const arrive = () => {
          if (this.finish !== arrive) return
          this.finish = null
          this.arrive(way)
        }
        this.finish = arrive
        this.later(1500, arrive)
        letPhotosFly(false)
        sayGoingBack(true)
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
    this.clear(way)
    if (!way.page || !this.under) return
    // It stays, for the next time.
    const { element, shade } = this.under
    delete element.dataset.shown
    delete element.dataset.stays
    element.style.transition = shade.style.transition = ""
  }

  private clear({ moves, stays = [] }: Way) {
    for (const { style } of [moves, ...stays.map(({ element }) => element)]) {
      for (const what of ["transition", "will-change", "transform", "opacity", "box-shadow", "overflow"]) style.removeProperty(what)
    }
  }

  /**
   * The page it went back to is here. The picture of it as it was left stays
   * over it until it's the same: as far down, with its pieces in and its
   * photos drawn.
   */
  private arrive(way: Way) {
    this.clear(way)
    const under = this.under
    this.under = null
    const done = () => {
      letPhotosFly(true)
      under?.element.remove()
    }
    if (!under?.left) return done()
    const { element, left } = under
    element.dataset.over = ""
    delete element.dataset.stays
    const started = performance.now()
    let settled = started
    const check = () => {
      const now = performance.now()
      // Asked for each time: a page can be put up again as it gets its things.
      const main = pageNow()
      if (!main || !this.isBack(main, left)) settled = now
      // Not once it's touched, or it'd be held against the finger.
      const wait = now - settled < SETTLED_MS && now - started < ARRIVE_MS && this.touched < started
      if (wait) return void requestAnimationFrame(check)
      element.style.transition = "opacity 140ms ease-out"
      element.style.opacity = "0"
      this.later(quiet() ? 0 : 160, done)
    }
    check()
  }

  /** Has a page be as it was left, without coming in as a new one does. Whether it is, yet. */
  private isBack(main: HTMLElement, left: Place): boolean {
    for (const coming of main.getAnimations({ subtree: true })) {
      if (coming.effect?.getComputedTiming().endTime !== Infinity) coming.finish()
    }
    const there = this.scrollBack(main, left)
    let drawn = true
    for (const image of main.querySelectorAll("img")) {
      if (!onScreen(image)) continue
      image.decoding = "sync"
      if (!image.complete) drawn = false
    }
    return there && drawn && !main.querySelector(".skeleton") && main.querySelectorAll("*").length > left.size * 0.7
  }

  /** Puts a page back to how far down it was. Whether it could be, yet. */
  private scrollBack(main: HTMLElement, from: Place): boolean {
    if (from.top) window.scrollTo({ top: from.top, behavior: "instant" })
    let there = !from.top || window.scrollY >= from.top - 2
    for (const { top, className, nth } of from.scrolled) {
      if (top <= 0) continue
      const part = [...main.querySelectorAll<HTMLElement>("*")].filter((element) => element.className === className)[nth]
      if (!part) there = false
      else if (part.dataset.ownPlace === undefined) {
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
