"use client"

import { createContext, useContext, useLayoutEffect, useMemo, useState, type ReactNode } from "react"
import { createPortal } from "react-dom"
import { SmoothHeight } from "./Popup"

// The foot of a menu that scrolls: SAVE, and whatever goes with it, stays there
// however far down the rest of it is, as the title and the × do at its top.
//
// Whatever's in the menu says what its foot is (Foot), wherever in it that's
// written, and the menu has a place for one under what scrolls (./Sheet.tsx,
// SETTINGS): the two are apart on the page, so a form's button names its form
// (`form`). Somewhere with no such place, it's where it's written.

type Place = { at: HTMLElement | null; say: (there: boolean) => void }
const PlaceContext = createContext<Place | null>(null)

/** For a menu: `foot` goes under what scrolls, `place` is FootPlace's, round it all, and `footed` is whether there's one now. */
export function useMenuFoot(className: string) {
  const [at, setAt] = useState<HTMLElement | null>(null)
  const [footed, say] = useState(false)
  const place = useMemo(() => ({ at, say }), [at])
  const foot = (
    <div className="shrink-0">
      <SmoothHeight>
        <div ref={setAt} className={`flex flex-col gap-3 empty:hidden ${className}`} />
      </SmoothHeight>
    </div>
  )
  return { place, foot, footed }
}

export const FootPlace = PlaceContext.Provider

/** What stays at the foot of the menu this is in. */
export function Foot({ children }: { children: ReactNode }) {
  const place = useContext(PlaceContext)
  const say = place?.say
  useLayoutEffect(() => {
    say?.(true)
    return () => say?.(false)
  }, [say])
  if (!place) return <div className="flex flex-col gap-3">{children}</div>
  return place.at && createPortal(children, place.at)
}
