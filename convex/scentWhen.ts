// When to wear a fragrance, and with what: STYLING on its page. Used by the
// analysis (convex/analyze.ts), by EDIT STYLING (setStyling in
// convex/items.ts) and by the page itself (app/item/[id]/fragrance.tsx), so
// what one of them offers is what the others know.
//
// The fixed option lists. Each category's `options` is the
// complete menu, and the AI returns a SELECTION from it — which is why these
// have to be a closed list rather than free text, and why the exact strings
// matter.
//
// What isn't on these lists is thrown out, wherever it comes from.
// The labels are the prompt's: the page has its own.
// `maxPicks` is a CEILING, not a target — see the selectivity rule in
// FRAGRANCE_GUIDANCE. The numbers were raised (season 2->3, setting 3->5,
// outfit 3->4) because the old ones were tighter than real answers: a genuinely
// three-season fragrance couldn't say so, and a versatile daily wearer that
// suits everyday, work, casual, a date and going out had to drop two of the
// five. A cap that forces a true recommendation to be trimmed isn't
// selectivity, it's distortion — selectivity is the model declining to pad,
// which the prompt asks for directly.
export type WhenKey = "timeOfDay" | "season" | "temperature" | "setting" | "outfit"
export type WhenToApply = Record<WhenKey, string[]>

export const FRAGRANCE_WHEN_CATEGORIES: {
  key: WhenKey
  label: string
  options: string[]
  maxPicks: number
}[] = [
  {
    key: "timeOfDay",
    label: "TIME OF DAY",
    options: ["Morning", "Afternoon", "Late Afternoon", "Evening", "Night", "All Day"],
    maxPicks: 3,
  },
  {
    key: "season",
    label: "SEASON",
    options: ["Spring", "Summer", "Fall", "Winter"],
    maxPicks: 3,
  },
  {
    key: "temperature",
    label: "TEMPERATURE",
    options: ["Hot", "Warm", "Mild", "Cool", "Cold"],
    maxPicks: 3,
  },
  {
    key: "setting",
    label: "SETTING",
    options: [
      "Everyday",
      "School / Work",
      "Casual",
      "Date",
      "Formal",
      "Going Out",
      "Party / Nightlife",
      "Outdoor",
    ],
    maxPicks: 5,
  },
  {
    key: "outfit",
    label: "OUTFIT",
    options: [
      "Minimal",
      "Streetwear",
      "Smart Casual",
      "Formal",
      "Elevated Casual",
      "Workwear",
      "Rugged",
      "Sporty",
      "Preppy",
      "Relaxed",
      "Luxury",
      "Dark / Edgy",
      "Avant-Garde",
      "Clean / Refined",
    ],
    maxPicks: 4,
  },
]

/** Picks as they can be kept: only what's on the lists, once each, in the lists' order. */
export function knownPicks(picks: WhenToApply): WhenToApply {
  const known = {} as WhenToApply
  for (const { key, options } of FRAGRANCE_WHEN_CATEGORIES) known[key] = options.filter((option) => picks[key].includes(option))
  return known
}
