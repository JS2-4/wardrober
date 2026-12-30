// What the piece page knows about pieces in general: the categories, their
// types and colours, and how dates, colours and pairings are written.

// Display-only rename — keep in sync with the same mapping in app/page.tsx.
// SHOES stays the internal/stored value; only the on-screen label changes.
export function categoryDisplayName(category?: string | null): string {
  if (category === "SHOES") return "FOOTWEAR"
  return category ?? ""
}

// Fragrances get a different info panel entirely — NOTES / PERFORMANCE /
// WHEN TO APPLY instead of SILHOUETTE / COLOR(S) / MATERIAL, none of which
// describe a scent. Kept in sync with wantsFragranceProfile in
// convex/analyze.ts, which decides whether that data gets generated at all.
export function isFragrance(category?: string | null, subcategory?: string | null): boolean {
  return category === "ACCESSORIES" && subcategory === "FRAGRANCES"
}

// Kept in sync with app/page.tsx's Category type/options — duplicated here
// since there's no shared utils module yet. Used by the EDIT menu's
// CATEGORY/TYPE dropdowns.
export type Category = "SHIRTS" | "PANTS" | "SHOES" | "OUTERWEAR" | "ACCESSORIES"

// In the order every menu lists them: outer layer first, then down the body
// to the feet, then what goes with it.
export const categories: Category[] = ["OUTERWEAR", "SHIRTS", "PANTS", "SHOES", "ACCESSORIES"]

export const subcategoryOptions: Record<Category, string[]> = {
  SHIRTS: ["T-SHIRTS", "LONG SLEEVE", "BUTTON UP", "OTHER"],
  PANTS: ["LONG PANTS", "SHORTS", "OTHER"],
  SHOES: ["SNEAKERS", "BOOTS", "SANDALS", "SLIDES", "OTHER"],
  OUTERWEAR: ["HOODIES", "JACKETS", "VESTS", "COATS"],
  ACCESSORIES: ["BELTS", "SUNGLASSES", "HATS", "SCARVES", "JEWELRY", "BAGS", "FRAGRANCES", "OTHER"],
}

// Default color palette for the EDIT menu's COLOR(S) picker — easy to edit:
// it's just this array.
export const colorOptions: { name: string; hex: string }[] = [
  { name: "BLACK", hex: "#000000" },
  { name: "WHITE", hex: "#FFFFFF" },
  { name: "GRAY", hex: "#808080" },
  { name: "NAVY", hex: "#1F2A44" },
  { name: "BLUE", hex: "#2563EB" },
  { name: "RED", hex: "#DC2626" },
  { name: "MAROON", hex: "#7F1D1D" },
  { name: "PINK", hex: "#EC4899" },
  { name: "ORANGE", hex: "#EA580C" },
  { name: "YELLOW", hex: "#EAB308" },
  { name: "GREEN", hex: "#16A34A" },
  { name: "OLIVE", hex: "#6B7B3A" },
  { name: "PURPLE", hex: "#7C3AED" },
  { name: "BROWN", hex: "#7C4A2D" },
  { name: "TAN", hex: "#D2B48C" },
  { name: "BEIGE", hex: "#E8DCC8" },
  { name: "CREAM", hex: "#F5F0E6" },
]

// Extra colors only offered for specific categories — currently just the
// metallic tones for ACCESSORIES, which don't make sense as general
// clothing colors in the shared list above.
export const categoryColorOptions: Partial<Record<Category, { name: string; hex: string }[]>> = {
  ACCESSORIES: [
    { name: "GOLD", hex: "#D4AF37" },
    { name: "SILVER", hex: "#C0C0C0" },
  ],
}

// Mixes a hex color 35% of the way toward black (DARK) or white (LIGHT),
// so the primary color's swatch dot actually looks like "dark gray" or
// "light gray" instead of showing the same flat swatch no matter what
// TONE (PRIMARY) is set to. Returns the color unchanged if shade isn't
// exactly "LIGHT" or "DARK".
export function shadeHex(hex: string, shade?: string | null): string {
  if (shade !== "LIGHT" && shade !== "DARK") return hex
  const r = parseInt(hex.slice(1, 3), 16)
  const g = parseInt(hex.slice(3, 5), 16)
  const b = parseInt(hex.slice(5, 7), 16)
  const mixTarget = shade === "DARK" ? 0 : 255
  const amount = 0.35
  const blend = (channel: number) => Math.round(channel + (mixTarget - channel) * amount)
  const toHex = (channel: number) => channel.toString(16).padStart(2, "0")
  return `#${toHex(blend(r))}${toHex(blend(g))}${toHex(blend(b))}`
}

// Formats a stored `createdAt` timestamp (a Date.now() value set once at
// createItem time — see convex/items.ts) as MM/DD/YYYY for the PIECE
// ANALYTICS panel's DATE ADDED row. Written out explicitly with
// getMonth()/getDate()/getFullYear() rather than toLocaleDateString(), so
// the format stays fixed as MM/DD/YYYY regardless of the browser's locale.
export function formatDate(timestamp: number): string {
  const date = new Date(timestamp)
  const month = String(date.getMonth() + 1).padStart(2, "0")
  const day = String(date.getDate()).padStart(2, "0")
  const year = date.getFullYear()
  return `${month}/${day}/${year}`
}

// "Dark gray", "Light blue", "Navy": a colour's name in words, with the
// piece's tone in front of its main colour. Black and white don't take one.
export function colorWords(name: string, shade?: string | null): string {
  const toneless = name.toUpperCase() === "BLACK" || name.toUpperCase() === "WHITE"
  const tone = toneless ? "" : shade === "DARK" ? "dark " : shade === "LIGHT" ? "light " : ""
  const words = `${tone}${name.toLowerCase()}`
  return words.charAt(0).toUpperCase() + words.slice(1)
}

// "LONG SLEEVE" → "Long Sleeve", "oversized, cropped" → "Oversized, Cropped".
export function titleCase(text: string): string {
  return text.toLowerCase().replace(/(^|[\s,/(-])([a-z])/g, (_, lead: string, letter: string) => lead + letter.toUpperCase())
}
