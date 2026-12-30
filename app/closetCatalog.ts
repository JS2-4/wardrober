// What the closet knows about kinds of piece: the categories and their
// types, what each is called, and the template shapes and sizes their
// photos and loading tiles are drawn at.

import type { CSSProperties } from "react"

export type Category = "SHIRTS" | "PANTS" | "SHOES" | "OUTERWEAR" | "ACCESSORIES"

// In the order every menu lists them: outer layer first, then down the body
// to the feet, then what goes with it.
export const categories: Category[] = ["OUTERWEAR", "SHIRTS", "PANTS", "SHOES", "ACCESSORIES"]

export const categoryPrefix: Record<Category, string> = {
  SHIRTS: "SH",
  PANTS: "PT",
  SHOES: "SN",
  OUTERWEAR: "JK",
  ACCESSORIES: "AC",
}

// Display-only rename — SHOES stays the internal value (schema, database
// records, and the "SN" code prefix are all untouched), only the on-screen
// label reads "FOOTWEAR". Keeps this a pure UI change: no backend edits, no
// migration needed for items already saved under SHOES.
export const categoryDisplayNames: Partial<Record<Category, string>> = {
  SHOES: "FOOTWEAR",
}

// Takes a plain string, not Category, because the value that reaches it is
// item.category straight out of Convex — a column that can hold anything, and
// is typed `string` accordingly. The `??` below is already the answer for a
// value this doesn't recognise (show it as-is), so the cast belongs here next
// to that fallback rather than at each call site, where `as Category` would be
// asserting something about the database that isn't true.
export function categoryDisplayName(category: string): string {
  return categoryDisplayNames[category as Category] ?? category
}

// Subcategory ("TYPE") options, keyed by the internal category value —
// SHOES here means what displays as FOOTWEAR.
export const subcategoryOptions: Record<Category, string[]> = {
  SHIRTS: ["T-SHIRTS", "LONG SLEEVE", "BUTTON UP", "OTHER"],
  PANTS: ["LONG PANTS", "SHORTS", "OTHER"],
  SHOES: ["SNEAKERS", "BOOTS", "SANDALS", "SLIDES", "OTHER"],
  OUTERWEAR: ["HOODIES", "JACKETS", "VESTS", "COATS"],
  ACCESSORIES: ["BELTS", "SUNGLASSES", "HATS", "SCARVES", "JEWELRY", "BAGS", "FRAGRANCES", "OTHER"],
}

// Template photo per (category, subcategory) — same map as in
// app/item/[id]/page.web.tsx (duplicated here since there's no shared utils
// module yet). Used below as the thumbnail beside each TYPE in the Add Item
// form's picker, and for the shape of a piece's loading tile (see
// categoryIconMaskUrl). Static files under public/subcategory-templates/,
// not imports, so a photo can be swapped just by replacing the file at the
// same path. Subcategories with no entry here (T-SHIRTS, LONG PANTS, every
// OTHER, JACKETS) take their category's shape instead.
export const subcategoryTemplateImages: Partial<Record<Category, Partial<Record<string, string>>>> = {
  SHIRTS: {
    "LONG SLEEVE": "/subcategory-templates/shirts-long-sleeve.png",
    "BUTTON UP": "/subcategory-templates/shirts-button-up.png",
  },
  PANTS: { SHORTS: "/subcategory-templates/pants-shorts.png" },
  SHOES: {
    SNEAKERS: "/subcategory-templates/shoes-sneakers.png",
    BOOTS: "/subcategory-templates/shoes-boots.png",
    SANDALS: "/subcategory-templates/shoes-sandals.png",
    SLIDES: "/subcategory-templates/shoes-slides.png",
  },
  OUTERWEAR: {
    HOODIES: "/subcategory-templates/outerwear-hoodies.png",
    VESTS: "/subcategory-templates/outerwear-vests.png",
    COATS: "/subcategory-templates/outerwear-coats.png",
  },
  ACCESSORIES: {
    BELTS: "/subcategory-templates/accessories-belts.png",
    SUNGLASSES: "/subcategory-templates/accessories-sunglasses.png",
    HATS: "/subcategory-templates/accessories-hats.png",
    SCARVES: "/subcategory-templates/accessories-scarves.png",
    JEWELRY: "/subcategory-templates/accessories-jewelry.png",
    BAGS: "/subcategory-templates/accessories-bags.png",
    FRAGRANCES: "/subcategory-templates/accessories-fragrances.png",
  },
}

export function getSubcategoryTemplateImage(category: Category, subcategory: string): string | null {
  return subcategoryTemplateImages[category]?.[subcategory] ?? null
}

