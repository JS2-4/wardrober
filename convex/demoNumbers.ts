// Made-up wears and prices for the demo's example pieces (convex/sample.ts).
// The sample closet is published from a real closet, and what its owner paid,
// how often they wear things, their sizes and the shape their clothes are in
// stay theirs: none of it is copied. So the analytics page still has
// something to show in the demo, each example piece gets invented numbers in
// their place, in a believable range for what it is. The page says they're
// made up.

// What a piece of each type might cost, in dollars: [least, most].
const TYPE_PRICES: Record<string, [number, number]> = {
  "SHIRTS:T-SHIRTS": [20, 60],
  "SHIRTS:LONG SLEEVE": [30, 80],
  "SHIRTS:BUTTON UP": [40, 120],
  "PANTS:SHORTS": [30, 75],
  "SHOES:SNEAKERS": [80, 220],
  "SHOES:BOOTS": [120, 320],
  "SHOES:SANDALS": [30, 90],
  "SHOES:SLIDES": [25, 70],
  "OUTERWEAR:HOODIES": [50, 150],
  "OUTERWEAR:JACKETS": [90, 300],
  "OUTERWEAR:VESTS": [50, 140],
  "OUTERWEAR:COATS": [150, 420],
  "ACCESSORIES:BELTS": [30, 90],
  "ACCESSORIES:SUNGLASSES": [60, 200],
  "ACCESSORIES:HATS": [20, 50],
  "ACCESSORIES:SCARVES": [25, 90],
  "ACCESSORIES:JEWELRY": [40, 160],
  "ACCESSORIES:BAGS": [60, 220],
  "ACCESSORIES:FRAGRANCES": [80, 220],
}
const CATEGORY_PRICES: Record<string, [number, number]> = {
  SHIRTS: [25, 90],
  PANTS: [45, 140],
  SHOES: [60, 220],
  OUTERWEAR: [70, 280],
  ACCESSORIES: [25, 120],
}

// About this share of example pieces starts unworn, and this share without a
// price, so LEAST WORN and ADD PRICES have something to show too.
const UNWORN = 0.25
const UNPRICED = 0.15
// The most wears an example piece starts with.
const MOST_WEARS = 24

/** Invented wears, and a price (or none), for one example piece. */
export function demoNumbers(
  piece: { category: string; subcategory?: string },
  random: () => number = Math.random
): { timesWorn: number; itemValue?: string } {
  // Most pieces a few wears, a favourite or two many.
  const timesWorn = random() < UNWORN ? 0 : 1 + Math.floor(random() ** 1.7 * MOST_WEARS)
  if (random() < UNPRICED) return { timesWorn }
  const [least, most] = TYPE_PRICES[`${piece.category}:${piece.subcategory}`] ?? CATEGORY_PRICES[piece.category] ?? [25, 100]
  // To the nearest $5, as a price tag would be.
  const price = Math.round((least + random() * (most - least)) / 5) * 5
  return { timesWorn, itemValue: `$${price}` }
}
