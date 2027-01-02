"use client"

import { useState } from "react"
import { api } from "@/convex/_generated/api"
import type { Id } from "@/convex/_generated/dataModel"
import { wasLeft } from "@/components/asLeft"
import { useDeviceHas } from "@/contexts/device"

// An outfit's page, opened from its card on the outfits page (./page.tsx): its
// picture flies from the one to the other, and back (components/FlyingPhoto.tsx).
// So it's there as the page opens, the page starts with what the card had of
// the outfit.

/** What the outfits page keeps its tab as (useAsLeft). */
export const OUTFITS_TAB = "outfits tab"

/**
 * What an outfit's picture is called on its card, in one of the tabs: an
 * outfit can be in more than one, and two are on the page as they're swiped.
 */
export const cardPicture = (id: string, tab: string) => `${id}-${tab}`

/** And on its own page: as on the card it was opened from, which is the one that's gone back to. */
export function usePictureOf(id: string): string {
  const [tab] = useState(() => wasLeft(OUTFITS_TAB, "ALL"))
  return cardPicture(id, tab)
}

/** The outfit as its card had it, if the outfits page has just been open, until it's asked for by itself. */
export function useFromCard(id: Id<"outfits">) {
  const outfit = useDeviceHas(api.outfits.getAllOutfits)?.find((one) => one._id === id)
  return outfit && { ...outfit, analyzing: outfit.analyzing ?? outfit.naming, due: false }
}
