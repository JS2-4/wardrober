"use client"

import { createContext, useContext, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react"
import { IPHONE_APP } from "@/app/address"
import { EDGE as BACK_EDGE, isSideways, onlyWay } from "./sideways"

// What's under a row of tabs, swiped left and right to go from one to the
// next: the closet's categories, the outfits' tabs, and the feed's two. The
// page follows the finger with the next one beside it, and goes if it's let
// go of past a third of the way or with a flick. Before the first and after
// the last there's nothing to go to, and it only gives a little: it's never
// from one section to another, which are the bar's along the bottom
// (./PhoneNav.tsx).
//
// Each tab has a part of the page of its own, which scrolls by itself, so the
// next one starts at its top. Or, on a page that scrolls as a whole with its
// tabs part-way down it, as a profile's are (`flows`), each is as tall as it
// is: anywhere on the page is swiped, and the next one's top is under the row
// of tabs, wherever down the last one it's gone from. The one that's swiped to
// is put up as it's swiped, and is the same one, not another like it, once it's there; what's in
// it is just there, rather than coming in as it does for a tab that's tapped
// (useStill).
//
// It isn't started on what's swiped sideways itself, nor on a popup, nor, in a
// browser, from the edge of the screen, where the browser's own swipe is.
//
// PIECE DETAILS goes from piece to piece the same way (app/item/[id]), each a
// page of its own rather than a tab. There the left edge of the screen is for
// going back (`edgeGoesBack`, ./SwipeBack.tsx) in the app too.

const SLOP = 9
const EDGE = 26
// How far across, or how fast (pixels a millisecond), it has to be let go.
const FAR = 0.33
const FAST = 0.3

const Still = createContext(false)

/** Whether this was put up by a swipe, and so is just there rather than coming in. */
export function useStill(): boolean {
  const still = useContext(Still)
  const [was] = useState(still)
  return was
}

/** Fades in as it's put up, unless it was swiped to. */
export function FadesIn({ className = "", children }: { className?: string; children: ReactNode }) {
  return <div className={`${useStill() ? "" : "animate-fade-in"} ${className}`}>{children}</div>
}

/** What scrolls, of what an element's in. */
function scrollerOf(element: HTMLElement): HTMLElement | null {
  for (let around = element.parentElement; around; around = around.parentElement) {
    if (/auto|scroll/.test(getComputedStyle(around).overflowY)) return around
  }
  return null
}

const quiet = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches

/** Has a row of tabs that scrolls show one of them (`data-tab`), in its middle if there's room for that. */
export function showTab(row: HTMLElement | null, tab: string) {
  const button = row?.querySelector<HTMLElement>(`[data-tab="${tab}"]`)
  if (!row || !button) return
  const [around, at] = [row.getBoundingClientRect(), button.getBoundingClientRect()]
  row.scrollTo({ left: row.scrollLeft + at.left - around.left - (around.width - at.width) / 2, behavior: quiet() ? "instant" : "smooth" })
}

type Drag<Tab> = {
  x: number
  y: number
  // The way that's for what's under the finger, not this.
  not: string | null
  from: Tab
  to: Tab | null
  going: boolean
  dx: number
  width: number
  // On a page that scrolls as a whole: how far down it is, how much of it there
  // is but for the tab that's open, and how far down it'll be on the other.
  down: number
  rest: number
  goal: number
  past: { x: number; at: number }[]
}

export function SwipeTabs<Tab extends string>({
  tabs,
  at,
  onSwipe,
  edgeGoesBack = false,
  firstGoesBack = false,
  flows = false,
  children,
}: {
  tabs: readonly Tab[]
  // The one that's open, and being swiped to another.
  at: Tab
  onSwipe: (to: Tab) => void
  edgeGoesBack?: boolean
  // Before the first, there's the page before this one (./SwipeBack.tsx).
  firstGoesBack?: boolean
  // The page they're on scrolls as a whole, with their row right before this.
  flows?: boolean
  // What's on one of them. `leaving`: it's been swiped away from, and is on its way out.
  children: (tab: Tab, leaving: boolean) => ReactNode
}) {
  const box = useRef<HTMLDivElement>(null)
  // The two there are while it's swiped.
  const [pair, setPair] = useState<{ from: Tab; to: Tab } | null>(null)
  if (pair && at !== pair.from && at !== pair.to) setPair(null)
  const latest = useRef({ tabs, at, onSwipe, edgeGoesBack, firstGoesBack })
  useLayoutEffect(() => {
    latest.current = { tabs, at, onSwipe, edgeGoesBack, firstGoesBack }
  })
  // Puts the one that's just been put up where it is in the swipe.
  const place = useRef<() => void>(() => {})
  useLayoutEffect(() => place.current(), [pair])

  // Another tab starts at its top: whatever goes by how far down the page is,
  // as the bar along the bottom does (./useSmallBar.ts), hears it.
  const was = useRef(at)
  useEffect(() => {
    if (was.current === at) return
    was.current = at
    for (const part of box.current?.querySelectorAll(`[data-panel="${at}"] .overflow-y-auto`) ?? []) part.dispatchEvent(new Event("scroll"))
  }, [at])

  useEffect(() => {
    const whole = box.current!
    const page = flows ? scrollerOf(whole) : null
    // What the finger's on.
    const under = page ?? whole
    let drag: Drag<Tab> | null = null
    let drawing = 0
    let gliding = 0
    let timer = 0
    // Ends the slide that's under way now, if there is one.
    let finish: (() => void) | null = null

    const panel = (tab: Tab | null) => (tab === null ? null : whole.querySelector<HTMLElement>(`:scope > [data-panel="${tab}"]`))
    const side = ({ from, to }: Drag<Tab>) => (to !== null && latest.current.tabs.indexOf(to) < latest.current.tabs.indexOf(from) ? -1 : 1)
    // Each keeps its place on the screen, however far down the page is.
    const level = ({ from, to, down, goal }: Drag<Tab>) => {
      if (!page) return
      const [leaving, coming] = [panel(from), panel(to)]
      if (leaving) leaving.style.top = `${page.scrollTop - down}px`
      if (coming) coming.style.top = `${page.scrollTop - goal}px`
    }
    // As far down as it is, but not past the row of tabs, or the other's end.
    const goalOf = ({ to, down, rest }: Drag<Tab>) => {
      const coming = panel(to)
      if (!page || !coming) return down
      const row = whole.previousElementSibling ?? whole
      const top = row.getBoundingClientRect().top - page.getBoundingClientRect().top + page.scrollTop
      return Math.max(0, Math.min(down, top, rest + coming.offsetHeight - page.clientHeight))
    }
    const put = (now: Drag<Tab>, dx: number) => {
      const [leaving, coming] = [panel(now.from), panel(now.to)]
      if (leaving) leaving.style.transform = `translate3d(${dx}px, 0, 0)`
      if (coming) coming.style.transform = `translate3d(${dx + side(now) * now.width}px, 0, 0)`
    }
    // Past the last one it gives less and less.
    const given = ({ to, dx, width }: Drag<Tab>) => (to !== null ? dx : Math.sign(dx) * width * (1 - 1 / ((Math.abs(dx) * 0.35) / width + 1)))
    place.current = () => {
      if (!drag?.going) return
      drag.goal = goalOf(drag)
      level(drag)
      put(drag, given(drag))
    }
    const clear = (element: HTMLElement | null) => {
      for (const what of ["transform", "transition", "top"]) element?.style.removeProperty(what)
    }
    // The page goes to where it'll be on the other as that comes in.
    const glide = (now: Drag<Tab>, ms: number) => {
      if (!page || now.goal === now.down) return
      // As much of it as there was, till it's there.
      whole.style.minHeight = `${whole.offsetHeight}px`
      const started = performance.now()
      const step = () => {
        const part = ms > 0 ? Math.min(1, (performance.now() - started) / ms) : 1
        page.scrollTop = now.down + (now.goal - now.down) * (1 - (1 - part) ** 3)
        level(now)
        if (part < 1) gliding = requestAnimationFrame(step)
      }
      gliding = requestAnimationFrame(step)
    }

    const settle = (now: Drag<Tab>, goes: boolean, speed: number) => {
      cancelAnimationFrame(drawing)
      drawing = 0
      const from = given(now)
      const end = goes ? -side(now) * now.width : 0
      const rest = Math.abs(end - from)
      // It carries on at the speed the finger had, and slows to its place.
      const pace = Math.max(0, speed * Math.sign(end - from))
      const ms = quiet() ? 0 : Math.round(Math.min(360, Math.max(200, (rest * 2.2) / Math.max(0.9, pace))))
      const start = Math.min(3.4, Math.max(1.2, (pace * ms) / Math.max(1, rest)))
      put(now, from)
      void whole.offsetWidth
      for (const one of [panel(now.from), panel(now.to)]) {
        if (one) one.style.transition = `transform ${ms}ms cubic-bezier(0.25, ${(0.25 * start).toFixed(3)}, 0.3, 1)`
      }
      put(now, end)
      const { to } = now
      const started = performance.now()
      const done = () => {
        window.clearTimeout(timer)
        // The feed's is in its address, which can take a moment to change.
        if (goes && latest.current.at === now.from && performance.now() - started < 1500) return void (timer = window.setTimeout(done, 16))
        finish = null
        cancelAnimationFrame(gliding)
        if (page && goes) page.scrollTop = now.goal
        whole.style.removeProperty("min-height")
        // The other goes as it is, off the screen.
        clear(goes ? panel(to) : panel(now.from))
        setPair(null)
      }
      finish = done
      timer = window.setTimeout(done, ms + 10)
      if (goes && to !== null) {
        glide(now, ms)
        latest.current.onSwipe(to)
      }
    }

    const onStart = (event: TouchEvent) => {
      const before = drag
      drag = null
      // Another finger, part-way.
      if (before?.going) return settle(before, false, 0)
      finish?.()
      const { tabs, at, edgeGoesBack } = latest.current
      if (finish || event.touches.length !== 1 || !(event.target instanceof Element) || !tabs.includes(at) || tabs.length < 2) return
      const { clientX: x, clientY: y } = event.touches[0]
      if (!IPHONE_APP && (x < EDGE || x > window.innerWidth - EDGE)) return
      if (edgeGoesBack && x <= BACK_EDGE) return
      if (isSideways(event.target, under)) return
      for (let element: Element | null = event.target; element && element !== under; element = element.parentElement) {
        if (getComputedStyle(element).position === "fixed") return
      }
      const down = page?.scrollTop ?? 0
      drag = { x, y, not: onlyWay(event.target), from: at, to: null, going: false, dx: 0, width: whole.clientWidth, down, rest: page ? page.scrollHeight - whole.offsetHeight : 0, goal: down, past: [{ x, at: event.timeStamp }] }
    }

    const onMove = (event: TouchEvent) => {
      if (!drag) return
      const { clientX: x, clientY: y } = event.touches[0]
      if (!drag.going) {
        const [dx, dy] = [Math.abs(x - drag.x), Math.abs(y - drag.y)]
        // The page is being scrolled, or it's a pinch.
        if (event.touches.length > 1 || dy > SLOP || (dx > SLOP && (dx < dy * 1.3 || !event.cancelable))) drag = null
        if (!drag || dx <= SLOP) return
        const { tabs, firstGoesBack } = latest.current
        const way = x < drag.x ? "left" : "right"
        if (drag.not === way || (firstGoesBack && way === "right" && drag.from === tabs[0])) return void (drag = null)
        drag.going = true
        // From here, so it doesn't jump by how far it took to be sure.
        drag.x = x
        if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
      }
      if (event.cancelable) event.preventDefault()
      const { tabs } = latest.current
      drag.dx = Math.max(-drag.width, Math.min(drag.width, x - drag.x))
      drag.past = [...drag.past.filter(({ at }) => event.timeStamp - at < 90), { x, at: event.timeStamp }]
      const to = drag.dx === 0 ? drag.to : (tabs[tabs.indexOf(drag.from) + (drag.dx < 0 ? 1 : -1)] ?? null)
      if (to !== drag.to) {
        drag.to = to
        setPair(to === null ? null : { from: drag.from, to })
      }
      // Once each time the screen's drawn, however often the finger's heard from.
      drawing ||= requestAnimationFrame(() => {
        drawing = 0
        place.current()
      })
    }

    const onEnd = (event: TouchEvent) => {
      const now = drag
      drag = null
      if (!now?.going) return
      const [first, last] = [now.past[0], now.past.at(-1)!]
      const speed = event.timeStamp - last.at > 60 ? 0 : (last.x - first.x) / Math.max(1, last.at - first.at)
      // Which way it's going, and how fast that way.
      const way = Math.sign(now.dx)
      const along = speed * way
      const goes = event.type !== "touchcancel" && now.to !== null && (Math.abs(now.dx) > now.width * FAR ? along > -FAST : along > FAST && Math.abs(now.dx) > 16)
      settle(now, goes, speed)
    }

    under.addEventListener("touchstart", onStart, { passive: true })
    // Not passive: a swipe that's begun stops the page scrolling with it.
    under.addEventListener("touchmove", onMove, { passive: false })
    under.addEventListener("touchend", onEnd)
    under.addEventListener("touchcancel", onEnd)
    return () => {
      window.clearTimeout(timer)
      cancelAnimationFrame(drawing)
      cancelAnimationFrame(gliding)
      under.removeEventListener("touchstart", onStart)
      under.removeEventListener("touchmove", onMove)
      under.removeEventListener("touchend", onEnd)
      under.removeEventListener("touchcancel", onEnd)
    }
  }, [flows])

  return (
    <div ref={box} className={`relative ${flows ? "[overflow-x:clip]" : "min-h-0 flex-1 overflow-hidden"}`}>
      {tabs
        .filter((tab) => tab === at || tab === pair?.from || tab === pair?.to)
        .map((tab) => (
          <div key={tab} data-panel={tab} inert={tab !== at} className={!flows ? "absolute inset-0 flex flex-col" : tab === at ? "relative" : "absolute inset-x-0 top-0"}>
            <Still value={pair !== null && tab === pair.to}>{children(tab, pair?.from === tab && at !== tab)}</Still>
          </div>
        ))}
    </div>
  )
}
