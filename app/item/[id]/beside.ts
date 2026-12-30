import { useState } from "react"
import { api } from "@/convex/_generated/api"
import { useDeviceQuery } from "@/contexts/device"
import { useTypeHeadings } from "@/contexts/typeHeadings"
import { wasLeft } from "@/components/asLeft"
import { useSortMode } from "../../closetSort"
import { inOrder, outfitIn } from "./besideOrder"

/**
 * The pieces a piece's page goes to as it's swiped left and right, in order,
 * itself among them: those in its tab of the closet, as the closet was showing
 * them when it was opened from there; or, opened from an outfit, the outfit's.
 * `from` is the page that opened it, if its link said.
 */
export function useBeside(id: string, from: string | null): string[] {
  const pieces = useDeviceQuery(api.items.getAllItems)
  const [sort] = useSortMode()
  const [grouped] = useTypeHeadings()
  // How the closet was filtered as it was left (app/page.tsx).
  const [filter] = useState(() => ({ type: wasLeft<string | null>("closet type", null), search: wasLeft("closet search for", "") }))
  const which = outfitIn(from)
  const outfits = useDeviceQuery(api.outfits.getAllOutfits, which === null ? "skip" : {})
  const outfit = outfits?.find((one) => one._id === which)?.pieces.map((piece) => piece._id as string)
  return inOrder(pieces ?? [], id, { sort, grouped, outfit, filter: from === null ? filter : undefined })
}
