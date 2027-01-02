import { useSyncExternalStore } from "react"

// NEW OUTFIT on a day of the calendar (./WearCalendar.tsx): the builder opens
// for that day, the outfit goes on it as it's saved, and the calendar it was
// opened from comes back up with the day open. The day's in the address both
// ways, so it's still there if the page is loaded again on the way.

// The pages with a calendar on them, or a week of one.
const CALENDARS = ["/outfits", "/profile", "/feed"] as const
const calendarPage = (path: string | null) => CALENDARS.find((page) => page === path) ?? "/outfits"

const DAY = /^\d{4}-\d{2}-\d{2}$/

/** The builder, for a day. `from` is the page with the calendar. */
export const buildFor = (day: string, from: string) => `/outfits/new?day=${day}&from=${calendarPage(from)}`

/** What the builder's address says: the day it's for, if any, and the way back to it. */
export function dayFor(query: URLSearchParams): { day: string; back: string } | null {
  const day = query.get("day")
  return day && DAY.test(day) ? { day, back: `${calendarPage(query.get("from"))}?day=${day}` } : null
}

const never = () => () => {}
const inAddress = () => {
  const day = new URLSearchParams(window.location.search).get("day")
  return day && DAY.test(day) ? day : null
}

/** The day a page with a calendar has been asked to open, till forgetDay. */
export const useDayAsked = () => useSyncExternalStore(never, inAddress, () => null)

/** Out of the address once it's open, so loading the page again doesn't open it again. */
export const forgetDay = () => window.history.replaceState(null, "", `${window.location.pathname}${window.location.hash}`)

// The other way: from the feed's week to your profile's CALENDAR, on the month
// it was on.
const MONTH = /^\d{4}-\d{2}$/
export const calendarAt = (month: string) => `/profile?calendar=${month}`
const monthInAddress = () => {
  const month = new URLSearchParams(window.location.search).get("calendar")
  return month && MONTH.test(month) ? month : null
}

/** The month your profile's been asked to open CALENDAR on, till forgetDay. */
export const useMonthAsked = () => useSyncExternalStore(never, monthInAddress, () => null)
