"use client"

import { useEffect, useRef, useState } from "react"
import { usePathname } from "next/navigation"
import { IPHONE_APP } from "@/app/address"
import { SERVICES, useAccount } from "@/contexts/account"
import { useDeviceQuery } from "@/contexts/device"
import { storedSetting, useHydrated } from "@/contexts/storedSetting"
import { api } from "@/convex/_generated/api"
import { useAccountSpeaking } from "./AccountSync"
import { useDemoPromptDone } from "./DemoModePrompt"
import { Popup, PopupItems, usePopupExit } from "./Popup"
import { SignInButtons } from "./SignInButtons"
import { useSplashGone } from "./SplashScreen"

// KEEP YOUR WARDROBE: signing in, asked once there's something to lose. A
// closet opens by a key only its browser has (convex/device.ts), so until it's
// on an account, clearing that browser or losing the phone loses it. It's
// asked on a page the app opens on (./OpensOn.tsx), after the first piece of
// someone's own is saved rather than while it's being added, since signing in
// leaves the page. NOT NOW puts it off for two weeks, then it's asked once
// more and never again: SETTINGS says NOT SIGNED IN from there on.

const AGAIN_MS = 14 * 24 * 60 * 60 * 1000
const MOST_TIMES = 2
// How often it's been asked, and when last: "1@1798500000000".
const useAsked = storedSetting<string>("keepAsked", "", (stored) => stored ?? "")
const read = (asked: string) => {
  const [times, at] = asked.split("@").map(Number)
  return { times: times || 0, at: at || 0 }
}

const ASKED_ON = ["/", "/outfits"]

// Nothing else has to have been going on for this long.
const QUIET_MS = 3000
const LOOK_EVERY_MS = 500

/** Something's open, being typed in, or nobody's looking. */
export function isBusy(): boolean {
  if (document.hidden || document.activeElement?.matches("input, textarea, select")) return true
  return [...document.querySelectorAll('[role="dialog"], [role="alertdialog"]')].some((dialog) => !dialog.closest("[inert]") && dialog.getClientRects().length > 0)
}

export function KeepClosetPrompt() {
  const pathname = usePathname()
  const hydrated = useHydrated()
  const splashGone = useSplashGone()
  const demoDone = useDemoPromptDone()
  const speaking = useAccountSpeaking()
  const account = useAccount()
  const [asked, setAsked] = useAsked()
  const [now] = useState(() => Date.now())
  const [open, setOpen] = useState(false)
  const [leaving, leave] = usePopupExit()
  const card = useRef<HTMLDivElement>(null)

  const { times, at } = read(asked)
  const due = times === 0 || (times < MOST_TIMES && now - at > AGAIN_MS)
  const may = hydrated && SERVICES.length > 0 && ASKED_ON.includes(pathname) && splashGone && demoDone && !speaking && account === null && due && !open
  const mode = useDeviceQuery(api.examples.demoMode, may ? {} : "skip")
  // On an account already, though this browser's signed out of it.
  const other = useDeviceQuery(api.accounts.accountFor, may ? {} : "skip")
  const ready = may && other === null && (mode?.own ?? 0) > 0

  useEffect(() => {
    if (!ready) return
    let quiet = 0
    const timer = window.setInterval(() => {
      quiet = isBusy() ? 0 : quiet + LOOK_EVERY_MS
      if (quiet < QUIET_MS) return
      window.clearInterval(timer)
      setAsked(`${times + 1}@${Date.now()}`)
      setOpen(true)
    }, LOOK_EVERY_MS)
    return () => window.clearInterval(timer)
  }, [ready, times, setAsked])

  // Gone somewhere else, or signed in after all.
  const showing = open && ASKED_ON.includes(pathname) && account === null
  useEffect(() => {
    if (showing) card.current?.focus({ preventScroll: true })
  }, [showing])
  useEffect(() => {
    if (!showing) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return
      event.stopImmediatePropagation()
      leave(() => setOpen(false))
    }
    window.addEventListener("keydown", onKey, true)
    return () => window.removeEventListener("keydown", onKey, true)
  })

  if (!showing) return null
  const notNow = () => leave(() => setOpen(false))

  return (
    <Popup labelledBy="keep-title" describedBy="keep-detail" leaving={leaving} onDismiss={notNow} cardRef={card} scrolls>
      <PopupItems>
        <div className="flex flex-col gap-2">
          <h2 id="keep-title" className="text-xs tracking-widest">
            KEEP YOUR WARDROBE
          </h2>
          <p id="keep-detail" className="sentence text-black/60 dark:text-white/60">
            Right now it&apos;s tied to this {IPHONE_APP ? "phone" : "browser"}. Sign in and it&apos;s on your account, to open on any device, even if you lose
            this one.
          </p>
        </div>
        <div className="flex flex-col gap-2">
          <SignInButtons className="min-h-11 w-full rounded-lg bg-black text-xs tracking-widest text-white transition-opacity hover:opacity-85 disabled:opacity-40 dark:bg-neutral-200 dark:text-black" />
          <button
            type="button"
            onClick={notNow}
            className="min-h-11 rounded-lg border border-black/10 text-xs tracking-widest transition-colors hover:border-black/30 dark:border-white/10 dark:hover:border-white/30"
          >
            NOT NOW
          </button>
        </div>
      </PopupItems>
    </Popup>
  )
}
