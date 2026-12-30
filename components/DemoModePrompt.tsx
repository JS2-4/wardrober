"use client"

import { useEffect, useRef, useState, useSyncExternalStore } from "react"
import { usePathname, useRouter } from "next/navigation"
import { ConvexError } from "convex/values"
import { api } from "@/convex/_generated/api"
import { parseRecoveryCode, switchDevice, useDevice, useDeviceMutation, useDeviceQuery } from "@/contexts/device"
import { storedSetting } from "@/contexts/storedSetting"
import { useSplashGone } from "./SplashScreen"
import { PhoneQr, useOnComputer } from "./PhoneQr"
import { Popup, PopupItems, usePopupExit } from "./Popup"
import { OpenOutside, WhyOutside } from "./OpenOutside"
import { isPolicyPage } from "./policies"
import { PolicyLinks } from "./PolicyPage"
import { useInAppBrowser } from "./inAppBrowser"
import { BackupControls } from "./BackupControls"
import { SignInButtons } from "./SignInButtons"
import { SERVICES } from "@/contexts/account"

// DEMO MODE. A new device starts with a copy of the sample closet, real
// pieces and outfits marked as examples (convex/sample.ts, convex/examples.ts),
// so there's something to try the app with. While a closet is only that, the
// app says so as soon as it opens, after the splash screen when there is one,
// and offers the way out: START MY WARDROBE takes the example pieces away,
// and the outfits made with them, leaving an empty closet that can load the
// sample again.
//
// LOG IN is for someone who already has a closet, on a device that's
// new to them: signing in to the account it's on (contexts/account.ts), once
// a service is on. Under that, for one that isn't on an account, its recovery
// code (SETTINGS → DATA & BACKUP → CODES & BACKUPS where they use it) opens it
// here, as USE ANOTHER CODE there does, or a backup they exported puts it in
// place of the demo, as IMPORT there does.
//
// Once per visit, like the splash. A closet with pieces of its own isn't in
// demo mode, so it's never asked; nor is one that loads the sample later in
// the visit, by choice, from the empty closet.

// Set by the closet page once this device has been given its example pieces
// (app/page.tsx). Until then a new device's closet is empty only because
// they're still on their way, so the question waits for them.
const useExamplesGiven = storedSetting<boolean>("examplesGiven", false, (stored) => stored === "true")

// Where this page load is with the question: waiting to find out whether
// the closet is in demo mode, asking, or done (answered, not in demo mode, or
// asked already this visit, which sessionStorage remembers across reloads).
type Phase = "waiting" | "asking" | "done"
const ASKED = "demoModeAsked"
function askedThisVisit(): boolean {
  try {
    return sessionStorage.getItem(ASKED) === "1"
  } catch {
    return false
  }
}
let phase: Phase = typeof window !== "undefined" && askedThisVisit() ? "done" : "waiting"
const watchers = new Set<() => void>()
function moveTo(next: Phase) {
  if (next === "asking") {
    try {
      sessionStorage.setItem(ASKED, "1")
    } catch {}
  }
  phase = next
  for (const watcher of watchers) watcher()
}
function usePhase(): Phase {
  return useSyncExternalStore(
    (onChange) => {
      watchers.add(onChange)
      return () => watchers.delete(onChange)
    },
    () => phase,
    () => "waiting"
  )
}

// Whether DEMO MODE is through for this page load (answered, not needed, or
// asked already this visit), for what comes after it: the install
// instructions (components/InstallPrompt.tsx).
export function useDemoPromptDone(): boolean {
  return usePhase() === "done"
}

/** Whether TRY WARDROBER has been up this visit. */
export const welcomedThisVisit = askedThisVisit

function OrLine() {
  return (
    <div aria-hidden className="flex items-center gap-3 text-[10px] tracking-widest text-black/40 dark:text-white/40">
      <span className="h-px flex-1 bg-black/10 dark:bg-white/10" />
      OR
      <span className="h-px flex-1 bg-black/10 dark:bg-white/10" />
    </div>
  )
}

