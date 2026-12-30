"use client"

import { useEffect, useLayoutEffect, useRef, useState } from "react"
import { createPortal } from "react-dom"
import { AddIcon, CloseIcon, MinusIcon } from "./icons"

// A piece's photo by itself, in the middle of the screen, from a tap on it on
// the piece's page. It grows from where it was, and goes back there.
//
// Closer: two fingers, a double tap (or double click) where you want to look,
// the wheel, or + and −. Then a finger moves it around, as far as its edges.
// Not zoomed in, pulling it up or down puts it away, as × and ESC do, and
// swiping it sideways turns it over, when there's a photo of the back too.
//
// What moves is written straight onto the page (View, below), not through
// React, so it keeps up with the fingers.

export type ViewedPhoto = { url: string; alt: string; flip: boolean }

const MOST = 5
// What + and − go through, and what a double tap goes to.
const STEPS = [1, 1.5, 2, 3, 4, MOST]
const DOUBLE_TAP = 2.5
// How far a finger goes before it's a drag and not a tap.
const SLOP = 8
// How far it's pulled, or how fast (pixels a millisecond), to be let go of.
const FAR = 90
const FAST = 0.45
const EASE = "cubic-bezier(0.32, 0.72, 0, 1)"
const OPEN_MS = 340
// A photo has a clear margin of its own, 12% of the piece all round
// (cropToContent in app/photoProcessing.worker.ts).
const FRAMED = 1.24
const CLOSE_MS = 280

type At = { x: number; y: number; s: number }
type Point = { x: number; y: number }
type Parts = { root: HTMLElement; shade: HTMLElement; photo: HTMLElement; controls: HTMLElement[] }
type Does = {
  /** Where its photo is on the page, to come from and go back to. */
  from: () => HTMLElement | null
  photos: () => number
  turn: (by: 1 | -1) => void
  closed: () => void
  zoomed: (to: number) => void
}

const within = (value: number, most: number) => Math.max(-most, Math.min(most, value))
// Past where it can go, a third as far as it's pulled.
const pulled = (value: number, most: number) => within(value, most) + (value - within(value, most)) / 3
const quiet = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches
const between = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y)

/** How big a photo is drawn in its <img>, which shows all of it. */
function drawn(image: HTMLImageElement, box: { width: number; height: number }) {
  const shape = image.naturalWidth > 0 ? image.naturalWidth / image.naturalHeight : 1
  const width = Math.min(box.width, box.height * shape)
  return { width, height: width / shape }
}

/** Where the photo is, and what fingers, a wheel and the buttons do to it. */
class View {
  private at: At = { x: 0, y: 0, s: 1 }
  private down = new Map<number, Point>()
  // What the fingers on it started from.
  private held: { at: At; point: Point; apart: number } | null = null
  private drag: "look" | "away" | "turn" | null = null
  private moved = false
  private past: (Point & { when: number })[] = []
  private tapped: (Point & { when: number }) | null = null
  private closing = false
  private timers = new Set<number>()

  constructor(
    private parts: Parts,
    private does: Does
  ) {
    const { root } = parts
    root.addEventListener("pointerdown", this.onDown)
    root.addEventListener("pointermove", this.onMove)
    root.addEventListener("pointerup", this.onUp)
    root.addEventListener("pointercancel", this.onUp)
    root.addEventListener("wheel", this.onWheel, { passive: false })
    // The page under it doesn't scroll, and Safari doesn't zoom it.
    for (const name of ["touchmove", "gesturestart", "gesturechange"]) root.addEventListener(name, this.stop, { passive: false })
    this.open()
  }

  end() {
    const { root } = this.parts
    root.removeEventListener("pointerdown", this.onDown)
    root.removeEventListener("pointermove", this.onMove)
    root.removeEventListener("pointerup", this.onUp)
    root.removeEventListener("pointercancel", this.onUp)
    root.removeEventListener("wheel", this.onWheel)
    for (const name of ["touchmove", "gesturestart", "gesturechange"]) root.removeEventListener(name, this.stop)
    this.timers.forEach((timer) => window.clearTimeout(timer))
  }

  private stop = (event: Event) => event.preventDefault()

  private later(ms: number, then: () => void) {
    const timer = window.setTimeout(() => {
      this.timers.delete(timer)
      then()
    }, ms)
    this.timers.add(timer)
  }

