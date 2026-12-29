"use client"

import { useEffect, useRef, useState, useSyncExternalStore } from "react"
import { storedSetting } from "@/contexts/storedSetting"
import { useSplashGone } from "./SplashScreen"
import { useDemoPromptDone, welcomedThisVisit } from "./DemoModePrompt"
import { useAccountSpeaking } from "./AccountSync"
import { Popup, PopupItems, usePopupExit } from "./Popup"
import { OpenOutside, WhyOutside } from "./OpenOutside"
import { Step } from "./Step"
import { useInAppBrowser } from "./inAppBrowser"
import { IPHONE_APP } from "@/app/address"

// ADD IT TO YOUR HOME SCREEN. Wardrober is made for a phone, and opened from
// its own icon it fills the screen like an app (app/manifest.ts). So on a
// phone, in the browser, the app says how, after the splash screen and the
// DEMO MODE question (components/DemoModePrompt.tsx), once a visit until GOT
// IT. Tapping outside it, or ESC, puts it off until the next visit. Never
// when it's already been opened from the home screen.
//
// An iPhone in Safari has the steps beside a recording of them
// (public/install-iphone.mp4), the step being shown lit as it plays; a step
// tapped plays from there. Android has Chrome's own one-tap INSTALL when it
// offers one, and the steps when it doesn't. iPads and computers aren't
// asked: a computer has OPEN ON YOUR PHONE instead.
//
// Inside Instagram and the like it can't be added, so there it's how to open
// it in the phone's own browser (components/OpenOutside.tsx), unless TRY
// WARDROBER has just said so.

const useDone = storedSetting<boolean>("installHintDone", false, (stored) => stored === "true")

// Once a visit, like the splash and DEMO MODE: sessionStorage remembers it
// across reloads in the same tab.
const ASKED = "installAsked"
function askedThisVisit(): boolean {
  try {
    return sessionStorage.getItem(ASKED) === "1"
  } catch {
    return false
  }
}
function markAsked() {
  try {
    sessionStorage.setItem(ASKED, "1")
  } catch {}
}

type Phone = "iphone" | "iphoneOther" | "android"

// Safari, or another browser on an iPhone (Chrome, Firefox, Edge, Opera),
// whose menus differ.
function phoneOf(): Phone | null {
  // It's an app already.
  if (IPHONE_APP) return null
  const agent = navigator.userAgent
  if (/iPhone|iPod/.test(agent)) return /CriOS|FxiOS|EdgiOS|OPiOS/.test(agent) ? "iphoneOther" : "iphone"
  if (/Android/.test(agent)) return "android"
  return null
}

// Opened from the home screen.
function installed(): boolean {
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    window.matchMedia("(display-mode: fullscreen)").matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  )
}

const subscribeToNothing = () => () => {}
function usePhone(): Phone | null {
  return useSyncExternalStore(subscribeToNothing, phoneOf, () => null)
}

// Chrome on Android offers to install a site it can (beforeinstallprompt),
// sometimes before React has drawn anything, so it's caught as soon as this
// loads. Kept for INSTALL, in place of Chrome's own bar along the bottom.
type InstallOffer = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> }
let offer: InstallOffer | null = null
const offerWatchers = new Set<() => void>()
function setOffer(next: InstallOffer | null) {
  offer = next
  for (const watcher of offerWatchers) watcher()
}
if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault()
    setOffer(event as InstallOffer)
  })
  window.addEventListener("appinstalled", () => setOffer(null))
}
function useOffer(): InstallOffer | null {
  return useSyncExternalStore(
    (onChange) => {
      offerWatchers.add(onChange)
      return () => offerWatchers.delete(onChange)
    },
    () => offer,
    () => null
  )
}

// The recording's steps, and when in it each starts, in seconds.
const IPHONE_STEPS: { at: number; text: React.ReactNode }[] = [
  {
    at: 0,
    text: (
      <>
        Tap <MenuLines /> in the address bar
      </>
    ),
  },
  { at: 2.4, text: "Tap Share" },
  { at: 4.9, text: "Tap View More, then Add to Home Screen" },
  { at: 7.5, text: "Keep Open as Web App on, and tap Add" },
]

