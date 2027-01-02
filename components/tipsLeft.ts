// Every tip there is, and which are still to be put away: a card on each page
// (./Tips.tsx), the small notes under things (./HelpNote.tsx) and the photo
// guide (app/FirstPhotoTutorial.tsx). Once none are left, SETTINGS → TUTORIALS
// goes off by itself, and switched on again, they're all back.

/** The pages with a card, by where SETTINGS says it is. */
export const PAGES = {
  closet: "WARDROBE",
  outfits: "OUTFITS",
  builder: "BUILD OUTFIT",
  outfit: "AN OUTFIT",
  piece: "A PIECE",
  sizing: "SIZING HELP",
  analytics: "ANALYTICS",
  feed: "FEED",
} as const
export type TipsPage = keyof typeof PAGES

/**
 * The notes. Not everyone comes to all of them: it takes a profile, a
 * fragrance, or AI on. So only the ones anyone can are always waited for
 * (`all`), and any other once it's been shown.
 */
export const NOTES = {
  ratings: { in: "A POST" },
  likes: { in: "NEW POST" },
  stars: { in: "NEW POST" },
  worn: { in: "NEW POST" },
  newPost: { in: "NEW POST" },
  private: { in: "EDIT PROFILE" },
  calendar: { in: "EDIT PROFILE" },
  fitPictures: { in: "EDIT PROFILE" },
  suggest: { in: "EDIT PROFILE" },
  ownCalendar: { in: "PROFILE" },
  shareProfile: { in: "SHARE PROFILE" },
  sharePost: { in: "SHARE POST" },
  sharePiece: { in: "SHARE PIECE", all: true },
  shareOutfit: { in: "SHARE OUTFIT", all: true },
  typeHeadings: { in: "APPEARANCE", all: true },
  outfitView: { in: "APPEARANCE", all: true },
  feedLayout: { in: "APPEARANCE", all: true },
  backups: { in: "CODES & BACKUPS", all: true },
  garment: { in: "SIZING HELP", all: true },
  tape: { in: "SIZING HELP", all: true },
  guidedShuffle: { in: "GUIDED SHUFFLE" },
  dressFor: { in: "ANALYTICS" },
  scentNotes: { in: "EDIT ITEM" },
  scentStyling: { in: "EDIT STYLING" },
} as const satisfies Record<string, { in: string; all?: true }>
export type NoteId = keyof typeof NOTES

/**
 * The photo guide, before ADD ITEM's form: "" is till there's a piece of your
 * own, "done" since, and "again" once more, for tips that are switched back on.
 */
export type Guide = "" | "again" | "done"

export type PutAway = { pages: string[]; notes: string[]; shown: string[]; guide: Guide }

/** Where each one that's still to be put away is, once each. */
export function tipsLeft({ pages, notes, shown, guide }: PutAway): string[] {
  const left = [
    ...(Object.keys(PAGES) as TipsPage[]).filter((page) => !pages.includes(page)).map((page) => PAGES[page]),
    ...(guide === "done" ? [] : ["ADD ITEM"]),
    ...(Object.keys(NOTES) as NoteId[])
      .filter((id) => !notes.includes(id) && ("all" in NOTES[id] || shown.includes(id)))
      .map((id) => NOTES[id].in),
  ]
  return [...new Set<string>(left)]
}

/** "OUTFITS, SIZING HELP and 3 more" */
export function placesText(places: string[], most = 3): string {
  if (places.length <= most) return places.length < 2 ? places.join("") : `${places.slice(0, -1).join(", ")} and ${places.at(-1)}`
  return `${places.slice(0, most - 1).join(", ")} and ${places.length - most + 1} more`
}