  private get image() {
    return this.parts.photo.querySelector<HTMLImageElement>("img[data-shown]")!
  }

  // ——— Putting it somewhere ———

  private put(to: At, ms = 0, ease = EASE) {
    this.at = to
    const { photo } = this.parts
    photo.style.transition = ms > 0 && !quiet() ? `transform ${ms}ms ${ease}` : "none"
    photo.style.transform = `translate3d(${to.x}px, ${to.y}px, 0) scale(${to.s})`
    if (!this.closing) this.does.zoomed(to.s)
  }

  // How much of what's round it shows: all of it, but as it's pulled away.
  private dim(shade: number, controls: number, ms = 0) {
    this.parts.shade.style.transition = `opacity ${ms}ms ease-out`
    this.parts.shade.style.opacity = `${shade}`
    for (const { style } of this.parts.controls) {
      style.transition = `opacity ${ms}ms ease-out`
      style.opacity = `${controls}`
    }
  }

  /** How far it can be moved each way at this size: to just past the piece's edges. */
  private room(s: number): Point {
    if (s <= 1) return { x: 0, y: 0 }
    const { width, height } = drawn(this.image, { width: this.parts.photo.offsetWidth, height: this.parts.photo.offsetHeight })
    return {
      x: Math.max(0, ((width / FRAMED) * s - window.innerWidth) / 2 + 24),
      y: Math.max(0, ((height / FRAMED) * s - window.innerHeight) / 2 + 24),
    }
  }

  private settled({ x, y, s }: At): At {
    const size = Math.max(1, Math.min(MOST, s))
    const room = this.room(size)
    return { x: within((x * size) / s, room.x), y: within((y * size) / s, room.y), s: size }
  }

  /** A point on the screen, from the middle of where the photo is unmoved. */
  private point({ clientX, clientY }: { clientX: number; clientY: number }): Point {
    const { photo } = this.parts
    return { x: clientX - (photo.offsetLeft + photo.offsetWidth / 2), y: clientY - (photo.offsetTop + photo.offsetHeight / 2) }
  }

  /** As it'd be at this size, with what's at this point staying there. */
  private around(point: Point, from: At, s: number): At {
    return { x: point.x - ((point.x - from.x) * s) / from.s, y: point.y - ((point.y - from.y) * s) / from.s, s }
  }

  // Over the one on the page, for it to come from and go back to.
  private home(): At | null {
    const there = this.does.from()?.getBoundingClientRect()
    if (!there || there.width === 0 || quiet()) return null
    const image = this.image
    const { photo } = this.parts
    const s = drawn(image, there).width / drawn(image, { width: photo.offsetWidth, height: photo.offsetHeight }).width
    return { ...this.point({ clientX: there.left + there.width / 2, clientY: there.top + there.height / 2 }), s }
  }

  private open() {
    const home = this.home()
    this.dim(0, 0)
    if (home) this.put(home)
    // Drawn there first, for it to have somewhere to come from.
    void this.parts.photo.offsetWidth
    this.dim(1, 1, 220)
    this.put({ x: 0, y: 0, s: 1 }, OPEN_MS)
  }

  close = () => {
    if (this.closing) return
    this.closing = true
    this.parts.root.style.pointerEvents = "none"
    this.dim(0, 0, CLOSE_MS - 60)
    const home = this.home()
    if (home) this.put(home, CLOSE_MS)
    else {
      this.parts.photo.style.transition = `opacity ${CLOSE_MS - 60}ms ease-out`
      this.parts.photo.style.opacity = "0"
    }
    this.later(CLOSE_MS, this.does.closed)
  }

  /** + and −: the next size up or down, about the middle of the screen. */
  step(by: 1 | -1) {
    const { s } = this.at
    const to = by > 0 ? (STEPS.find((step) => step > s + 0.05) ?? MOST) : ([...STEPS].reverse().find((step) => step < s - 0.05) ?? 1)
    this.zoom(to)
  }

  zoom(to: number, about: Point = { x: 0, y: 0 }) {
    this.put(this.settled(this.around(about, this.at, to)), 300)
  }

  /** The other side, sliding in after this one. */
  turn(by: 1 | -1) {
    if (this.does.photos() < 2 || this.closing) return
    const across = window.innerWidth
    this.put({ x: -by * across, y: 0, s: 1 }, 170, "ease-in")
    this.later(quiet() ? 0 : 170, () => {
      this.does.turn(by)
      this.put({ x: by * across, y: 0, s: 1 })
      void this.parts.photo.offsetWidth
      this.put({ x: 0, y: 0, s: 1 }, 280)
    })
  }

