"use client"

import { useEffect, useRef, useState } from "react"
import { usePathname, useRouter } from "next/navigation"
import { useDeviceQuery } from "@/contexts/device"
import { OPENS_ON_OUTFITS, storedSetting, useHydrated } from "@/contexts/storedSetting"
import { api } from "@/convex/_generated/api"
import { keepSplash } from "./SplashScreen"

// Which page the app opens on. Its front page is WARDROBE, where a new closet
// starts; once an outfit's been saved it opens on OUTFITS, which is what it's
// for. Not for the demo's outfits, or ones made with its pieces.
//
// Only as it's opened: a new visit (see components/SplashScreen.tsx) that
// starts at the front page with nothing more to its address. A tap on WARDROBE,
// a reload of it, or a link to it opened in a tab of its own is WARDROBE.
//
// It goes on from there under the splash screen, which stays till it has. This
// browser remembers that there's an outfit, so it can go at once. Where it
// doesn't know of one (the first time, or one saved on another device) the
// server's asked, and it goes if the answer's here before the splash has gone,
// and otherwise the next time: never once the page can be seen.

const useOpensOnOutfits = storedSetting<boolean>(OPENS_ON_OUTFITS, false, (stored) => stored === "true")

const savedOne = (outfits: { example: boolean }[]) => outfits.some(({ example }) => !example)

/** From OUTFITS: remembers whether there's one of your own, for the next time the app's opened. */
export function useNoteOutfits(outfits: { example: boolean }[] | undefined) {
  const [noted, note] = useOpensOnOutfits()
  const saved = outfits && savedOne(outfits)
  useEffect(() => {
    if (saved !== undefined && saved !== noted) note(saved)
  }, [saved, noted, note])
}

// The longest the splash screen's kept up for the page.
const MOST_MS = 3000

let goingOn = false
/** Whether the app's on its way to the page it opens on, which isn't someone going from one to another. */
export const isGoingOn = () => goingOn

function justOpened(): boolean {
  if (typeof window === "undefined") return false
  const { pathname, search, hash, origin } = window.location
  const visiting = document.documentElement.classList.contains("no-splash") || document.referrer.startsWith(origin)
  return !visiting && pathname === "/" && !search && !hash
}

export function OpensOn() {
  const router = useRouter()
  const pathname = usePathname()
  const hydrated = useHydrated()
  const [opened] = useState(justOpened)
  const [remembered, note] = useOpensOnOutfits()
  const [answer, setAnswer] = useState<boolean | null>(null)
  // Asked for either way, so they're on their way before their page is.
  const outfits = useDeviceQuery(api.outfits.getAllOutfits, opened && hydrated && answer === null ? {} : "skip")
  if (outfits && answer === null) setAnswer(savedOne(outfits))
  useEffect(() => {
    if (answer !== null) note(answer)
  }, [answer, note])

  const arrived = useRef<(() => void) | null>(null)
  const decided = useRef(false)
  const toOutfits = opened && (remembered || answer === true)
  useEffect(() => {
    if (!toOutfits || decided.current) return
    decided.current = true
    const there = new Promise<void>((resolve) => {
      arrived.current = resolve
      window.setTimeout(resolve, MOST_MS)
    })
    if (!keepSplash(there)) return
    goingOn = true
    router.replace("/outfits")
  }, [toOutfits, router])

  useEffect(() => {
    if (pathname === "/") return
    goingOn = false
    arrived.current?.()
  }, [pathname])

  return null
}
