"use client"

import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react"
import { IPHONE_APP } from "@/app/address"
import { EDGE as BACK_EDGE } from "@/components/sideways"
import { BROWSER_EDGE, goesFrom, pastTheLast, since, slideHome, SLOP, speedOf, type Past } from "@/components/swiping"
import { loadAhead } from "../loadAhead"
import { smallFront } from "../smallPhotos"
import { LoadingMonth, monthOf, MonthBar, MonthName, Weekdays, type Month, type MonthOn } from "./Month"

// A profile's calendar, a month at a time: swiped on the month's name, or with
// the arrows beside it, the days slide off to one side as the next month's come
// in from the other, and the one name fades into the other. What's under the
// calendar goes up or down with how many weeks the month has. There's nothing
// after this month, and it only gives a little.
//
// The days, as the rest of the page, are swiped between POSTS and CALENDAR
// (components/SwipeTabs.tsx), and from the screen's edge, in the app, someone
// else's is gone back from (components/SwipeBack.tsx). Both leave what has a
// `touch-action` of its own, as the name's row has, to itself.

// How far a month's name goes as its days go all the way: clear of the other's.
const NAME_GOES = 160

type Slide = {
  from: Month
  to: Month | null
  dx: number
  width: number
  // How tall the days of each are.
  tall: [number, number]
}
type Drag = Slide & { x: number; y: number; going: boolean; past: Past }

/** Has what the days of a month show here before it's gone to. */
export function usePicturesAhead(outfits: ({ pictureUrl?: string | null; pieces: Parameters<typeof smallFront>[0][] } | undefined)[]) {
  const pictures = outfits.flatMap((outfit) => outfit?.pictureUrl ?? outfit?.pieces.map(smallFront) ?? []).join(" ")
  useEffect(() => {
    if (pictures) loadAhead(pictures.split(" "))
  }, [pictures])
}

