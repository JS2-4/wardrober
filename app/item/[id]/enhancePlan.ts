// What SAVE does about each photo, for how the edit menu's ENHANCED PHOTOS
// switch has been left (./page.web.tsx). Nothing's done to one before that.

export type Version = "ORIGINAL" | "ENHANCED"
export type Photo = {
  side: "front" | "back"
  /** A new photo's been chosen, which takes the saved one's place. */
  chosen: boolean
  /** Whether there's one saved, and which of its two is on show: null with only the one. */
  saved: boolean
  version: Version | null
  /** It's being enhanced already; or is, but the switch has been turned off since, so it won't be shown. */
  busy: boolean
  aside: boolean
}
type Left = { on: boolean; touched: boolean; redo: boolean }

/** ENHANCE: make another. A version: show that one. Any side that isn't here is left as it is. */
export type Plan = Partial<Record<Photo["side"], "ENHANCE" | Version>>

export function enhancePlan(photos: Photo[], { on, touched, redo }: Left): Plan {
  const plan: Plan = {}
  for (const { side, chosen, saved, version, busy, aside } of photos) {
    if (chosen) {
      if (on) plan[side] = "ENHANCE"
      continue
    }
    // A switch that's not been pressed changes nothing that's there.
    if (!saved || (!touched && !redo)) continue
    if (!on) {
      if (busy || version === "ENHANCED") plan[side] = "ORIGINAL"
    } else if (redo) plan[side] = "ENHANCE"
    else if (busy || aside) plan[side] = "ENHANCED"
    else if (version === null) plan[side] = "ENHANCE"
    else if (version === "ORIGINAL") plan[side] = "ENHANCED"
  }
  return plan
}

/**
 * How the switch is as the menu opens: on, if any that's there is enhanced or
 * about to be; or, with none there yet and AI to do it, for what's to come.
 */
export const startsOn = (photos: Photo[], aiOff: boolean) => {
  const saved = photos.filter((photo) => photo.saved)
  return saved.length === 0 ? !aiOff : saved.some((photo) => photo.busy || photo.version === "ENHANCED")
}

/**
 * Which of a photo's the menu shows, for how the switch is: the one SAVE would
 * leave the piece with, or its silhouette (MAKING) while that's being made.
 * SAVED is whichever's there, with only the one, or the switch not pressed.
 */
export function shownInMenu({ chosen, version, busy, aside }: Photo, { on, touched }: Pick<Left, "on" | "touched">): Version | "SAVED" | "MAKING" {
  if (chosen) return "SAVED"
  if (on && (busy || (aside && touched))) return "MAKING"
  if (!touched || version === null) return "SAVED"
  return on ? "ENHANCED" : "ORIGINAL"
}

/** Whether REDO ENHANCEMENT is offered: turned on again, with one from before that'd be shown. */
export const offersRedo = (photos: Photo[], { on, wasOff }: { on: boolean; wasOff: boolean }) =>
  on && wasOff && photos.some((photo) => photo.saved && !photo.chosen && photo.version !== null)