const OTHER_STEPS: Record<"iphoneOther" | "android", React.ReactNode[]> = {
  iphoneOther: [
    "Open the browser's share menu",
    "Tap Add to Home Screen (under More, if it's not there)",
    "Tap Add",
  ],
  android: [
    <>
      Open the browser&apos;s menu <MenuDots />
    </>,
    "Tap Add to Home screen, or Install app",
    "Tap Install, or Add",
  ],
}

// Into the window as it opens, rather than onto one of its buttons.
const focusOn = (card: HTMLDivElement | null) => card?.focus({ preventScroll: true })

export function InstallPrompt() {
  const splashGone = useSplashGone()
  const demoDone = useDemoPromptDone()
  const accountSpeaking = useAccountSpeaking()
  const phone = usePhone()
  const [done, setDone] = useDone()
  const inApp = useInAppBrowser()
  const installOffer = useOffer()
  const [open, setOpen] = useState(false)
  const [installing, setInstalling] = useState(false)
  const [leaving, leave] = usePopupExit()

  // A moment after DEMO MODE goes, or SIGNED IN, so they don't run together.
  useEffect(() => {
    if (!splashGone || !demoDone || accountSpeaking || !phone || done || askedThisVisit() || installed()) return
    if (inApp && welcomedThisVisit()) return
    const timer = window.setTimeout(() => {
      markAsked()
      setOpen(true)
    }, 450)
    return () => window.clearTimeout(timer)
  }, [splashGone, demoDone, accountSpeaking, phone, done, inApp])

  useEffect(() => {
    if (!open) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") leave(() => setOpen(false))
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  })

  if (!open || !phone) return null

  function gotIt() {
    leave(() => {
      setDone(true)
      setOpen(false)
    })
  }

  async function install() {
    if (!installOffer) return
    setInstalling(true)
    try {
      await installOffer.prompt()
      const { outcome } = await installOffer.userChoice
      // It can only be offered once.
      setOffer(null)
      if (outcome === "accepted") gotIt()
    } catch (error) {
      console.warn("Couldn't install:", error)
    } finally {
      setInstalling(false)
    }
  }

  const oneTap = phone === "android" && installOffer !== null

  if (inApp) {
    return (
      <Popup labelledBy="outside-title" describedBy="outside-detail" leaving={leaving} onDismiss={() => leave(() => setOpen(false))} cardRef={focusOn} scrolls>
        <PopupItems>
          <div className="flex flex-col gap-2">
            <h2 id="outside-title" className="text-xs tracking-widest">
              OPEN IN YOUR BROWSER
            </h2>
            <WhyOutside id="outside-detail" />
          </div>
          <OpenOutside className="min-h-11 rounded-lg bg-black text-xs tracking-widest text-white transition-opacity hover:opacity-85 dark:bg-neutral-200 dark:text-black">OPEN</OpenOutside>
          <button
            type="button"
            onClick={gotIt}
            className="-mt-3 min-h-11 rounded-lg border border-black/10 text-xs tracking-widest transition-colors hover:border-black/30 dark:border-white/10 dark:hover:border-white/30"
          >
            GOT IT
          </button>
        </PopupItems>
      </Popup>
    )
  }

  return (
    <Popup labelledBy="install-title" describedBy="install-detail" leaving={leaving} onDismiss={() => leave(() => setOpen(false))} scrolls>
      <PopupItems>
        <div className="flex flex-col gap-2">
          <h2 id="install-title" className="text-xs tracking-widest">
            ADD IT TO YOUR HOME SCREEN
          </h2>
          <p id="install-detail" className="sentence text-black/60 dark:text-white/60">
            Wardrober opens from its own icon, full screen, like an app.
          </p>
        </div>

        {phone === "iphone" ? (
          <IphoneSteps />
        ) : oneTap ? null : (
          <ol className="flex flex-col gap-3">
            {OTHER_STEPS[phone].map((text, i) => (
              <Step key={i} number={i + 1} lit>
                {text}
              </Step>
            ))}
          </ol>
        )}

        {phone === "iphoneOther" && (
          <p className="sentence -mt-1 text-black/55 dark:text-white/55">
            Or open this page in Safari.
          </p>
        )}

        <div className="flex flex-col gap-2">
          {oneTap && (
            <button
              type="button"
              disabled={installing}
              onClick={install}
              className="min-h-11 rounded-lg bg-black text-xs tracking-widest text-white transition-opacity hover:opacity-85 disabled:opacity-40 dark:bg-neutral-200 dark:text-black"
            >
              INSTALL
            </button>
          )}
          <button
            type="button"
            autoFocus={!oneTap}
            onClick={gotIt}
            className={
              oneTap
                ? "min-h-11 rounded-lg border border-black/10 text-xs tracking-widest transition-colors hover:border-black/30 dark:border-white/10 dark:hover:border-white/30"
                : "min-h-11 rounded-lg bg-black text-xs tracking-widest text-white transition-opacity hover:opacity-85 dark:bg-neutral-200 dark:text-black"
            }
          >
            GOT IT
          </button>
        </div>
      </PopupItems>
    </Popup>
  )
}

