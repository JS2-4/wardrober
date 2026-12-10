"use client"

import { storedSetting } from "./storedSetting"

// Whether the closet groups its pieces by type, under a heading each,
// whichever way it's sorted. Switched in SETTINGS (TYPE HEADINGS), and read
// by the settings and the closet page alike. On unless it's been switched
// off.
export const useTypeHeadings = storedSetting<boolean>("typeHeadings", true, (stored) => stored !== "false")
