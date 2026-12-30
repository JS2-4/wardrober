import { storedSetting } from "../../contexts/storedSetting"

// What the outfits page's lists are sorted by and searched for, and the
// COLLECTIONS tab's side tabs (app/outfits/page.tsx): first the collections
// made from each outfit's style (its analysis's "kind",
// convex/analyzeOutfit.ts), biggest first, then the ones you've made and named
// yourself (convex/collections.ts), in the order you made them.

export type OutfitSort = "name" | "newest" | "favorites" | "oldest" | "rating" | "worn"

type Sorts = { key: OutfitSort; label: string }[]

/** SORT BY on ALL OUTFITS. */
export const SORTS: Sorts = [
  { key: "name", label: "NAME" },
  { key: "newest", label: "RECENTLY ADDED" },
  { key: "favorites", label: "FAVORITES" },
]

/** And in a collection. */
export const COLLECTION_SORTS: Sorts = [
  ...SORTS,
  { key: "oldest", label: "OLDEST FIRST" },
  { key: "rating", label: "HIGHEST RATED" },
  { key: "worn", label: "MOST WORN" },
]

// Kept in this browser, as the wardrobe's is (app/closetSort.ts): both lists
// come back sorted the way they were left.
export const useOutfitSort = storedSetting<OutfitSort>("outfitsSort", "newest", (stored) =>
  COLLECTION_SORTS.find(({ key }) => key === stored)?.key ?? "newest"
)

/** The outfits with every word that's searched for in their name, or the names of what's in them. */
export function foundOutfits<O extends { name?: string; pieces?: { name?: string }[] }>(list: O[], search: string): O[] {
  const words = search.toLowerCase().split(/\s+/).filter(Boolean)
  if (words.length === 0) return list
  return list.filter((outfit) => {
    const said = [outfit.name, ...(outfit.pieces ?? []).map((piece) => piece.name)].join(" ").toLowerCase()
    return words.every((word) => said.includes(word))
  })
}

type Sortable = { createdAt: number; name?: string; favorite?: boolean; rating?: number; timesWorn?: number; lastWornAt?: number }

/** A new list, in the order picked. Unnamed, unrated or unworn ones go last. */
export function sortOutfits<O extends Sortable>(list: O[], sort: OutfitSort): O[] {
  const newest = (a: O, b: O) => b.createdAt - a.createdAt
  const by: Record<OutfitSort, (a: O, b: O) => number> = {
    newest,
    favorites: (a, b) => Number(b.favorite === true) - Number(a.favorite === true) || newest(a, b),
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
