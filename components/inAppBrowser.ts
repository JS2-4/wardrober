"use client"

import { useSyncExternalStore } from "react"

// A link tapped in Instagram (or TikTok, Facebook and the rest) opens in a
// browser inside that app rather than in Safari or Chrome. Wardrober works
// there, but Google won't sign anyone in there, it can't be added to the home
// screen, and what's made there stays there: it has its own storage. So there
// the app offers the way out (components/OpenOutside.tsx).

export type InApp = {
  // What the app's called, or null for one that doesn't say.
  app: string | null
  phone: "apple" | "android"
}

// What each app adds to its browser's name. Threads' has Instagram's too in
// some versions, and Messenger's has Facebook's, so they come first.
const APPS: [RegExp, string][] = [
  [/Barcelona/, "Threads"],
  [/Instagram/, "Instagram"],
  [/Messenger|Orca-Android/, "Messenger"],
  [/FBAN|FBAV|FB_IAB/, "Facebook"],
  [/musical_ly|BytedanceWebview|TikTok/i, "TikTok"],
  [/Snapchat/, "Snapchat"],
  [/LinkedInApp/, "LinkedIn"],
  [/Pinterest\//, "Pinterest"],
  [/Twitter/, "X"],
]

/** The app whose browser this is, by the browser's name for itself, or null in one of its own. */
export function inAppBrowser(agent: string): InApp | null {
  const phone = /Android/.test(agent) ? "android" : /iPhone|iPad|iPod/.test(agent) ? "apple" : null
  if (!phone) return null
  const app = APPS.find(([mark]) => mark.test(agent))?.[1] ?? null
  // Android marks any app's browser, whoever's it is.
  if (!app && !(phone === "android" && /; wv\)/.test(agent))) return null
  return { app, phone }
}

/**
 * The link that asks an app to open `address` in the phone's own browser.
 * Android has a way to; an iPhone doesn't, only what each app allows, so it
 * can come to nothing (Instagram asks first when it works, and has stopped
 * others' links from working before). That's why the steps to do it by hand
 * follow it.
 */
export function outsideLink({ app, phone }: InApp, address: string): string {
  const { protocol, host, pathname } = new URL(address)
  if (phone === "android") {
    return `intent://${host}${pathname}#Intent;scheme=${protocol.slice(0, -1)};action=android.intent.action.VIEW;category=android.intent.category.BROWSABLE;end`
  }
  const plain = `${protocol}//${host}${pathname}`
  if (app === "Instagram") return `instagram://extbrowser/?url=${encodeURIComponent(plain)}`
  if (app === "Threads") return `barcelona://extbrowser/?url=${encodeURIComponent(plain)}`
  // Safari's own, from iOS 17.
  return `x-safari-${plain}`
}

/** Follows it. Nothing happens to this page if the app won't. */
export function goOutside(inApp: InApp) {
  const link = outsideLink(inApp, window.location.href)
  if (!link.includes("//extbrowser/")) {
    window.location.href = link
    return
  }
  // Instagram ignores this one from a script, but not from the page itself.
  const refresh = document.createElement("meta")
  refresh.httpEquiv = "refresh"
  refresh.content = `0;url=${link}`
  document.head.append(refresh)
  window.setTimeout(() => refresh.remove(), 1000)
}

// Read once: a browser doesn't change its name.
let known: InApp | null | undefined
const subscribeToNothing = () => () => {}
export function useInAppBrowser(): InApp | null {
  return useSyncExternalStore(
    subscribeToNothing,
    () => (known === undefined ? (known = inAppBrowser(navigator.userAgent)) : known),
    () => null
  )
}
