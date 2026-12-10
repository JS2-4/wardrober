// What the closet knows about kinds of piece: the categories and their
// types, what each is called, and the template shapes and sizes their
// photos and loading tiles are drawn at.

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
  ACCESSORIES: ["BELTS", "SUNGLASSES", "HATS", "JEWELRY", "BAGS", "FRAGRANCES", "OTHER"],
}

// Template photo per (category, subcategory) — same map as in
// app/item/[id]/page.tsx (duplicated here since there's no shared utils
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
    JEWELRY: "/subcategory-templates/accessories-jewelry.png",
    BAGS: "/subcategory-templates/accessories-bags.png",
    FRAGRANCES: "/subcategory-templates/accessories-fragrances.png",
  },
}

export function getSubcategoryTemplateImage(category: Category, subcategory: string): string | null {
  return subcategoryTemplateImages[category]?.[subcategory] ?? null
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
// tile's img wrapper further down). By default the loading skeleton's
// silhouette reads the very same number, so a photo can't visually "pop"
// bigger or smaller than the skeleton it replaces — but that sharing is no
// longer unconditional: skeletonImageScaleOverride below can pin the
// skeleton to a different value per category, and PANTS now does exactly
// that. Anything NOT listed there still shares these numbers with its
// skeleton, so this stays the single knob for most categories.
//
// mask-size: contain (and, for real photos, object-contain) already fits
// each silhouette/photo to the tile along its own constraining axis at
// scale 1, so this scale number roughly doubles as "% of the tile's
// usable area" — but only roughly: every source image (template PNG or
// real photo) has its own amount of built-in empty margin around the
// actual garment, so the same scale value doesn't read as the same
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
// scale up to about 1.24 only crops away empty margin. The skeletons stay at
// the old numbers (see skeletonImageScaleOverride below).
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
// entry either. This is the REAL PHOTO scale — the skeleton goes through
// getSkeletonImageScale below, which usually defers right back to this.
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

// Skeleton-only scale overrides — the deliberate exception to the
// "skeleton and photo always share one number" rule described above.
//
// PANTS' photo scale was raised (0.8 -> 0.9, and SHORTS 0.65 -> 0.73)
// because the actual garment photos were reading too small in the tile.
// The silhouette templates those skeletons are masked from don't have the
// same problem — they're drawn with much less built-in empty margin than a
// real photo has, so at 0.9 the skeleton looked oversized rather than
// merely bigger. These entries hold the skeleton at the pre-bump values so
// only the real images grew.
//
// Consequence worth knowing: for PANTS the skeleton and the photo now
// render at different sizes on purpose, so a pants tile DOES visibly step
// up in size the moment its photo finishes uploading. That's accepted here
// rather than a bug to fix. Every category absent from these two maps still
// shares one number with its skeleton and still can't pop.
//
// The third pass (see categoryImageScale) pinned every category's skeleton
// at the number it had before, for the same reason: the photos have more
// empty margin than the templates, so the bigger photos now land closer to
// their skeletons' size, not further from it.
export const skeletonImageScaleOverride: Partial<Record<Category, number>> = {
  SHIRTS: 0.8,
  PANTS: 0.8,
  SHOES: 0.75,
  OUTERWEAR: 1,
  ACCESSORIES: 0.68,
}

export const skeletonImageScaleOverrideBySubcategory: Partial<
  Record<Category, Partial<Record<string, number>>>
> = {
  PANTS: { SHORTS: 0.65 },
}

// Same specificity ladder as getImageScale — exact (category, subcategory)
// first, then category-wide — except each rung looks in the skeleton
// override maps. Only if BOTH miss does it fall through to the photo scale,
// which is what keeps every un-overridden category sharing one number.
export function getSkeletonImageScale(category: Category, subcategory?: string): number {
  const subOverride = subcategory
    ? skeletonImageScaleOverrideBySubcategory[category]?.[subcategory]
    : undefined
  if (subOverride !== undefined) return subOverride

  const categoryOverride = skeletonImageScaleOverride[category]
  if (categoryOverride !== undefined) return categoryOverride

  return getImageScale(category, subcategory)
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

// Shared mask styling for both the solid base shape and the shimmer overlay
// in the skeleton tile — kept as one helper so the two layers can never
// drift out of sync with each other.
export function maskStyle(category: Category, subcategory?: string): React.CSSProperties {
  const url = categoryIconMaskUrl(category, subcategory)
  return {
    WebkitMaskImage: url,
    maskImage: url,
    WebkitMaskRepeat: "no-repeat",
    maskRepeat: "no-repeat",
    WebkitMaskSize: "contain",
    maskSize: "contain",
    WebkitMaskPosition: "center",
    maskPosition: "center",
  }
}
