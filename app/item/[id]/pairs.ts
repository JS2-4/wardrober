import { isFragrance } from "./pieceInfo"

type Color = { name: string; tier?: string }
type Piece = { _id: string; category: string; subcategory?: string; colors?: Color[]; primaryColor?: Color }
type Of = { _id: string; category: string; complementaryColors?: Color[] }

// STYLE WITH → From your wardrobe: the closet's other kinds of piece in any
// of this one's complementary colours. The strongest pairings come first,
// and one of each kind before any second of a kind, so four tiles show
// four different things where the closet allows.
const tierRank: Record<string, number> = { EXCELLENT: 3, STRONG: 2, GOOD: 1 }

export function pairsFor<One extends Piece>(item: Of | null | undefined, closet: One[]): One[] {
  if (!item) return []
  const pairingColors = new Map((item.complementaryColors ?? []).map((color) => [color.name.toUpperCase(), tierRank[color.tier ?? ""] ?? 1]))
  const scored = closet
    .filter((other) => other._id !== item._id && other.category !== item.category && !isFragrance(other.category, other.subcategory))
    .map((other) => {
      const colors = other.colors?.length ? other.colors : other.primaryColor ? [other.primaryColor] : []
      return { other, score: Math.max(0, ...colors.map((color) => pairingColors.get(color.name.toUpperCase()) ?? 0)) }
    })
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score)
  const kinds = new Set<string>()
  const firstOfKind: One[] = []
  const moreOfKind: One[] = []
  for (const { other } of scored) {
    if (kinds.has(other.category)) moreOfKind.push(other)
    else {
      kinds.add(other.category)
      firstOfKind.push(other)
    }
  }
  return [...firstOfKind, ...moreOfKind]
}
