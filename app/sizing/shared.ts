import type { FunctionReturnType } from "convex/server"
import { api } from "@/convex/_generated/api"
import type { Doc } from "@/convex/_generated/dataModel"

// What the sizing page's parts share: the chart row's type, the garment and
// fit options, lengths and weights and how they're shown and typed, and the
// form fields' classes.

// A chart row exactly as listCharts returns it: the stored document, the
// resolved image URL, and the fit verdict computed on read. Derived from the
// function rather than written out by hand, so adding a field to the query
// can't leave this stale.
export type ChartRow = FunctionReturnType<typeof api.sizing.listCharts>[number]

// Mirrors convex/fitMath.ts. Duplicated rather than imported because that
// module is server code and this list is display order plus display labels —
// two different concerns that happen to share a vocabulary.
export const GARMENT_OPTIONS: { value: string; label: string }[] = [
  { value: "T_SHIRT", label: "T-SHIRT" },
  { value: "SHIRT", label: "SHIRT" },
  { value: "SWEATER", label: "SWEATER" },
  { value: "HOODIE", label: "HOODIE" },
  { value: "JACKET", label: "JACKET" },
  { value: "COAT", label: "COAT" },
  { value: "PANTS", label: "PANTS" },
  { value: "SHORTS", label: "SHORTS" },
  { value: "SKIRT", label: "SKIRT" },
  { value: "DRESS", label: "DRESS" },
]

export const FIT_OPTIONS: { value: string; label: string }[] = [
  { value: "SNUG", label: "SNUG" },
  { value: "TRUE_TO_SIZE", label: "TRUE TO SIZE" },
  { value: "RELAXED", label: "RELAXED" },
]

export type TapeKey =
  "chestCm" | "waistCm" | "hipCm" | "inseamCm" | "shoulderCm" | "sleeveCm"

// The optional tape measurements, in the order you would work down your own
// body. `hint` says what to measure, because "shoulder" on its own invites six
// different numbers.
export const TAPE_FIELDS: { key: TapeKey; label: string; hint: string }[] = [
  { key: "chestCm", label: "CHEST", hint: "around the fullest part" },
  { key: "waistCm", label: "WAIST", hint: "at the natural waist" },
  { key: "hipCm", label: "HIP", hint: "around the seat" },
  { key: "inseamCm", label: "INSEAM", hint: "crotch to ankle" },
  {
    key: "shoulderCm",
    label: "SHOULDER",
    hint: "seam to seam across the back",
  },
  { key: "sleeveCm", label: "SLEEVE", hint: "shoulder to wrist" },
]

export const IN_TO_CM = 2.54

export const LB_TO_KG = 0.45359237

// Everything is stored in metric (see convex/schema.ts) so that flipping the
// unit toggle can never alter a saved figure. These convert for display only.
export function cmToInches(cm: number): number {
  return cm / IN_TO_CM
}

export function splitFeetInches(cm: number): { feet: number; inches: number } {
  const total = Math.round(cmToInches(cm))
  return { feet: Math.floor(total / 12), inches: total % 12 }
}

// Trailing zeroes read as false precision on a figure someone typed by hand,
// so 97.0 shows as 97 and 97.5 stays 97.5.
export function trim(value: number): string {
  return String(Math.round(value * 10) / 10)
}

export function formatLength(cm: number | undefined, imperial: boolean): string {
  if (cm === undefined || cm === null) return "—"
  return imperial ? `${trim(cmToInches(cm))}"` : `${trim(cm)}cm`
}

// Canonical measurement names are written for code; these are for people.
// Only the ones that don't read correctly as-is appear here.
export const MEASUREMENT_LABELS: Record<string, string> = {
  SLEEVE_CB: "SLEEVE (CTR BACK)",
}

export function measurementLabel(name: string): string {
  return MEASUREMENT_LABELS[name] ?? name
}