// An OTHER's picture in the Add Item form's picker: something that goes there
// (a tank top, a skirt, a heel, a tie). Only a picture of the type: a piece
// put there can be anything, so its loading tile keeps its category's shape.
const otherIcons: Partial<Record<Category, string>> = {
  SHIRTS: "/subcategory-templates/shirts-other.png",
  PANTS: "/subcategory-templates/pants-other.png",
  SHOES: "/subcategory-templates/shoes-other.png",
  ACCESSORIES: "/subcategory-templates/accessories-other.png",
}

/** The silhouette beside a type in the Add Item form's picker: its own, or
 *  its category's, which is what T-SHIRTS, LONG PANTS and JACKETS look like. */
export function pickerIcon(category: Category, subcategory: string): string | null {
  const own = subcategory === "OTHER" ? otherIcons[category] : getSubcategoryTemplateImage(category, subcategory)
  return own ?? categoryIconSrc[category] ?? null
}

// ---- pieces of the Add Item modal -----------------------------------------
// Styled after the finance app's ADD TRANSACTION dialog (its ChoiceButton
// rows and form fields), so the two apps' add dialogs look alike.

// Background-removed silhouettes traced from real reference photos (saved
// under public/category-icons/) — used as the loading skeleton's shape via
// CSS mask, so the placeholder actually looks like the garment instead of a
// generic icon. This is the CATEGORY-level fallback: categoryIconMaskUrl
// below checks the more specific subcategoryTemplateImages map first (e.g.
// SHIRTS + BUTTON UP gets the actual button-up silhouette, not just a
// generic shirt), and only falls back to these when that specific
// (category, subcategory) pair has no template yet. Categories without
// even a category-level reference photo fall back further, to a small
// hand-drawn shape below (currently just ACCESSORIES).
export const categoryIconSrc: Partial<Record<Category, string>> = {
  SHIRTS: "/category-icons/shirts.png",
  PANTS: "/category-icons/pants.png",
  SHOES: "/category-icons/shoes.png",
  OUTERWEAR: "/category-icons/outerwear.png",
}

// Fallback line-art path data, only used for categories that don't have a
// photo-derived silhouette in categoryIconSrc yet.
export const fallbackIconPaths: Partial<Record<Category, string[]>> = {
  ACCESSORIES: [
    "M15,44 C15,34 23,26 34,26 C42,26 48,30 50,36 C52,30 58,26 66,26 C77,26 85,34 85,44 C85,56 76,63 64,63 C55,63 48,58 46,49 C44,58 37,63 28,63 C16,63 15,56 15,44 Z M4,38 L15,42 L15,46 L4,50 Z M96,38 L85,42 L85,46 L96,50 Z",
  ],
}

// Per-category size correction for the REAL uploaded photo (the grid
// tile's img wrapper further down). The loading tile's silhouette reads
// the same number, so it's drawn at the size its photo will be (see
// skeletonShape below).
//
// object-contain already fits each photo to the tile along its own
// constraining axis at scale 1, so this scale number roughly doubles as
// "% of the tile's usable area" — but only roughly: every photo has its
// own amount of built-in empty margin around the actual garment, so the
// same scale value doesn't read as the same
// visual fullness across different shapes. These values are tuned to
// approximately hit this target guide (given as a % of the tile's usable
// area for the real garment photo):
//   Shirts 80%, Long pants 80-90%, Shorts 75-85%, Footwear 70-80%,
//   Accessories 60-75%
// — picking from within a range where one was given. Still first-pass
// visual estimates, not an exact conversion from the percentages above —
// tell me if any of these still look too big/small and I'll adjust the
// number.
//
// Third pass: every number went up by about 12% because the photos still read
// as too small in their squares — OUTERWEAR, which had no entry and so
// showed at 1, included. A photo's garment fills 80.6% of the picture
// (cropToContent in app/photoProcessing.worker.ts pads 12% all round), so a
// scale up to about 1.24 only crops away empty margin.
export const categoryImageScale: Partial<Record<Category, number>> = {
  SHIRTS: 0.9,
  // Was 0.9, called the ceiling in the second pass; raised with the rest.
  PANTS: 1,
  SHOES: 0.84,
  OUTERWEAR: 1.1,
  ACCESSORIES: 0.76,
}

// Overrides categoryImageScale for specific (category, subcategory) pairs
// that need their own correction instead of sharing the category-wide
// number. Currently just PANTS + SHORTS: SHORTS' silhouette/photo fills
// its own bounding box noticeably more than LONG PANTS' does (a wide,
// short garment vs. a narrow, tall one), so at the same scale shorts read
// as much bigger — the category-wide PANTS value above is tuned for LONG
// PANTS (which has no override here, so it falls through to that value),
// and shorts gets its own smaller number via getImageScale below.
//
// Raised 0.65 -> 0.73 in the same second pass that took PANTS to 0.9. Two
// reasons: it keeps the shorts-to-long-pants ratio essentially unchanged
// (0.65/0.8 = 0.81, 0.73/0.9 = 0.81), so the deliberate "shorts render
// smaller" correction described above still holds; and 0.65 was actually
// below the 75-85% target the guide above gives for shorts, so it was the
// one value here sitting outside its own documented range.
export const categoryImageScaleBySubcategory: Partial<Record<Category, Partial<Record<string, number>>>> = {
  // 0.73 before the third pass; the same ratio to long pants.
  PANTS: { SHORTS: 0.81 },
}

