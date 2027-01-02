import { useMemo } from "react"
import { api } from "@/convex/_generated/api"
import { useDeviceQuery } from "@/contexts/device"

/**
 * The closet's outfits. One that's still being rated hasn't a name yet, though
 * the server may have it already (namedEarly, convex/schema.ts): it's only
 * told once the rest of it is here.
 */
export function useOutfits() {
  const outfits = useDeviceQuery(api.outfits.getAllOutfits)
  return useMemo(() => outfits?.map((outfit) => (outfit.analyzing ? { ...outfit, name: undefined, naming: true } : outfit)), [outfits])
}

/** What an outfit's called, or what's said till it is. */
export const titleOf = ({ name, naming }: { name?: string | null; naming?: boolean }) => name ?? (naming ? "Naming it…" : "Untitled outfit")