export function Months({
  month,
  daysWorn,
  loading,
  children,
}: {
  month: MonthOn
  daysWorn: (of: Month) => number | undefined
  /** Whether this month's are still on their way. */
  loading: boolean
  /** A month's days. */
  children: (of: Month) => ReactNode
}) {
  const area = useRef<HTMLDivElement>(null)
  const row = useRef<HTMLDivElement>(null)
  const box = useRef<HTMLDivElement>(null)
  // The two there are while it's going from one to the other.
  const [pair, setPair] = useState<{ from: Month; to: Month } | null>(null)
  if (pair && month.name !== pair.from.name && month.name !== pair.to.name) setPair(null)
  const latest = useRef(month)
  useLayoutEffect(() => {
    latest.current = month
  })
  // Puts the one that's just been put up where it is in the slide.
  const place = useRef<() => void>(() => {})
  useLayoutEffect(() => place.current(), [pair])
  const press = useRef<(by: 1 | -1) => void>(() => {})

  useEffect(() => {
    const [whole, swiped, days] = [area.current!, row.current!, box.current!]
    let drag: Drag | null = null
    // Gone to with an arrow, and not yet under way.
    let pressed: Slide | null = null
    let drawing = 0
    let timer = 0
    // Ends the slide that's under way now, if there is one.
    let finish: (() => void) | null = null

    const part = (what: "name" | "days", of: Month | null) => (of ? whole.querySelector<HTMLElement>(`[data-${what}="${of.name}"]`) : null)
    const side = ({ from, to }: Slide) => (to && to.name < from.name ? -1 : 1)
    const measure = (now: Slide) => {
      now.width = days.clientWidth
      now.tall = [part("days", now.from)?.offsetHeight ?? 0, part("days", now.to)?.offsetHeight ?? 0]
    }
    const put = (now: Slide, dx: number) => {
      const { from, width, tall } = now
      // Not till it's been put up.
      const to = part("days", now.to) && now.to
      // How much of the way it's gone.
      const gone = to ? Math.min(1, Math.abs(dx) / width) : 0
      const at = (element: HTMLElement | null, x: number, shows: number | null) => {
        if (!element) return
        element.style.transform = `translate3d(${x}px, 0, 0)`
        if (shows !== null) element.style.opacity = String(shows)
      }
      const coming = dx + side(now) * width
      at(part("days", from), dx, null)
      at(part("days", to), coming, null)
      at(part("name", from), (dx / width) * NAME_GOES, 1 - gone)
      at(part("name", to), (coming / width) * NAME_GOES, gone)
      if (to) Object.assign(days.style, { overflow: "clip", height: `${tall[0] + (tall[1] - tall[0]) * gone}px` })
    }
    const given = ({ to, dx, width }: Slide) => (to ? dx : pastTheLast(dx, width))
    const clear = (of: Month | null) => {
      for (const element of [part("name", of), part("days", of)]) for (const what of ["transform", "transition", "opacity"]) element?.style.removeProperty(what)
      for (const what of ["overflow", "height", "transition"]) days.style.removeProperty(what)
    }

    const settle = (now: Slide, goes: boolean, speed: number) => {
      cancelAnimationFrame(drawing)
      drawing = 0
      const { from, to } = now
      const start = given(now)
      const end = goes ? -side(now) * now.width : 0
      const { ms, easing } = slideHome(end - start, speed)
      put(now, start)
      void days.offsetWidth
      const how = `${ms}ms ${easing}`
      for (const one of [from, to]) {
        for (const element of [part("name", one), part("days", one)]) if (element) element.style.transition = `transform ${how}, opacity ${how}`
      }
      days.style.transition = `height ${how}`
      put(now, end)
      const started = performance.now()
      const done = () => {
        window.clearTimeout(timer)
        // Not before it's the one that's open.
        if (goes && latest.current.name === from.name && performance.now() - started < 1500) return void (timer = window.setTimeout(done, 16))
        finish = null
        // The other goes as it is, out of sight.
        clear(goes ? to : from)
        setPair(null)
      }
      finish = done
      timer = window.setTimeout(done, ms + 10)
      if (goes) latest.current.step(side(now))
    }

    place.current = () => {
      if (pressed) {
        const now = pressed
        pressed = null
        measure(now)
        return settle(now, true, 0)
      }
      if (!drag?.going) return
      measure(drag)
      put(drag, given(drag))
    }

    press.current = (by) => {
      finish?.()
      const from = latest.current
      const to = monthOf(from.name, by)
      // Still on its way to another, or held by a finger.
      if (finish || drag?.going) return
      pressed = { from, to, dx: 0, width: 0, tall: [0, 0] }
      setPair({ from, to })
    }

    const onStart = (event: TouchEvent) => {
      const before = drag
      drag = null
      // Another finger, part-way.
      if (before?.going) return settle(before, false, 0)
      finish?.()
      if (finish || event.touches.length !== 1) return
      const { clientX: x, clientY: y } = event.touches[0]
      const isBack = IPHONE_APP ? x <= BACK_EDGE && whole.closest("[data-swipe-edge]") !== null : x < BROWSER_EDGE || x > window.innerWidth - BROWSER_EDGE
      if (isBack) return
      drag = { x, y, from: latest.current, to: null, going: false, dx: 0, width: days.clientWidth, tall: [0, 0], past: [{ x, at: event.timeStamp }] }
    }

    const onMove = (event: TouchEvent) => {
      if (!drag) return
      const { clientX: x, clientY: y } = event.touches[0]
      if (!drag.going) {
        const [dx, dy] = [Math.abs(x - drag.x), Math.abs(y - drag.y)]
        // The page is being scrolled, or it's a pinch.
        if (event.touches.length > 1 || dy > SLOP || (dx > SLOP && (dx < dy * 1.3 || !event.cancelable))) drag = null
        if (!drag || dx <= SLOP) return
        drag.going = true
        // From here, so it doesn't jump by how far it took to be sure.
        drag.x = x
        if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
      }
      if (event.cancelable) event.preventDefault()
      drag.dx = Math.max(-drag.width, Math.min(drag.width, x - drag.x))
      drag.past = since(drag.past, event)
      const by = drag.dx < 0 ? 1 : -1
      const to = drag.dx === 0 ? drag.to : by === 1 && drag.from.isThisMonth ? null : monthOf(drag.from.name, by)
      if (to?.name !== drag.to?.name) {
        if (!to) clear(drag.from)
        drag.to = to
        setPair(to && { from: drag.from, to })
      }
      // Once each time the screen's drawn, however often the finger's heard from.
      drawing ||= requestAnimationFrame(() => {
        drawing = 0
        if (drag?.going) put(drag, given(drag))
      })
    }

    const onEnd = (event: TouchEvent) => {
      const now = drag
      drag = null
      if (!now?.going) return
      const speed = speedOf(now.past, event)
      settle(now, event.type !== "touchcancel" && now.to !== null && goesFrom(now.dx, now.width, speed), speed)
    }

    swiped.addEventListener("touchstart", onStart, { passive: true })
    // Not passive: a swipe that's begun stops the page scrolling with it.
    swiped.addEventListener("touchmove", onMove, { passive: false })
    swiped.addEventListener("touchend", onEnd)
    swiped.addEventListener("touchcancel", onEnd)
    return () => {
      window.clearTimeout(timer)
      cancelAnimationFrame(drawing)
      swiped.removeEventListener("touchstart", onStart)
      swiped.removeEventListener("touchmove", onMove)
      swiped.removeEventListener("touchend", onEnd)
      swiped.removeEventListener("touchcancel", onEnd)
    }
  }, [])

  const both = pair ? [pair.from, pair.to] : [month]
  const isOn = (one: Month) => one.name === month.name
  return (
    <div ref={area} className="flex flex-col gap-5">
      {/* With a little room over and under it for a finger. */}
      <div ref={row} className="-my-2.5 touch-pan-y py-2.5">
        <MonthBar month={{ ...month, step: (by) => press.current(by) }}>
          {/* They fade out before they're at the arrows. */}
          <div className="relative flex-1 overflow-x-clip [mask-image:linear-gradient(to_right,transparent,black_1rem,black_calc(100%-1rem),transparent)]">
            {both.map((one) => (
              <div key={one.name} data-name={one.name} aria-hidden={!isOn(one)} className={isOn(one) ? "" : "absolute inset-x-0 top-0"}>
                <MonthName month={one} daysWorn={daysWorn(one)} />
              </div>
            ))}
          </div>
        </MonthBar>
      </div>
      <Weekdays>
        <div className="relative">
          {/* As wide as the page, for them to go all the way off it. */}
          <div
            ref={box}
            className="relative -mx-6 overflow-x-clip px-6 sm:-mx-8 sm:px-8 sm:[mask-image:linear-gradient(to_right,transparent,black_2rem,black_calc(100%-2rem),transparent)]"
          >
            {both.map((one) => (
              <div key={one.name} data-days={one.name} inert={!isOn(one)} className={isOn(one) ? "" : "absolute inset-x-6 top-0 sm:inset-x-8"}>
                {children(one)}
              </div>
            ))}
          </div>
          {loading && (
            <div className="absolute inset-x-0 top-full pt-4">
              <LoadingMonth />
            </div>
          )}
        </div>
      </Weekdays>
    </div>
  )
}