  /** The arrow keys: around it when it's zoomed in, or the other side. */
  arrow(x: number, y: number) {
    if (this.at.s > 1) this.put(this.settled({ ...this.at, x: this.at.x - x * 90, y: this.at.y - y * 90 }), 180)
    else if (x !== 0) this.turn(x > 0 ? 1 : -1)
  }

  // ——— Fingers ———

  private hold() {
    const points = [...this.down.values()]
    const point = points.length > 1 ? { x: (points[0].x + points[1].x) / 2, y: (points[0].y + points[1].y) / 2 } : points[0]
    this.held = { at: this.at, point, apart: points.length > 1 ? between(points[0], points[1]) : 0 }
    this.past = []
  }

  private onDown = (event: PointerEvent) => {
    if ((event.target as Element).closest("button") || event.button !== 0 || this.closing || this.down.size > 1) return
    // Caught where it's got to, if it's on its way somewhere.
    const now = new DOMMatrix(getComputedStyle(this.parts.photo).transform)
    this.put({ x: now.e, y: now.f, s: now.a })
    if (this.down.size === 0) {
      this.moved = false
      this.drag = null
    }
    this.down.set(event.pointerId, this.point(event))
    this.parts.root.setPointerCapture(event.pointerId)
    if (this.down.size > 1) {
      this.moved = true
      this.drag = "look"
      this.dim(1, 1, 120)
    }
    this.hold()
  }

  private onMove = (event: PointerEvent) => {
    if (!this.down.has(event.pointerId) || !this.held || this.closing) return
    this.down.set(event.pointerId, this.point(event))
    const { at, point, apart } = this.held
    const points = [...this.down.values()]
    if (points.length > 1) {
      const middle = { x: (points[0].x + points[1].x) / 2, y: (points[0].y + points[1].y) / 2 }
      const wanted = (at.s * between(points[0], points[1])) / Math.max(1, apart)
      // Past either end, less than it's asked for.
      const s = wanted < 1 ? 1 - (1 - wanted) / 2.5 : wanted > MOST ? MOST + (wanted - MOST) / 4 : wanted
      const to = this.around(point, at, s)
      this.put({ x: to.x + middle.x - point.x, y: to.y + middle.y - point.y, s })
      return
    }
    const [dx, dy] = [points[0].x - point.x, points[0].y - point.y]
    if (!this.moved && Math.hypot(dx, dy) < SLOP) return
    this.moved = true
    this.drag ??= at.s > 1.01 ? "look" : Math.abs(dx) > Math.abs(dy) ? "turn" : "away"
    this.past = [...this.past, { ...points[0], when: event.timeStamp }].filter(({ when }) => event.timeStamp - when < 90)
    if (this.drag === "look") {
      const room = this.room(at.s)
      this.put({ x: pulled(at.x + dx, room.x), y: pulled(at.y + dy, room.y), s: at.s })
    } else if (this.drag === "turn") {
      this.put({ x: this.does.photos() > 1 ? dx : dx / 4, y: 0, s: 1 })
    } else {
      const gone = Math.min(1, Math.abs(dy) / 420)
      this.put({ x: dx, y: dy, s: 1 - gone * 0.25 })
      this.dim(1 - gone * 0.9, 1 - Math.min(1, gone * 4))
    }
  }

  /** How fast it was going as it was let go of: not at all, if it was held still first. */
  private speed(now: number): Point {
    const [first, last] = [this.past[0], this.past[this.past.length - 1]]
    const ms = first && last && now - last.when < 60 ? last.when - first.when : 0
    return ms > 0 ? { x: (last.x - first.x) / ms, y: (last.y - first.y) / ms } : { x: 0, y: 0 }
  }

