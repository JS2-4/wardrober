"use client"

import { useEffect, useRef, useState, type HTMLAttributes, type ReactNode, type RefObject } from "react"

// The part of a page that scrolls, which reloads when it's pulled down from
// its top. What's in it follows the finger, and above it is a circle of lines,
// lit one after another, clockwise, the further it's pulled. Once they all
// are it reloads: they fade, the first one lit the most, and the light goes on
// round them from the last, till it's done (.lines in app/globals.css).
//
// The pages are kept up to date as they are (Convex), so `onReload` is to make
// sure of it: it asks the server something, and what's on the page is as new
// as its answer. If none comes, it says so.

const LINES = 12
// How far the page comes down for all of them to be lit, as twice that of the
// finger; and how far down it's held while it reloads.
const FULL = 64
const HELD = 58
// It goes round at least this long, or it's a flicker, and no longer than this.
const LEAST_MS = 1000
const MOST_MS = 10_000
const SAYS_MS = 2400
const EASE = "cubic-bezier(0.32, 0.72, 0, 1)"

type State = "still" | "pulling" | "reloading" | "failed"

const wait = (ms: number) => new Promise<void>((done) => setTimeout(done, ms))

export function PullToReload({
  scroller,
  onReload,
  children,
  className = "",
  ...rest
}: {
  scroller: RefObject<HTMLDivElement | null>
  onReload: () => Promise<unknown>
  children: ReactNode
} & HTMLAttributes<HTMLDivElement>) {
  const [state, setState] = useState<State>("still")
  const page = useRef<HTMLDivElement>(null)
  const mark = useRef<HTMLDivElement>(null)
  const latest = useRef(onReload)
  useEffect(() => {
    latest.current = onReload
  })

  useEffect(() => {
    const box = scroller.current!
    // How far down it is, where the finger started, and what's going on.
    let down = 0
    let from: { x: number; y: number } | null = null
    let pulling = false
    let reloading = false
    let gone = false

    // Written straight onto the page, to keep up with the finger.
    const put = (to: number, ms = 0) => {
      down = to
      const ease = ms > 0 ? `transform ${ms}ms ${EASE}, opacity ${ms}ms ease-out` : "none"
      for (const { style } of [page.current!, mark.current!]) style.transition = ease
      page.current!.style.transform = to > 0 ? `translate3d(0, ${to}px, 0)` : ""
      mark.current!.style.transform = `translate3d(0, ${to / 2}px, 0)`
      mark.current!.style.opacity = `${Math.min(1, to / (FULL * 0.4))}`
    }
    const light = (share: number) => {
      const lines = mark.current!.querySelectorAll<HTMLElement>("[data-line]")
      lines.forEach((line, i) => (line.style.opacity = `${0.2 + 0.8 * Math.max(0, Math.min(1, share * LINES - i))}`))
    }
    const away = () => {
      put(0, 280)
      setState((now) => (now === "pulling" ? "still" : now))
    }

    const reload = async () => {
      reloading = true
      setState("reloading")
      const [worked] = await Promise.all([
        Promise.race([
          latest.current().then(
            () => true,
            (error) => {
              console.warn("Couldn't reload:", error)
              return false
            }
          ),
          wait(MOST_MS).then(() => false),
        ]),
        wait(LEAST_MS),
      ])
      if (gone) return
      if (!worked) {
        setState("failed")
        await wait(SAYS_MS)
        if (gone) return
      }
      // Whether or not a finger's still on it: it can be pulled again after.
      from = null
      pulling = false
      put(0, 320)
      await wait(320)
      if (gone) return
      reloading = false
      setState("still")
    }

    const onStart = (event: TouchEvent) => {
      from = null
      if (event.touches.length !== 1 || reloading || box.scrollTop > 0) return
      from = { x: event.touches[0].clientX, y: event.touches[0].clientY }
      pulling = false
    }
    const onMove = (event: TouchEvent) => {
      if (!from) return
      const { clientX, clientY } = event.touches[0]
      const [dx, dy] = [Math.abs(clientX - from.x), clientY - from.y]
      if (!pulling) {
        if (dy < 0 || dx > Math.max(4, dy) || event.touches.length > 1 || !event.cancelable) from = null
        if (!from || dy === 0 || dx > dy) return
        pulling = true
        light(0)
        setState("pulling")
      }
      // Instead of the page's own bounce. Pushed back up past where it
      // started, it scrolls.
      event.preventDefault()
      if (dy < 0 && !reloading) box.scrollTop = -dy
      const pulled = Math.max(0, dy) / 2
      put(Math.max(reloading ? HELD : 0, pulled <= FULL ? pulled : FULL + (pulled - FULL) / 4))
      if (reloading) return
      light(down / FULL)
      if (down >= FULL) void reload()
    }
    const onEnd = () => {
      if (!from) return
      from = null
      if (!pulling) return
      pulling = false
      if (reloading) put(HELD, 260)
      else away()
    }

    box.addEventListener("touchstart", onStart, { passive: true })
    box.addEventListener("touchmove", onMove, { passive: false })
    box.addEventListener("touchend", onEnd)
    box.addEventListener("touchcancel", onEnd)
    return () => {
      gone = true
      box.removeEventListener("touchstart", onStart)
      box.removeEventListener("touchmove", onMove)
      box.removeEventListener("touchend", onEnd)
      box.removeEventListener("touchcancel", onEnd)
    }
  }, [scroller])

  return (
    <div ref={scroller} {...rest} className={`relative ${className}`}>
      <div ref={mark} className="pointer-events-none absolute inset-x-0 top-0 flex h-0 items-center justify-center opacity-0">
        <span aria-hidden className={`lines relative h-7 w-7 shrink-0 scale-90 text-neutral-500 dark:text-neutral-400 ${state === "failed" ? "hidden" : ""}`} data-reloading={state === "reloading" ? "" : undefined}>
          {Array.from({ length: LINES }, (_, i) => (
            <span
              key={i}
              // Whole pixels, and made smaller as a whole: parts of one are rounded
              // off a line that stands straight up, but not the others.
              className="absolute top-1/2 left-1/2 h-[7px] w-[2px]"
              style={{ transform: `translate(-50%, -50%) rotate(${(i * 360) / LINES}deg) translateY(-10px)` }}
            >
              <span data-line className="block h-full w-full rounded-full bg-current opacity-20" style={{ animationDelay: `${((i + 1 - LINES) * 1000) / LINES}ms` }} />
            </span>
          ))}
        </span>
        <span role="status" className={state === "failed" ? "sentence shrink-0 text-black/60 dark:text-white/60" : "sr-only"}>
          {state === "reloading" ? "Reloading" : state === "failed" ? "Couldn't reload. Check your connection." : ""}
        </span>
      </div>
      <div ref={page}>{children}</div>
    </div>
  )
}