export function DemoModePrompt() {
  const splashGone = useSplashGone()
  const [examplesGiven] = useExamplesGiven()
  const current = usePhase()
  // While START MY WARDROBE takes the example pieces away.
  const [clearing, setClearing] = useState(false)
  const [leaving, leave] = usePopupExit()
  const [error, setError] = useState<string | null>(null)
  // The first screen, or LOG IN, and the recovery code typed there.
  // null until LOG IN's been opened, and so for how the first screen comes in.
  const [screen, setScreen] = useState<"welcome" | "login" | null>(null)
  const loggingIn = screen === "login"
  const card = useRef<HTMLDivElement>(null)
  const [code, setCode] = useState("")
  const [codeError, setCodeError] = useState<string | null>(null)
  // The ways in that aren't signing in, which come first only while there's
  // no signing in.
  const [otherWays, setOtherWays] = useState(SERVICES.length === 0)
  const device = useDevice()
  const removeExamples = useDeviceMutation(api.examples.removeExamplePieces)
  const router = useRouter()
  const pathname = usePathname()
  const onComputer = useOnComputer()
  const inApp = useInAppBrowser()

  // Not over someone's shared outfit or piece (app/look/[token],
  // app/piece/[token]), someone's profile, or PRIVACY and the like: those pages aren't
  // about this closet. TRY WARDROBER, from one, asks. Nor over making a
  // profile, which someone can come to straight from another's.
  const elsewhere = ["/look/", "/piece/", "/u/"].some((path) => pathname.startsWith(path)) || isPolicyPage(pathname) || pathname === "/profile"
  const watching = splashGone && current === "waiting" && !elsewhere
  const mode = useDeviceQuery(api.examples.demoMode, watching ? {} : "skip")

  useEffect(() => {
    if (!watching || !mode) return
    if (!examplesGiven && mode.examples === 0 && mode.own === 0) return
    moveTo(mode.examples > 0 && mode.own === 0 ? "asking" : "done")
  }, [watching, mode, examplesGiven])

  const open = current === "asking"
  useEffect(() => {
    if (!open) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !clearing) leave(() => moveTo("done"))
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  })

  // Into the window as it opens, and on each screen of it, rather than onto
  // one of its buttons, which would have a ring round it before anyone's
  // touched a key.
  const showing = open && !elsewhere
  useEffect(() => {
    if (showing && !card.current?.contains(document.activeElement)) card.current?.focus({ preventScroll: true })
  }, [showing, screen])

  // Asking already, and off to read PRIVACY: it's still here on the way back.
  if (!showing) return null

  const dismiss = () => leave(() => moveTo("done"))

  async function startOwnCloset() {
    setClearing(true)
    setError(null)
    try {
      await removeExamples()
      leave(() => {
        setClearing(false)
        moveTo("done")
        // An example piece's or outfit's own page has nothing left to show.
        if (pathname !== "/") router.push("/")
      })
    } catch (caught) {
      if (!(caught instanceof ConvexError)) console.error(caught)
      setError("Couldn't clear the demo. Try again.")
      setClearing(false)
    }
  }

  function openCloset(event: React.FormEvent) {
    event.preventDefault()
    const key = parseRecoveryCode(code)
    if (!key) return setCodeError("That isn't a recovery code.")
    if (key === device) return setCodeError("That's this device's code. Use the one from your other device.")
    try {
      switchDevice(key)
    } catch {
      return setCodeError("This browser won't keep it. Try outside private browsing.")
    }
    // A full reload onto the closet's front page, as SETTINGS does, so
    // nothing of the demo carries over.
    window.location.assign(window.location.origin)
  }

  // A backup's in place of the demo: the closet is the restored one now.
  function restored() {
    leave(() => {
      moveTo("done")
      if (pathname !== "/") router.push("/")
    })
  }

  const field =
    "h-11 min-w-0 rounded-lg border border-black/15 bg-transparent px-3 font-mono text-xs tracking-wider text-black outline-none placeholder:text-black/30 focus:border-black/40 dark:border-white/15 dark:text-white dark:placeholder:text-white/30 dark:focus:border-white/40"

  return (
    <Popup
      labelledBy={loggingIn ? "log-back-in-title" : "demo-mode-title"}
      describedBy={loggingIn ? "log-back-in-detail" : "demo-mode-detail"}
      leaving={leaving}
      onDismiss={() => !clearing && dismiss()}
      cardRef={card}
      // Inside another app there's more in it (OpenOutside), as there is in
      // LOG IN with every way in it.
      scrolls={inApp !== null || (loggingIn && otherWays)}
    >
      {loggingIn ? (
        <PopupItems key="login" from="right">
          <div className="flex flex-col gap-2">
            <h2 id="log-back-in-title" className="text-xs tracking-widest">
              LOG IN
            </h2>
            <p id="log-back-in-detail" className="sentence text-black/60 dark:text-white/60">
              {SERVICES.length > 0
                ? "Sign in to the account your closet is on."
                : "Open your closet here with its recovery code, from Settings → Data & Backup → Codes & Backups where you use it, or bring it back from a backup you exported."}
            </p>
          </div>
          {SERVICES.length > 0 && (
            <>
              <SignInButtons className="min-h-11 rounded-lg bg-black text-xs tracking-widest text-white transition-opacity hover:opacity-85 disabled:opacity-40 dark:bg-neutral-200 dark:text-black" />
              {!otherWays && (
                <button
                  type="button"
                  onClick={() => setOtherWays(true)}
                  className="-my-2 min-h-11 text-[10px] tracking-widest text-black/60 underline-offset-4 transition-colors hover:text-black hover:underline dark:text-white/60 dark:hover:text-white"
                >
                  USE A RECOVERY CODE OR BACKUP
                </button>
              )}
            </>
          )}
          {otherWays && (
            <>
              {SERVICES.length > 0 && <OrLine />}
              {SERVICES.length > 0 && (
                <p className="sentence text-black/60 dark:text-white/60">
                  Not on an account? The code is in Settings → Data &amp; Backup → Codes &amp; Backups, where you use it.
                </p>
              )}
              <form onSubmit={openCloset} className="flex flex-col gap-2">
                <input
                  aria-label="Recovery code"
                  placeholder="XXXXX-XXXXX-XXXXX-XXXXX-XXXXX"
                  value={code}
                  onChange={(event) => {
                    setCode(event.target.value)
                    setCodeError(null)
                  }}
                  autoCapitalize="characters"
                  autoComplete="off"
                  spellCheck={false}
                  autoFocus={SERVICES.length === 0}
                  className={field}
                />
                {codeError && (
                  <p role="alert" className="sentence text-red-500">
                    {codeError}
                  </p>
                )}
                <button
                  type="submit"
                  disabled={!code.trim()}
                  className={
                    SERVICES.length > 0
                      ? "min-h-11 rounded-lg border border-black/10 text-xs tracking-widest transition-colors hover:border-black/30 disabled:opacity-40 dark:border-white/10 dark:hover:border-white/30"
                      : "min-h-11 rounded-lg bg-black text-xs tracking-widest text-white transition-opacity hover:opacity-85 disabled:opacity-40 dark:bg-neutral-200 dark:text-black"
                  }
                >
                  OPEN MY CLOSET
                </button>
              </form>
              <OrLine />
              <BackupControls open restoreOnly onRestored={restored} />
            </>
          )}
          <button
            type="button"
            onClick={() => {
              setScreen("welcome")
              setCodeError(null)
              setOtherWays(SERVICES.length === 0)
            }}
            className="-mt-1 min-h-11 text-[10px] tracking-widest text-black/50 transition-colors hover:text-black dark:text-white/50 dark:hover:text-white"
          >
            BACK
          </button>
        </PopupItems>
      ) : (
        <PopupItems key="welcome" from={screen === null ? "below" : "left"}>
          <div className="flex flex-col gap-2">
            <h2 id="demo-mode-title" className="text-xs tracking-widest">
              TRY WARDROBER
            </h2>
            <p id="demo-mode-detail" className="pt-1.5 text-[12px] leading-[1.7] tracking-[0.08em] text-balance">
              Add a few favorites. Build your first look.
            </p>
            <p className="sentence text-black/60 dark:text-white/60">
              A shirt, pants and shoes are enough to start. Or look around the demo first: starting your wardrobe replaces it.
            </p>
          </div>
          <div className="flex flex-col gap-2">
            <button
              type="button"
              disabled={clearing}
              onClick={startOwnCloset}
              className="min-h-11 rounded-lg bg-black text-xs tracking-widest text-white transition-opacity hover:opacity-85 disabled:opacity-40 dark:bg-neutral-200 dark:text-black"
            >
              {clearing ? "CLEARING…" : "START MY WARDROBE"}
            </button>
            <button
              type="button"
              disabled={clearing}
              onClick={dismiss}
              className="min-h-11 rounded-lg border border-black/10 text-xs tracking-widest transition-colors hover:border-black/30 disabled:opacity-40 dark:border-white/10 dark:hover:border-white/30"
            >
              EXPLORE DEMO
            </button>
            {/* For someone with a closet already, on a device new to them. */}
            <button
              type="button"
              disabled={clearing}
              onClick={() => setScreen("login")}
              className="min-h-11 self-center px-4 text-[11px] tracking-widest text-black/65 underline underline-offset-4 transition-colors hover:text-black disabled:opacity-40 dark:text-white/65 dark:hover:text-white"
            >
              LOG IN
            </button>
          </div>
          <PolicyLinks className="-mt-3 -mb-2" />
          {error && (
            <p role="alert" className="sentence text-red-500">
              {error}
            </p>
          )}
          {/* Inside Instagram and the like: the way out to a browser that can
              keep it. */}
          {inApp && (
            <div className="flex flex-col gap-3 border-t border-black/10 pt-4 dark:border-white/10">
              <WhyOutside />
              <OpenOutside className="min-h-11 rounded-lg border border-black/10 text-xs tracking-widest transition-colors hover:border-black/30 dark:border-white/10 dark:hover:border-white/30" />
            </div>
          )}
          {/* On a computer: the way to the phone it's made for. */}
          {onComputer && (
            <div className="flex items-center gap-4 border-t border-black/10 pt-4 dark:border-white/10">
              <PhoneQr size={80} />
              <p className="sentence text-black/60 dark:text-white/60">
                It&apos;s made for a phone. Point yours at the code to try it there.
              </p>
            </div>
          )}
        </PopupItems>
      )}
    </Popup>
  )
}
