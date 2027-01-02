import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react"
import { IPHONE_APP } from "@/app/address"
import { EDGE as BACK_EDGE } from "./sideways"
import { BROWSER_EDGE, goesFrom, pastTheLast, since, slideHome, SLOP, speedOf, type Past } from "./swiping"

// One of a row of them at a time, by when it was: a profile's months
// (app/outfits/Months.tsx) and the feed's weeks (app/feed/YourWeek.tsx).
// Swiped, or with the arrows beside its name, what's in it slides off to one
// side as the next one's comes in from the other, and the one name fades into
// the other. What's under it goes up or down with how tall each is. There's
// nothing after the last, and it only gives a little.
//
// On what's drawn: `data-name` and `data-days`, each with the name of the one
// it's of.

type Slide<T> = {
  from: T
  to: T | null
  dx: number
  width: number
  // How tall the days of each are.
  tall: [number, number]
}
type Drag<T> = Slide<T> & { x: number; y: number; going: boolean; past: Past }

/**
 * `on` is the one that's open; their names are in the order they come in. What
 * comes back: `both`, to draw, which are two while it's going from one to the
 * other; `press`, for the arrows; and where each part goes. `area` is round it
 * all, `box` round the days, and `grip` round what's swiped, if it isn't all
 * of it, which needs a `touch-action` of its own (`touch-pan-y`), for whatever
 * else is swiped round it to leave it be (./sideways.ts). `nameGoes` is how far
 * a name goes as its days go all the way: clear of the other's.
 */
export function useSlides<T extends { name: string }>({
  on,
  step,
  beside,
  isLast,
  nameGoes,
}: {
  on: T
  step: (by: 1 | -1) => void
  beside: (one: T, by: 1 | -1) => T
  isLast: (one: T) => boolean
  nameGoes: number
}) {
  const area = useRef<HTMLDivElement>(null)
  const grip = useRef<HTMLDivElement>(null)
  const box = useRef<HTMLDivElement>(null)
  // The two there are while it's going from one to the other.
  const [pair, setPair] = useState<{ from: T; to: T } | null>(null)
  if (pair && on.name !== pair.from.name && on.name !== pair.to.name) setPair(null)
  const latest = useRef({ on, step, beside, isLast })
  useLayoutEffect(() => {
    latest.current = { on, step, beside, isLast }
  })
  // Puts the one that's just been put up where it is in the slide.
  const place = useRef<() => void>(() => {})
  useLayoutEffect(() => place.current(), [pair])
  const press = useRef<(by: 1 | -1) => void>(() => {})

  useEffect(() => {
    const [whole, swiped, days] = [area.current!, grip.current ?? area.current!, box.current!]
    let drag: Drag<T> | null = null
    // Gone to with an arrow, and not yet under way.
    let pressed: Slide<T> | null = null
    let drawing = 0
    let timer = 0
    // Ends the slide that's under way now, if there is one.
    let finish: (() => void) | null = null

    const part = (what: "name" | "days", of: T | null) => (of ? whole.querySelector<HTMLElement>(`[data-${what}="${of.name}"]`) : null)
    const side = ({ from, to }: Slide<T>) => (to && to.name < from.name ? -1 : 1)
    const measure = (now: Slide<T>) => {
      now.width = days.clientWidth
      now.tall = [part("days", now.from)?.offsetHeight ?? 0, part("days", now.to)?.offsetHeight ?? 0]
    }
    const put = (now: Slide<T>, dx: number) => {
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
      at(part("name", from), (dx / width) * nameGoes, 1 - gone)
      at(part("name", to), (coming / width) * nameGoes, gone)
      if (to) Object.assign(days.style, { overflow: "clip", height: `${tall[0] + (tall[1] - tall[0]) * gone}px` })
    }
    const given = ({ to, dx, width }: Slide<T>) => (to ? dx : pastTheLast(dx, width))
    const clear = (of: T | null) => {
      for (const element of [part("name", of), part("days", of)]) for (const what of ["transform", "transition", "opacity"]) element?.style.removeProperty(what)
      for (const what of ["overflow", "height", "transition"]) days.style.removeProperty(what)
    }

    const settle = (now: Slide<T>, goes: boolean, speed: number) => {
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
        if (goes && latest.current.on.name === from.name && performance.now() - started < 1500) return void (timer = window.setTimeout(done, 16))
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
      const from = latest.current.on
      const to = latest.current.beside(from, by)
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
      drag = { x, y, from: latest.current.on, to: null, going: false, dx: 0, width: days.clientWidth, tall: [0, 0], past: [{ x, at: event.timeStamp }] }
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
      const to = drag.dx === 0 ? drag.to : by === 1 && latest.current.isLast(drag.from) ? null : latest.current.beside(drag.from, by)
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
  }, [nameGoes])

  const go = useCallback((by: 1 | -1) => press.current(by), [])
  return { area, grip, box, both: pair ? [pair.from, pair.to] : [on], press: go }
}
