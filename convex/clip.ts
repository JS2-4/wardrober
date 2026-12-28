// The longest each thing typed about a piece or a size chart is kept. Far past
// anything anyone types; it's for what doesn't come from the app. Text goes to
// AI with a piece, on the owner's account, and is shown on a shared piece's
// page, so without a limit one made-up megabyte would be paid for by the word
// and sent to everyone with the link.
export const LONGEST = {
  kind: 40, // a category, type or piece code
  name: 120,
  brand: 80,
  size: 40,
  price: 40,
  hint: 400, // a material or silhouette note, or a chart's label
  color: 40,
  note: 60, // one of a fragrance's notes
} as const

const MOST_COLORS = 12
const MOST_NOTES = 30
// The longest any text in a restored backup is kept (convex/backup.ts): what
// AI wrote about an outfit is the longest a closet has, at a few hundred.
const LONGEST_RESTORED = 4000

export const clip = (text: string, most: number): string => (text.length > most ? text.slice(0, most) : text)

/** The same for a field that may not be there. */
export const clipped = (text: string | undefined, most: number) => (text === undefined ? undefined : clip(text, most))

export const clipColors = (colors: { hex: string; name: string }[] | undefined) =>
  colors?.slice(0, MOST_COLORS).map(({ hex, name }) => ({ hex: clip(hex, LONGEST.color), name: clip(name, LONGEST.color) }))

export function clipNotes(notes: { top: string[]; middle: string[]; base: string[] }) {
  const tier = (names: string[]) => names.slice(0, MOST_NOTES).map((name) => clip(name, LONGEST.note))
  return { top: tier(notes.top), middle: tier(notes.middle), base: tier(notes.base) }
}

// Characters that show nothing, or turn the text around them back to front:
// what makes one name pass for another. (Not the joiner that emoji use.)
const UNSEEN = /[\u0000-\u0009\u000B-\u001F\u007F-\u009F\u00AD\u061C\u200B\u200E\u200F\u2028-\u202E\u2060-\u206F\uFEFF]/g

/**
 * Something typed for other people to read (a profile, a caption): without
 * anything unseen, its spaces tidied, on at most `lines` lines. undefined
 * when that leaves nothing.
 */
export function tidy(text: string, most: number, lines = 1): string | undefined {
  const rows = clip(text, most * 4)
    .replace(/\r\n?/g, "\n")
    .replace(UNSEEN, "")
    .split("\n")
    .map((row) => row.replace(/\s+/g, " ").trim())
    .filter(Boolean)
  const kept = [...rows.slice(0, lines - 1), rows.slice(lines - 1).join(" ")].filter(Boolean).join("\n")
  // By whole characters, so an emoji at the end isn't cut in half.
  return Array.from(kept).slice(0, most).join("").trim() || undefined
}

/** Every text in a document from a backup, however deep, kept to LONGEST_RESTORED. */
export function clipDeep(value: unknown): unknown {
  if (typeof value === "string") return clip(value, LONGEST_RESTORED)
  if (Array.isArray(value)) return value.map(clipDeep)
  if (value !== null && typeof value === "object" && Object.getPrototypeOf(value) === Object.prototype) {
    return Object.fromEntries(Object.entries(value).map(([key, entry]) => [key, clipDeep(entry)]))
  }
  return value
}
