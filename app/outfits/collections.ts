// The COLLECTIONS tab's side tabs and sorting (app/outfits/page.tsx). First
// the collections made from each outfit's style (its analysis's "kind",
// convex/analyzeOutfit.ts), biggest first, then the ones you've made and
// named yourself (convex/collections.ts), in the order you made them.

export type OutfitSort = "newest" | "oldest" | "name" | "rating" | "worn"

export const SORTS: { key: OutfitSort; label: string }[] = [
  { key: "newest", label: "NEWEST FIRST" },
  { key: "oldest", label: "OLDEST FIRST" },
  { key: "name", label: "NAME" },
  { key: "rating", label: "HIGHEST RATED" },
  { key: "worn", label: "MOST WORN" },
]

type Sortable = { createdAt: number; name?: string; rating?: number; timesWorn?: number; lastWornAt?: number }

/** A new list, in the order picked. Unnamed, unrated or unworn ones go last. */
export function sortOutfits<O extends Sortable>(list: O[], sort: OutfitSort): O[] {
  const newest = (a: O, b: O) => b.createdAt - a.createdAt
  const by: Record<OutfitSort, (a: O, b: O) => number> = {
    newest,
    oldest: (a, b) => a.createdAt - b.createdAt,
    name: (a, b) =>
      a.name && b.name ? a.name.localeCompare(b.name) || newest(a, b) : a.name ? -1 : b.name ? 1 : newest(a, b),
    rating: (a, b) => (b.rating ?? -1) - (a.rating ?? -1) || newest(a, b),
    worn: (a, b) => (b.timesWorn ?? 0) - (a.timesWorn ?? 0) || (b.lastWornAt ?? 0) - (a.lastWornAt ?? 0) || newest(a, b),
  }
  return [...list].sort(by[sort])
}

/** "streetwear" as a side tab says it: "Streetwear". */
export function styleName(kind: string, without = "Not rated yet"): string {
  return kind ? kind.charAt(0).toUpperCase() + kind.slice(1) : without
}

export type CollectionTab = {
  key: string
  name: string
  outfitIds: string[]
  // One of yours (its id), rather than one made from a style.
  mine?: string
}

export function collectionTabs(
  outfits: { _id: string; kind?: string }[],
  mine: { _id: string; name: string; outfitIds: string[] }[],
  // What the ones without a style are under.
  without?: string
): CollectionTab[] {
  const byKind = new Map<string, string[]>()
  for (const outfit of outfits) {
    const kind = outfit.kind ?? ""
    byKind.set(kind, [...(byKind.get(kind) ?? []), outfit._id])
  }
  const styles = [...byKind.entries()]
    .sort(([a, inA], [b, inB]) => (a === "" ? 1 : b === "" ? -1 : inB.length - inA.length || a.localeCompare(b)))
    .map(([kind, outfitIds]) => ({ key: `style:${kind}`, name: styleName(kind, without), outfitIds }))
  const yours = mine.map((collection) => ({
    key: `mine:${collection._id}`,
    name: collection.name,
    outfitIds: collection.outfitIds,
    mine: collection._id,
  }))
  return [...styles, ...yours]
}
