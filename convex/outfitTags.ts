// The tags an outfit can have from a list: what its analysis picks from
// (convex/analyzeOutfit.ts), and what the + on its page offers to search
// (app/outfits/TagPicker.tsx), above OTHER for a tag of your own. Tags are
// kept lowercase, these included, and shown in capitals.
export const OUTFIT_TAGS = [
  "Minimalist",
  "Streetwear",
  "Utility",
  "Techwear",
  "Workwear",
  "Vintage",
  "Contemporary",
  "Athleisure",
  "Sportswear",
  "Avant-garde",
  "Preppy",
  "Classic",
  "Grunge",
  "Military",
  "Outdoor",
  "Smart Casual",
  "Gorpcore",
  "Luxury",
  "Normcore",
  "Retro",
]

// The seasons and occasions an outfit's analysis picks from, for its page's
// SEASON and OCCASION (convex/analyzeOutfit.ts). The analytics page's I DRESS
// FOR offers the occasions, to check the saved outfits cover them.
export const OUTFIT_SEASONS = ["Spring", "Summer", "Fall", "Winter"]
export const OUTFIT_OCCASIONS = ["Daily", "School", "Work", "Date", "Going Out", "Formal", "Party", "Outdoor", "Travel"]

// How many tags an outfit can have, and how long one can be (setTags).
export const MOST_TAGS = 8
export const LONGEST_TAG = 20

// A fragrance's style tags come from its scent, never its bottle: from the
// outfits its analysis says the scent suits (its whenToApply.outfit, in
// convex/analyze.ts), each read as the style tags above that it means. The
// first three, in the scent's own order.
const SCENT_STYLES: Record<string, string[]> = {
  "Minimal": ["minimalist"],
  "Streetwear": ["streetwear"],
  "Smart Casual": ["smart casual"],
  "Formal": ["classic", "luxury"],
  "Elevated Casual": ["contemporary", "smart casual"],
  "Workwear": ["workwear"],
  "Rugged": ["workwear", "outdoor"],
  "Sporty": ["sportswear", "athleisure"],
  "Preppy": ["preppy"],
  "Relaxed": ["normcore"],
  "Luxury": ["luxury"],
  "Dark / Edgy": ["grunge", "avant-garde"],
  "Avant-Garde": ["avant-garde"],
  "Clean / Refined": ["minimalist", "contemporary"],
}

/** A fragrance's style tags, lowercase, from the outfits its scent suits. */
export function scentTags(outfits: string[] | undefined): string[] {
  const tags: string[] = []
  for (const outfit of outfits ?? []) {
    const key = Object.keys(SCENT_STYLES).find((option) => option.toLowerCase() === outfit.trim().toLowerCase())
    for (const tag of key ? SCENT_STYLES[key] : []) if (!tags.includes(tag)) tags.push(tag)
  }
  return tags.slice(0, 3)
}
