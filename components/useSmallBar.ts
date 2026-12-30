import { useCallback, useEffect, useRef, useState } from "react"

// The bar along the bottom (PhoneNav) is 15% smaller while you scroll
// down a page, out of the way of it, and its own size again as soon as you
// scroll back up, reach the top, or press anything on it.

// How far it takes, so a thumb that's only resting doesn't do it.
const DOWN = 14
const UP = 8

/** Whether it's small, and a way to have it full size again. */
export function useSmallBar(): [boolean, () => void] {
  const [small, setSmall] = useState(false)
  // For each part of the page that scrolls: where it is, and where it last
  // turned round.
  const places = useRef(new WeakMap<Element, { top: number; turned: number }>())

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return
    function onScroll({ target }: Event) {
      const page = target instanceof Document ? target.scrollingElement : (target as Element)
      // The page itself, not a strip or a list in it, nor what's in a popup or
      // over the page, as a profile's posts are.
      if (!page || page.clientHeight < window.innerHeight / 2 || page.closest("[role=dialog], [data-swipe]")) return
      // An iPhone's pages bounce past both ends, which isn't scrolling back.
      const top = Math.min(Math.max(page.scrollTop, 0), page.scrollHeight - page.clientHeight)
      const last = places.current.get(page) ?? { top, turned: top }
      const wentOn = last.top === last.turned || top === last.top || top > last.top === last.top > last.turned
      const turned = wentOn ? last.turned : last.top
      places.current.set(page, { top, turned })
      if (top <= 0 || turned - top > UP) setSmall(false)
      else if (top - turned > DOWN) setSmall(true)
    }
    // Scrolling isn't passed up from what scrolls, but can be caught on its
    // way down to it.
    document.addEventListener("scroll", onScroll, { capture: true, passive: true })
    return () => document.removeEventListener("scroll", onScroll, { capture: true })
  }, [])

  const restore = useCallback(() => {
    // From here on, so a page still coasting doesn't put it straight back.
    places.current = new WeakMap()
    setSmall(false)
  }, [])
  return [small, restore]
}