// The saved profile as one line, for the phone's collapsed stats card.
// Height reads as feet and inches rather than a decimal because that's how
// anyone says it out loud.
export function describeProfile(profile: Doc<"bodyProfile"> | null, imperial: boolean): string {
  if (!profile) return "Not set yet"
  const parts: string[] = []

  if (typeof profile.heightCm === "number") {
    if (imperial) {
      const { feet, inches } = splitFeetInches(profile.heightCm)
      parts.push(`${feet}'${inches}"`)
    } else {
      parts.push(`${trim(profile.heightCm)}cm`)
    }
  }
  if (typeof profile.weightKg === "number") {
    parts.push(
      imperial ? `${Math.round(profile.weightKg / LB_TO_KG)} lb` : `${trim(profile.weightKg)} kg`
    )
  }
  if (profile.sex) parts.push(profile.sex === "FEMALE" ? "Women's" : "Men's")
  if (profile.fitPreference) {
    const label = FIT_OPTIONS.find((option) => option.value === profile.fitPreference)?.label
    // Title case: the buttons shout in caps, a sentence shouldn't.
    if (label) parts.push(label.charAt(0) + label.slice(1).toLowerCase())
  }

  return parts.length > 0 ? parts.join(" · ") : "Not set yet"
}

export function garmentLabelFor(value: string): string {
  return (
    GARMENT_OPTIONS.find((option) => option.value === value)?.label ?? value
  )
}

export const INPUT_CLASS =
  "rounded-md border border-black/10 bg-white px-2 py-2 text-sm dark:border-white/10 dark:bg-neutral-900 dark:text-white"

export const FIELD_CLASS =
  "flex flex-col gap-1 text-[10px] tracking-widest text-black/60 dark:text-white/60"

// ---------------------------------------------------------------------------

// A number the person types. `text` is exactly what they typed and never gets
// rewritten under them; `value` is the same figure in the canonical unit this
// app stores (centimetres for lengths, kilograms for weight) and is written
// only when they type.
//
// That split is what makes the unit toggle safe. The previous version
// converted the TEXT on every switch — type 38, flip to metric and back, and
// you got 38 again only because the rounding happened to cancel. Deriving the
// text from `value` instead means a switch is a fresh render of one stored
// number, so flipping units any number of times can't drift, and saving reads
// `value` directly rather than converting a string one more time.
export type NumericField = { text: string; value: number | null }

export function lengthField(cm: number | null | undefined, imperial: boolean): NumericField {
  const value = typeof cm === "number" ? cm : null
  return { text: value === null ? "" : trim(imperial ? value / IN_TO_CM : value), value }
}

export function weightField(kg: number | null | undefined, imperial: boolean): NumericField {
  const value = typeof kg === "number" ? kg : null
  return { text: value === null ? "" : trim(imperial ? value / LB_TO_KG : value), value }
}

export function parseLength(text: string, imperial: boolean): number | null {
  const n = Number(text)
  if (!text.trim() || !Number.isFinite(n)) return null
  return imperial ? n * IN_TO_CM : n
}

export function parseWeight(text: string, imperial: boolean): number | null {
  const n = Number(text)
  if (!text.trim() || !Number.isFinite(n)) return null
  return imperial ? n * LB_TO_KG : n
}

/** One decimal place, which is the precision every LENGTH is stored at. A
 *  tenth of a centimetre is a fortieth of an inch, so a figure typed in
 *  inches survives the trip to centimetres and back to the tenth of an inch
 *  the form displays. */
export function round1(value: number | null): number | null {
  return value === null ? null : Math.round(value * 10) / 10
}

/** Two decimal places, for WEIGHT, and the extra place is not decoration. A
 *  tenth of a kilogram is 0.22lb — coarser than the 0.1lb the form shows — so
 *  storing weight at one decimal place cannot reproduce the figure that was
 *  typed: 100lb came back as 100.1, 90lb as 89.9, and about half of every
 *  whole number of pounds moved on its way to the database and back. A
 *  hundredth of a kilogram is 0.022lb, which is inside the tenth of a pound
 *  on screen, so the number you entered is the number you see again.
 *
 *  Lengths don't need this and keep round1: a tenth of a centimetre is finer
 *  than the tenth of an inch displayed, so the same problem never arises. */
export function round2(value: number | null): number | null {
  return value === null ? null : Math.round(value * 100) / 100
}