// The recording, in a phone's rounded frame, beside its steps. It plays by
// itself, muted and looping, unless motion is turned down (or the phone
// won't, in Low Power Mode): then it waits for a tap.
function IphoneSteps() {
  const video = useRef<HTMLVideoElement>(null)
  const [at, setAt] = useState(0)
  const [playing, setPlaying] = useState(false)

  useEffect(() => {
    const element = video.current
    if (!element || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return
    element.play().catch(() => {})
  }, [])

  const current = IPHONE_STEPS.findLastIndex((step) => at >= step.at)

  function playFrom(seconds: number) {
    const element = video.current
    if (!element) return
    element.currentTime = seconds
    setAt(seconds)
    element.play().catch(() => {})
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center gap-4">
        <button
          type="button"
          onClick={() => {
            const element = video.current
            if (!element) return
            if (element.paused) element.play().catch(() => {})
            else element.pause()
          }}
          aria-label={playing ? "Pause the recording" : "Play the recording"}
          className="relative aspect-[430/932] w-[124px] shrink-0 overflow-hidden rounded-[18px] border border-black/10 bg-neutral-950 dark:border-white/15"
        >
          <video
            ref={video}
            src="/install-iphone.mp4"
            poster="/install-iphone.jpg"
            muted
            loop
            playsInline
            preload="auto"
            aria-hidden
            onTimeUpdate={(event) => setAt(event.currentTarget.currentTime)}
            onPlay={() => setPlaying(true)}
            onPause={() => setPlaying(false)}
            className="h-full w-full object-cover"
          />
          {!playing && (
            <span className="absolute inset-0 flex items-center justify-center bg-black/25">
              <span className="flex h-10 w-10 items-center justify-center rounded-full bg-white/90 text-black">
                <svg viewBox="0 0 24 24" aria-hidden className="ml-0.5 h-4 w-4 fill-current">
                  <path d="M7 5v14l12-7z" />
                </svg>
              </span>
            </span>
          )}
        </button>
        <ol className="flex min-w-0 flex-1 flex-col gap-3.5">
          {IPHONE_STEPS.map((step, i) => (
            <li key={i}>
              <button type="button" onClick={() => playFrom(step.at)} className="w-full text-left">
                <Step number={i + 1} lit={i === current} as="span">
                  {step.text}
                </Step>
              </button>
            </li>
          ))}
        </ol>
      </div>
      {/* Before Safari's address bar had the menu, Share was in its toolbar. */}
      <p className="sentence text-black/55 dark:text-white/55">
        No <MenuLines /> button? Tap Share <ShareGlyph /> in Safari&apos;s toolbar, then Add to Home Screen.
      </p>
    </div>
  )
}

// Safari's page menu (three lines), Android's menu (three dots) and the
// share icon, drawn into the text where the steps name them.
function MenuLines() {
  return (
    <svg viewBox="0 0 24 24" aria-label="the menu button" role="img" className="inline-block h-3.5 w-3.5 -translate-y-px align-middle" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
      <path d="M4 7h16M4 12h12M4 17h14" />
    </svg>
  )
}

function MenuDots() {
  return (
    <svg viewBox="0 0 24 24" aria-label="three dots" role="img" className="inline-block h-3.5 w-3.5 -translate-y-px align-middle fill-current">
      <circle cx="12" cy="5" r="1.8" />
      <circle cx="12" cy="12" r="1.8" />
      <circle cx="12" cy="19" r="1.8" />
    </svg>
  )
}

function ShareGlyph() {
  return (
    <svg viewBox="0 0 24 24" aria-label="the share icon" role="img" className="inline-block h-3.5 w-3.5 -translate-y-0.5 align-middle" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 15V3M8 7l4-4 4 4M7 11H5v10h14V11h-2" />
    </svg>
  )
}
