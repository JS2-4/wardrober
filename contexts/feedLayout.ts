"use client"

import { storedSetting } from "./storedSetting"

// FEED LAYOUT, in SETTINGS' APPEARANCE: whether the feed's posts go down the
// page or side by side (app/feed/Across.tsx). Kept in this browser.
export const FEED_LAYOUTS = ["VERTICAL", "HORIZONTAL"] as const
export type FeedLayout = (typeof FEED_LAYOUTS)[number]
export const useFeedLayout = storedSetting<FeedLayout>("feedLayout", "VERTICAL", (stored) => (stored === "HORIZONTAL" ? "HORIZONTAL" : "VERTICAL"))