// Looks up the (category, subcategory) pair's scale, falling back to the
// category-wide default, then to 1 (uncorrected) if the category has no
// entry either. This is the REAL PHOTO scale.
// `category: string` for the same reason as categoryDisplayName above: the
// caller in the tile grid passes item.category from the database. The existing
// `?? 1` is the right behaviour for an unrecognised category, so nothing about
// this changes except that it now typechecks — which matters because `next
// build` typechecks, so these two call sites were a production build failure.
export function getImageScale(category: string, subcategory?: string): number {
  const key = category as Category
  const override = subcategory ? categoryImageScaleBySubcategory[key]?.[subcategory] : undefined
  return override ?? categoryImageScale[key] ?? 1
}

// Falls through three levels of specificity: the exact (category,
// subcategory) template photo (now solid-black silhouettes, same visual
// treatment as categoryIconSrc below) if one exists, then the
// category-level silhouette, then the hand-drawn fallback shape. Passing no
// subcategory (or one with no template yet, like T-SHIRTS/LONG PANTS/
// JACKETS) just skips straight to the category-level check.
export function categoryIconMaskUrl(category: Category, subcategory?: string): string {
  const templateSrc = subcategory ? getSubcategoryTemplateImage(category, subcategory) : null
  if (templateSrc) {
    return `url("${templateSrc}")`
  }
  const src = categoryIconSrc[category]
  if (src) {
    return `url("${src}")`
  }
  const paths = fallbackIconPaths[category] ?? []
  const pathsMarkup = paths.map((d) => `<path d='${d}'/>`).join("")
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'>${pathsMarkup}</svg>`
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`
}

// Where each silhouette is drawn inside its image: the box around its
// opaque pixels (alpha over 64) as fractions of the image's width and
// height, and the image's width over its height. Measured from the files
// in public/ (and the fallback shape's paths, in its 100 x 100 box). A file
// swapped for another needs measuring again; tests/closetCatalog.test.ts
// checks that every silhouette has an entry.
type SilhouetteBounds = { left: number; top: number; right: number; bottom: number; aspect: number }
export const silhouetteBounds: Record<string, SilhouetteBounds> = {
  "/category-icons/outerwear.png": { left: 0.003, top: 0.1, right: 0.997, bottom: 0.9, aspect: 1 },
  "/category-icons/pants.png": { left: 0.099, top: 0, right: 0.901, bottom: 0.998, aspect: 0.731 },
  "/category-icons/shirts.png": { left: 0.004, top: 0.1, right: 0.996, bottom: 0.9, aspect: 1.05 },
  "/category-icons/shoes.png": { left: 0.037, top: 0.1, right: 0.954, bottom: 0.9, aspect: 1.505 },
  "/subcategory-templates/accessories-bags.png": { left: 0.024, top: 0.013, right: 0.964, bottom: 0.983, aspect: 0.46 },
  "/subcategory-templates/accessories-belts.png": { left: 0.009, top: 0.093, right: 0.991, bottom: 0.907, aspect: 2.035 },
  "/subcategory-templates/accessories-fragrances.png": { left: 0.089, top: 0.014, right: 0.911, bottom: 0.989, aspect: 0.511 },
  "/subcategory-templates/accessories-hats.png": { left: 0.095, top: 0.095, right: 0.905, bottom: 0.905, aspect: 1.062 },
  "/subcategory-templates/accessories-jewelry.png": { left: 0.136, top: 0, right: 0.881, bottom: 0.86, aspect: 0.835 },
  "/subcategory-templates/accessories-scarves.png": { left: 0.127, top: 0.033, right: 0.873, bottom: 0.936, aspect: 0.714 },
  "/subcategory-templates/accessories-sunglasses.png": { left: 0.092, top: 0.092, right: 0.908, bottom: 0.908, aspect: 3.18 },
  "/subcategory-templates/outerwear-coats.png": { left: 0.044, top: 0.007, right: 0.956, bottom: 0.959, aspect: 0.709 },
  "/subcategory-templates/outerwear-hoodies.png": { left: 0.094, top: 0.083, right: 0.906, bottom: 0.914, aspect: 0.883 },
  "/subcategory-templates/outerwear-vests.png": { left: 0.009, top: 0.036, right: 0.991, bottom: 0.993, aspect: 0.777 },
  "/subcategory-templates/pants-shorts.png": { left: 0.009, top: 0.051, right: 0.991, bottom: 0.949, aspect: 1 },
  "/subcategory-templates/shirts-button-up.png": { left: 0.016, top: 0.091, right: 0.984, bottom: 0.909, aspect: 0.914 },
  "/subcategory-templates/shirts-long-sleeve.png": { left: 0.095, top: 0.091, right: 0.922, bottom: 0.882, aspect: 1.436 },
  "/subcategory-templates/shoes-boots.png": { left: 0.096, top: 0.096, right: 0.904, bottom: 0.904, aspect: 1.025 },
  "/subcategory-templates/shoes-sandals.png": { left: 0.009, top: 0.093, right: 0.991, bottom: 0.907, aspect: 2.035 },
  "/subcategory-templates/shoes-slides.png": { left: 0.045, top: 0.089, right: 0.955, bottom: 0.911, aspect: 2.536 },
  "/subcategory-templates/shoes-sneakers.png": { left: 0.126, top: 0.35, right: 0.874, bottom: 0.656, aspect: 1 },
  "fallback:ACCESSORIES": { left: 0.04, top: 0.26, right: 0.96, bottom: 0.63, aspect: 1 },
}

/** The key a silhouette's bounds are under: its file, or its fallback shape. */
export function silhouetteKey(category: Category, subcategory?: string): string {
  const template = subcategory ? getSubcategoryTemplateImage(category, subcategory) : null
  return template ?? categoryIconSrc[category] ?? `fallback:${category}`
}

// How much of a finished photo its piece fills, across and down: every
// photo is cropped to the piece with a 12% margin all round (cropToContent
// in app/photoProcessing.worker.ts), so 1 / 1.24 of it, whatever its shape.
export const PHOTO_FILL = 1 / 1.24

// How big a loading tile's silhouette is drawn: the size its photo will
// be. The tile shows a photo whole (object-contain), scaled by its
// category's getImageScale, so the piece in it is always PHOTO_FILL times
// that scale along its longer side. The silhouette's longer side is drawn
// the same, fitted by its drawn shape rather than by its image's margins
// (which differ from file to file), so a piece comes in where its
// placeholder was, at the same size.
/** The drawn shape's width and height on the tile, as fractions of it. */
export function silhouetteSize(bounds: SilhouetteBounds, scale: number): { width: number; height: number } {
  const ratio = ((bounds.right - bounds.left) * bounds.aspect) / (bounds.bottom - bounds.top)
  const longest = PHOTO_FILL * scale
  return ratio >= 1 ? { width: longest, height: longest / ratio } : { width: longest * ratio, height: longest }
}

// A T-shirt's silhouette is wide and short, sleeves out, so drawn as long as
// its photo's piece it looked small beside the rest: a touch bigger.
const loadingScale: Record<string, number> = { "/category-icons/shirts.png": 1.1 }

/**
 * How big a loading tile's silhouette is, as fractions of the tile. Or, with
 * a `scale` of 1, of a photo that's shown as it is, rather than on a tile.
 */
export function loadingSize(
  category: Category,
  subcategory?: string,
  scale = getImageScale(category, subcategory)
): { width: number; height: number } {
  const key = silhouetteKey(category, subcategory)
  const bounds = silhouetteBounds[key] ?? WHOLE
  return silhouetteSize(bounds, scale * (loadingScale[key] ?? 1))
}
const WHOLE: SilhouetteBounds = { left: 0, top: 0, right: 1, bottom: 1, aspect: 1 }

// The loading tile's silhouette, for both its solid shape and the shimmer
// over it, kept as one helper so the two layers can never drift apart: an
// absolutely placed box the size of the whole image, set so the drawn
// shape lands centred, as a photo does, at its silhouetteSize. The
// image's empty margin falls outside the shape's box, where the tile
// crops it.
export function skeletonShape(category: Category, subcategory?: string, scale?: number): CSSProperties {
  const bounds = silhouetteBounds[silhouetteKey(category, subcategory)] ?? WHOLE
  const shape = loadingSize(category, subcategory, scale)
  const width = shape.width / (bounds.right - bounds.left)
  const height = shape.height / (bounds.bottom - bounds.top)
  const percent = (fraction: number) => `${(fraction * 100).toFixed(2)}%`
  const url = categoryIconMaskUrl(category, subcategory)
  return {
    position: "absolute",
    left: percent((1 - shape.width) / 2 - bounds.left * width),
    top: percent((1 - shape.height) / 2 - bounds.top * height),
    width: percent(width),
    height: percent(height),
    WebkitMaskImage: url,
    maskImage: url,
    WebkitMaskRepeat: "no-repeat",
    maskRepeat: "no-repeat",
    WebkitMaskSize: "100% 100%",
    maskSize: "100% 100%",
  }
}