  private onUp = (event: PointerEvent) => {
    if (!this.down.delete(event.pointerId) || this.closing) return
    // One finger of two: the other goes on moving it.
    if (this.down.size > 0) return this.hold()
    const { held, drag } = this
    this.held = null
    if (!held) return
    if (!this.moved) {
      if (event.type === "pointerup") this.tap(event)
      return
    }
    const speed = this.speed(event.timeStamp)
    if (drag === "away") {
      if (event.type === "pointerup" && (Math.abs(this.at.y) > FAR || Math.abs(speed.y) > FAST)) return this.close()
      this.dim(1, 1, 200)
      this.put({ x: 0, y: 0, s: 1 }, 260)
    } else if (drag === "turn") {
      const { x } = this.at
      const goes = event.type === "pointerup" && this.does.photos() > 1 && (Math.abs(x) > FAR || (Math.abs(speed.x) > FAST && speed.x * x > 0))
      if (goes) this.turn(x < 0 ? 1 : -1)
      else this.put({ x: 0, y: 0, s: 1 }, 260)
    } else {
      // Carried on a little by a flick.
      const { x, y, s } = this.at
      this.put(this.settled({ x: x + speed.x * 160, y: y + speed.y * 160, s }), 420, "cubic-bezier(0.2, 0.8, 0.2, 1)")
    }
  }

  // Once off the photo puts it away; twice on it zooms in there, or back out.
  private tap(event: PointerEvent) {
    const point = this.point(event)
    const before = this.tapped
    this.tapped = { ...point, when: event.timeStamp }
    if (before && event.timeStamp - before.when < 320 && between(before, point) < 40) {
      this.tapped = null
      this.zoom(this.at.s > 1.05 ? 1 : DOUBLE_TAP, point)
      return
    }
    const { width, height } = drawn(this.image, { width: this.parts.photo.offsetWidth, height: this.parts.photo.offsetHeight })
    if (this.at.s <= 1.01 && (Math.abs(point.x) > width / 2 || Math.abs(point.y) > height / 2)) this.close()
  }

  private onWheel = (event: WheelEvent) => {
    event.preventDefault()
    if (this.closing || this.down.size > 0) return
    // A trackpad's pinch comes as a wheel with ctrl held, in small steps.
    const by = Math.exp(-event.deltaY * (event.ctrlKey ? 0.012 : 0.0025) * (event.deltaMode === 1 ? 16 : 1))
    this.put(this.settled(this.around(this.point(event), this.at, Math.max(1, Math.min(MOST, this.at.s * by)))))
  }
}

