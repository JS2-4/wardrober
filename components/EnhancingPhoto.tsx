"use client"

import { useState } from "react"
import { skeletonShape, type Category } from "@/app/closetCatalog"

// In a photo's place while it's being enhanced (app/enhancing.ts), on the
// piece's page, in its edit menu and on its closet tile: the loading tile's
// silhouette and its sweep (LoadingTile, app/closetTiles.tsx), as big as the
// piece in the photo is. It goes over the photo, which fades out as it fades
// in, and the other way round once the new one's there. Where it's there from
// the start, it's just there: a new piece's tile takes its loading tile's
// place with the silhouette still going.
//
// `scale` is what the photo's drawn at, if it isn't as it is: on a tile, its
// category's.
export function EnhancingPhoto({ on, category, subcategory, scale = 1 }: { on: boolean; category: string; subcategory?: string; scale?: number }) {
  // Still there as it fades away.
  const [there, setThere] = useState(on)
  const [fromStart, setFromStart] = useState(on)
  if (on && !there) setThere(true)
  if (!there) return null
  const shape = skeletonShape(category as Category, subcategory, scale)
  return (
    <span
      data-enhancing={on}
      onTransitionEnd={() => {
        if (on) return
        setThere(false)
        setFromStart(false)
      }}
      className={`pointer-events-none absolute inset-0 flex items-center justify-center transition-opacity duration-300 [container-type:size] ${fromStart ? "" : "starting:opacity-0"} ${
        on ? "opacity-100" : "opacity-0"
      }`}
    >
      {/* As square as a photo is, in the middle of whatever it's in. */}
      <span aria-hidden className="relative block h-[100cqmin] w-[100cqmin] overflow-hidden">
        <span className="block bg-neutral-200 dark:bg-neutral-700" style={shape} />
        <span className="animate-shimmer block" style={shape} />
      </span>
      {on && (
        <span role="status" className="sr-only">
          Enhancing the photo
        </span>
      )}
    </span>
  )
}
