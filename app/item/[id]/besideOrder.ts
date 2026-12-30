import { byType, inTab, type SortMode } from "../../closetSort"
import { pageOf } from "../../address"

// Which piece comes before another, and which after (./beside.ts).

type Piece = Parameters<typeof inTab>[0][number] & { _id: string }

/** The outfit a page that opened a piece is of, if it's of one. */
export function outfitIn(from: string | null): string | null {
  if (!from) return null
  const { pathname, searchParams } = new URL(from, "https://wardrober.invalid")
  const id = searchParams.get("id") ?? pathname.split("/").at(-1) ?? ""
  if (!/^\w+$/.test(id) || id === "new" || id === "one") return null
  return new URL(pageOf("outfit", id), "https://wardrober.invalid").pathname === pathname ? id : null
}

export function inOrder(
  pieces: Piece[],
  id: string,
  { sort, grouped, outfit, filter }: { sort: SortMode; grouped: boolean; outfit?: string[]; filter?: { type: string | null; search: string } }
): string[] {
  const piece = pieces.find((one) => one._id === id)
  if (!piece) return [id]
  if (outfit?.includes(id)) return [...new Set(outfit)].filter((one) => pieces.some(({ _id }) => _id === one))
  const tab = (type: string | null, search: string) => {
    const shown = inTab(pieces, piece.category, sort, type, search)
    return (grouped ? shown.sort(byType(piece.category)) : shown).map(({ _id }) => _id)
  }
  // What it was filtered by, unless that's not what this one is.
  const filtered = filter ? tab(filter.type, filter.search) : []
  return filtered.includes(id) ? filtered : tab(null, "")
}