export function PhotoViewer({
  photos,
  shown,
  onShown,
  from,
  onClose,
}: {
  photos: ViewedPhoto[]
  shown: number
  onShown: (index: number) => void
  /** The photo on the page it came from. */
  from: () => HTMLElement | null
  /** Once it's back there. */
  onClose: () => void
}) {
  const root = useRef<HTMLDivElement>(null)
  const shade = useRef<HTMLDivElement>(null)
  const photo = useRef<HTMLDivElement>(null)
  const close = useRef<HTMLButtonElement>(null)
  const controls = useRef<HTMLDivElement>(null)
  const view = useRef<View | null>(null)
  // As of now, for what's asked for later.
  const latest = useRef({ photos, shown, onShown, from, onClose })
  const [size, setSize] = useState(1)

  useLayoutEffect(() => {
    latest.current = { photos, shown, onShown, from, onClose }
  })

  useLayoutEffect(() => {
    const parts = { root: root.current!, shade: shade.current!, photo: photo.current!, controls: [close.current!, controls.current!] }
    const now = new View(parts, {
      from: () => latest.current.from(),
      photos: () => latest.current.photos.length,
      turn: (by) => {
        const { photos, shown, onShown } = latest.current
        onShown((shown + by + photos.length) % photos.length)
      },
      closed: () => latest.current.onClose(),
      zoomed: (to) => setSize(Math.round(Math.max(1, Math.min(MOST, to)) * 10) / 10),
    })
    view.current = now
    return () => now.end()
  }, [])

  useEffect(() => {
    const before = document.activeElement
    root.current?.focus({ preventScroll: true })
    const onKey = (event: KeyboardEvent) => {
      const now = view.current
      if (!now) return
      const press: Record<string, () => void> = {
        Escape: now.close,
        "+": () => now.step(1),
        "=": () => now.step(1),
        "-": () => now.step(-1),
        "0": () => now.zoom(1),
        ArrowLeft: () => now.arrow(-1, 0),
        ArrowRight: () => now.arrow(1, 0),
        ArrowUp: () => now.arrow(0, -1),
        ArrowDown: () => now.arrow(0, 1),
      }
      if (event.key === "Tab") {
        // Round its own buttons, not the page's under it.
        const buttons = [...root.current!.querySelectorAll<HTMLButtonElement>("button:not(:disabled)")]
        const next = buttons.indexOf(document.activeElement as HTMLButtonElement) + (event.shiftKey ? -1 : 1)
        event.preventDefault()
        buttons[(next + buttons.length) % buttons.length]?.focus()
        return
      }
      const what = press[event.key]
      if (!what || event.metaKey || event.ctrlKey || event.altKey) return
      // Not the page's too: ESC there leaves it.
      event.preventDefault()
      event.stopImmediatePropagation()
      what()
    }
    window.addEventListener("keydown", onKey, true)
    return () => {
      window.removeEventListener("keydown", onKey, true)
      if (before instanceof HTMLElement) before.focus({ preventScroll: true })
    }
  }, [])

  const round = "flex h-11 w-11 items-center justify-center rounded-full transition-colors hover:bg-black/5 disabled:opacity-30 dark:hover:bg-white/10"
  return createPortal(
    <div
      ref={root}
      role="dialog"
      aria-modal="true"
      aria-label={photos[shown]?.alt}
      tabIndex={-1}
      className="fixed inset-0 z-50 touch-none overflow-hidden text-black outline-none select-none [-webkit-touch-callout:none] dark:text-white"
    >
      <div ref={shade} className="absolute inset-0 bg-white opacity-0 dark:bg-neutral-950" />
      {/* Its box goes past the sides of the screen, and into the room the
          buttons have, by the photo's own clear margin. */}
      <div
        ref={photo}
        className={`absolute top-[calc(50%-var(--size)/2)] left-[calc(50%-var(--size)/2)] size-[var(--size)] [--size:min(116vw,calc(116dvh-15rem))] ${size > 1 ? "cursor-grab active:cursor-grabbing" : "cursor-zoom-in"}`}
      >
        {photos.map((one, index) => (
          <img
            key={index}
            src={one.url}
            alt={index === shown ? one.alt : ""}
            data-shown={index === shown ? "" : undefined}
            draggable={false}
            decoding="sync"
            className={`absolute inset-0 h-full w-full object-contain ${index === shown ? "" : "opacity-0"} ${one.flip ? "-scale-x-100" : ""}`}
          />
        ))}
      </div>
      <button
        ref={close}
        type="button"
        onClick={() => view.current?.close()}
        aria-label="Close"
        className={`${round} absolute top-[calc(env(safe-area-inset-top,0px)+0.25rem)] right-2.5 bg-white/80 opacity-0 backdrop-blur-md lg:top-4 lg:right-6 dark:bg-neutral-950/75`}
      >
        <CloseIcon className="h-6 w-6" />
      </button>
      <div
        ref={controls}
        className="pointer-events-none absolute inset-x-0 bottom-[calc(max(1.25rem,env(safe-area-inset-bottom,0px))+0.25rem)] flex flex-col items-center gap-3 opacity-0"
      >
        {photos.length > 1 && (
          <div className="pointer-events-auto flex gap-1">
            {photos.map((one, index) => (
              <button
                key={index}
                type="button"
                onClick={() => index !== shown && view.current?.turn(index > shown ? 1 : -1)}
                aria-label={one.alt}
                aria-pressed={index === shown}
                className="flex h-8 items-center px-1"
              >
                <span className={`block h-[3px] w-7 rounded-full transition-colors duration-200 ${index === shown ? "bg-black dark:bg-white" : "bg-black/20 dark:bg-white/25"}`} />
              </button>
            ))}
          </div>
        )}
        <div
          role="group"
          aria-label="Zoom"
          className="pointer-events-auto flex items-center rounded-full border border-black/15 bg-white/85 p-0.5 backdrop-blur-md dark:border-white/20 dark:bg-neutral-950/80"
        >
          <button type="button" onClick={() => view.current?.step(-1)} disabled={size <= 1} aria-label="Zoom out" className={round}>
            <MinusIcon className="h-5 w-5" />
          </button>
          <button
            type="button"
            onClick={() => view.current?.zoom(1)}
            disabled={size <= 1}
            aria-label={`${size} times. Back to all of it`}
            className="h-11 w-12 text-[11px] tracking-[0.08em] tabular-nums"
          >
            {size}×
          </button>
          <button type="button" onClick={() => view.current?.step(1)} disabled={size >= MOST} aria-label="Zoom in" className={round}>
            <AddIcon className="h-5 w-5" />
          </button>
        </div>
      </div>
    </div>,
    document.body
  )
}
