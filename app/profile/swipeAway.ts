"use client"

import { useEffect, useEffectEvent, type RefObject } from "react"
import { SWIPE, type SwipeBegins, type SwipeEnds, type SwipeMoves } from "@/components/ownSwipe"

// Swiping a post back to the profile (components/SwipeBack.tsx hears the
// finger, and this is what comes of it): the page goes with it, a little
// smaller the further it's gone, over the profile, which is dimmed, and the
// post's place in the grid is empty. Let go of, the page shrinks into that
// place, all but its picture cropped away on the way; or it's put back, if it
// hadn't gone far.

const EASE = "cubic-bezier(0.32, 0.72, 0, 1)"
const HOME_MS = 380
const PUT_BACK_MS = 320
// How much smaller it'd be a whole screen across.
const SMALLER = 0.27
const CORNERS = 28

const quiet = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches

/** Where the post that's showing goes: its tile, its pictures, and whether the one that's showing is the one its tile is of. */
export type Home = { tile: HTMLElement | null; picture: HTMLElement | null; same: boolean }

type Moved = { x: number; y: number; size: number }
const asStyle = ({ x, y, size }: Moved) => `translate3d(${x}px, ${y}px, 0) scale(${size})`

/**
 * `home` is asked as it's picked up, and has the grid go to the tile. `leaving`
 * is said as it's let go of for good, and `gone` once it's there.
 */
export function useSwipeAway(
  view: RefObject<HTMLElement | null>,
  shade: RefObject<HTMLElement | null>,
  { home, leaving, gone }: { home: () => Home; leaving: () => void; gone: () => void }
) {
  const pickUp = useEffectEvent(home)
  const letGo = useEffectEvent(leaving)
  const isHome = useEffectEvent(gone)
  useEffect(() => {
    const [page, dim] = [view.current, shade.current]
    if (!page || !dim) return
    let to: Home = { tile: null, picture: null, same: true }
    // Where the finger took hold, and how it's been moved since.
    let held = { x: 0, y: 0 }
    let now: Moved = { x: 0, y: 0, size: 1 }
    let going: Animation[] = []
    let left = false

    const put = () => {
      page.style.transform = asStyle(now)
    }
    const clear = () => {
      for (const one of going) one.cancel()
      going = []
      for (const what of ["transform", "transform-origin", "clip-path", "will-change", "transition"]) page.style.removeProperty(what)
      dim.style.removeProperty("opacity")
      if (to.tile) to.tile.style.visibility = ""
    }

    const begins = (event: Event) => {
      if (left) return
      // Taken hold of again while it's being put back.
      clear()
      held = (event as CustomEvent<SwipeBegins>).detail
      now = { x: 0, y: 0, size: 1 }
      to = pickUp()
      // With another picture showing than its tile's, it's there to fade into.
      if (to.tile && to.same) to.tile.style.visibility = "hidden"
      Object.assign(page.style, { transformOrigin: "0 0", clipPath: `inset(0px round ${CORNERS}px)`, willChange: "transform, clip-path" })
      dim.style.opacity = "1"
      put()
    }
    const moves = (event: Event) => {
      if (left) return
      const { dx, dy } = (event as CustomEvent<SwipeMoves>).detail
      const size = quiet() ? 1 : 1 - SMALLER * Math.min(1, dx / window.innerWidth)
      // What's under the finger stays under it.
      now = { size, x: dx + held.x * (1 - size), y: quiet() ? 0 : dy + held.y * (1 - size) }
      put()
    }
    const ends = (event: Event) => {
      if (left) return
      if ((event as CustomEvent<SwipeEnds>).detail.goes) goHome()
      else putBack()
    }

    function putBack() {
      const ms = quiet() ? 0 : PUT_BACK_MS
      going = [page!.animate([{ transform: asStyle(now), clipPath: `inset(0px round ${CORNERS}px)` }, { transform: asStyle({ x: 0, y: 0, size: 1 }), clipPath: "inset(0px round 0px)" }], { duration: ms, easing: EASE, fill: "forwards" })]
      going[0].finished.then(clear, () => {})
    }

    function goHome() {
      left = true
      letGo()
      page!.style.pointerEvents = "none"
      const { tile, picture, same } = to
      const seen = picture?.getBoundingClientRect()
      const there = tile?.getBoundingClientRect()
      const [wide, tall] = [window.innerWidth, window.innerHeight]
      let end: Keyframe
      if (quiet() || !seen || !there || seen.bottom < 60 || seen.top > tall - 40) {
        // Nowhere to go back to: off the side, the way it was going.
        end = quiet() ? { opacity: 0 } : { transform: asStyle({ ...now, x: wide }), clipPath: `inset(0px round ${CORNERS}px)` }
      } else {
        // Its picture's place on the page, as if the page hadn't been moved.
        const place = { left: (seen.left - now.x) / now.size, top: (seen.top - now.y) / now.size, width: seen.width / now.size, height: seen.height / now.size }
        whole(picture!, place)
        const size = there.width / place.width
        end = {
          transform: asStyle({ x: there.left - place.left * size, y: there.top - place.top * size, size }),
          clipPath: `inset(${place.top}px ${wide - place.left - place.width}px ${tall - place.top - place.height}px ${place.left}px round 0px)`,
        }
      }
      const ms = quiet() ? 160 : HOME_MS
      const start = quiet() ? { opacity: 1 } : { transform: asStyle(now), clipPath: `inset(0px round ${CORNERS}px)` }
      going = [
        page!.animate([start, end], { duration: ms, easing: EASE, fill: "forwards" }),
        dim!.animate([{ opacity: 1 }, { opacity: 0 }], { duration: ms * 0.7, easing: "ease-out", fill: "forwards" }),
      ]
      if (!same && !quiet()) going.push(page!.animate([{ opacity: 1, offset: 0.45 }, { opacity: 0 }], { duration: ms, fill: "forwards" }))
      going[0].finished.then(
        () => {
          if (tile) tile.style.visibility = ""
          isHome()
        },
        () => {}
      )
    }

    /** Has all of its picture be there, some of which can be out of sight, over the top or under the foot. */
    function whole(picture: HTMLElement, { left, top, width, height }: { left: number; top: number; width: number; height: number }) {
      const box = page!.querySelector("[data-own-place]")!.getBoundingClientRect()
      const seen = picture.getBoundingClientRect()
      if (seen.top >= box.top - 1 && seen.bottom <= box.bottom + 1) return
      const shown = picture.querySelector("[data-shown]") ?? picture
      const copy = shown.cloneNode(true) as HTMLElement
      copy.setAttribute("aria-hidden", "true")
      copy.classList.add("bg-[#F3F3F3]", "dark:bg-[#191919]")
      Object.assign(copy.style, { position: "absolute", left: `${left}px`, top: `${top}px`, width: `${width}px`, height: `${height}px` })
      page!.append(copy)
    }

    page.addEventListener(SWIPE.begins, begins)
    page.addEventListener(SWIPE.moves, moves)
    page.addEventListener(SWIPE.ends, ends)
    return () => {
      page.removeEventListener(SWIPE.begins, begins)
      page.removeEventListener(SWIPE.moves, moves)
      page.removeEventListener(SWIPE.ends, ends)
      if (to.tile) to.tile.style.visibility = ""
    }
  }, [view, shade])
}
