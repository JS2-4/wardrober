"use client"

import { useEffect, useState, useSyncExternalStore } from "react"
import Link from "next/link"
import { usePathname, useRouter } from "next/navigation"
import { ConvexError } from "convex/values"
import { api } from "@/convex/_generated/api"
import { parseRecoveryCode, switchDevice, useDevice, useDeviceMutation, useDeviceQuery } from "@/contexts/device"
import { storedSetting } from "@/contexts/storedSetting"
import { useSplashGone } from "./SplashScreen"
import { PhoneQr, useOnComputer } from "./PhoneQr"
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
// new to them: its recovery code (SETTINGS → RECOVERY CODE where they use it)
// opens it here, as USE ANOTHER CODE in SETTINGS does, or a backup they
// exported puts it in place of the demo, as IMPORT there does. Or signing in
// does, to the account it's on (contexts/account.ts), once a service is on.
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

// Into the window as it opens, rather than onto one of its buttons, which
// would have a ring round it before anyone's touched a key.
const takeFocus = (window: HTMLElement | null) => window?.focus({ preventScroll: true })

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
  const [leaving, setLeaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // The first screen, or LOG IN, and the recovery code typed there.
  const [loggingIn, setLoggingIn] = useState(false)
  const [code, setCode] = useState("")
  const [codeError, setCodeError] = useState<string | null>(null)
  const device = useDevice()
  const removeExamples = useDeviceMutation(api.examples.removeExamplePieces)
  const router = useRouter()
  const pathname = usePathname()
  const onComputer = useOnComputer()

  // Not over someone's shared outfit or piece (app/look/[token],
  // app/piece/[token]), someone's profile, or PRIVACY: those pages aren't
  // about this closet. TRY WARDROBER, from one, asks. Nor over making a
  // profile, which someone can come to straight from another's.
  const elsewhere = ["/look/", "/piece/", "/u/"].some((path) => pathname.startsWith(path)) || pathname === "/privacy" || pathname === "/profile"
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
      if (event.key === "Escape" && !leaving) moveTo("done")
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [open, leaving])

  // Asking already, and off to read PRIVACY: it's still here on the way back.
  if (!open || elsewhere) return null

  async function startOwnCloset() {
    setLeaving(true)
    setError(null)
    try {
      await removeExamples()
      moveTo("done")
      // An example piece's or outfit's own page has nothing left to show.
      if (pathname !== "/") router.push("/")
    } catch (caught) {
      if (!(caught instanceof ConvexError)) console.error(caught)
      setError("COULDN'T CLEAR THE DEMO. TRY AGAIN")
    } finally {
      setLeaving(false)
    }
  }

  function openCloset(event: React.FormEvent) {
    event.preventDefault()
    const key = parseRecoveryCode(code)
    if (!key) return setCodeError("THAT ISN'T A RECOVERY CODE")
    if (key === device) return setCodeError("THAT'S THIS DEVICE'S CODE. USE THE ONE FROM YOUR OTHER DEVICE")
    try {
      switchDevice(key)
    } catch {
      return setCodeError("THIS BROWSER WON'T KEEP IT. TRY OUTSIDE PRIVATE BROWSING")
    }
    // A full reload onto the closet's front page, as SETTINGS does, so
    // nothing of the demo carries over.
    window.location.assign(window.location.origin)
  }

  // A backup's in place of the demo: the closet is the restored one now.
  function restored() {
    moveTo("done")
    if (pathname !== "/") router.push("/")
  }

  const field =
    "h-11 min-w-0 rounded-lg border border-black/15 bg-transparent px-3 font-mono text-xs tracking-wider text-black outline-none placeholder:text-black/30 focus:border-black/40 dark:border-white/15 dark:text-white dark:placeholder:text-white/30 dark:focus:border-white/40"

  if (loggingIn) {
    return (
      <div className="animate-fade-in fixed inset-0 z-[60] flex items-center justify-center bg-black/20 p-4" onClick={() => moveTo("done")}>
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="log-back-in-title"
          aria-describedby="log-back-in-detail"
          onClick={(event) => event.stopPropagation()}
          className="flex w-[360px] max-w-full flex-col gap-5 rounded-2xl border border-black/5 bg-white p-6 shadow-lg dark:border-white/10 dark:bg-neutral-900"
        >
          <div className="flex flex-col gap-2">
            <h2 id="log-back-in-title" className="text-xs tracking-widest">
              LOG IN
            </h2>
            <p id="log-back-in-detail" className="text-[10px] leading-relaxed tracking-widest text-black/50 dark:text-white/50">
              {SERVICES.length > 0
                ? "SIGN IN TO THE ACCOUNT YOUR CLOSET IS ON, OR OPEN IT WITH ITS RECOVERY CODE, FROM SETTINGS → RECOVERY CODE WHERE YOU USE IT, OR FROM A BACKUP YOU EXPORTED."
                : "OPEN YOUR CLOSET HERE WITH ITS RECOVERY CODE, FROM SETTINGS → RECOVERY CODE WHERE YOU USE IT, OR BRING IT BACK FROM A BACKUP YOU EXPORTED."}
            </p>
          </div>
          {SERVICES.length > 0 && (
            <>
              <SignInButtons className="min-h-11 rounded-lg bg-black text-xs tracking-widest text-white transition-opacity hover:opacity-85 disabled:opacity-40 dark:bg-neutral-200 dark:text-black" />
              <OrLine />
            </>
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
              <p role="alert" className="text-[10px] tracking-widest text-red-500">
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
          <button
            type="button"
            onClick={() => {
              setLoggingIn(false)
              setCodeError(null)
            }}
            className="-mt-1 min-h-11 text-[10px] tracking-widest text-black/50 transition-colors hover:text-black dark:text-white/50 dark:hover:text-white"
          >
            BACK
          </button>
        </div>
      </div>
    )
  }

  return (
    <div
      className="animate-fade-in fixed inset-0 z-[60] flex items-center justify-center bg-black/20 p-4"
      onClick={() => !leaving && moveTo("done")}
    >
      <div
        ref={takeFocus}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby="demo-mode-title"
        aria-describedby="demo-mode-detail"
        onClick={(event) => event.stopPropagation()}
        className="outline-none flex w-[360px] max-w-full flex-col gap-5 rounded-2xl border border-black/5 bg-white p-6 shadow-lg dark:border-white/10 dark:bg-neutral-900"
      >
        <div className="flex flex-col gap-2">
          <h2 id="demo-mode-title" className="text-xs tracking-widest">
            TRY WARDROBER
          </h2>
          <p id="demo-mode-detail" className="pt-1 text-[12px] leading-relaxed tracking-[0.08em]">
            EXPLORE A SAMPLE WARDROBE AND BUILD YOUR FIRST OUTFIT.
          </p>
          <p className="text-[10px] leading-relaxed tracking-widest text-black/55 dark:text-white/55">
            DEMO CHANGES STAY ON THIS DEVICE. STARTING YOUR WARDROBE REPLACES THE SAMPLES.
          </p>
        </div>
        <div className="flex flex-col gap-2">
          <button
            type="button"
            disabled={leaving}
            onClick={() => moveTo("done")}
            className="min-h-11 rounded-lg bg-black text-xs tracking-widest text-white transition-opacity hover:opacity-85 disabled:opacity-40 dark:bg-neutral-200 dark:text-black"
          >
            EXPLORE DEMO
          </button>
          <button
            type="button"
            disabled={leaving}
            onClick={startOwnCloset}
            className="min-h-11 rounded-lg border border-black/10 text-xs tracking-widest transition-colors hover:border-black/30 disabled:opacity-40 dark:border-white/10 dark:hover:border-white/30"
          >
            {leaving ? "CLEARING…" : "START MY WARDROBE"}
          </button>
          {/* For someone with a closet already, on a device new to them. */}
          <button
            type="button"
            disabled={leaving}
            onClick={() => setLoggingIn(true)}
            className="min-h-11 self-center px-4 text-[11px] tracking-widest text-black/65 underline underline-offset-4 transition-colors hover:text-black disabled:opacity-40 dark:text-white/65 dark:hover:text-white"
          >
            LOG IN
          </button>
        </div>
        <Link
          href="/privacy"
          className="-mt-3 self-center text-[10px] tracking-widest text-black/40 underline-offset-4 transition-colors hover:text-black hover:underline dark:text-white/40 dark:hover:text-white"
        >
          PRIVACY
        </Link>
        {error && (
          <p role="alert" className="text-[10px] tracking-widest text-red-500">
            {error}
          </p>
        )}
        {/* On a computer: the way to the phone it's made for. */}
        {onComputer && (
          <div className="flex items-center gap-4 border-t border-black/10 pt-4 dark:border-white/10">
            <PhoneQr size={80} />
            <p className="text-[10px] leading-relaxed tracking-widest text-black/50 dark:text-white/50">
              IT&apos;S MADE FOR A PHONE. POINT YOURS AT THE CODE TO TRY IT THERE.
            </p>
          </div>
        )}
      </div>
    </div>
  )
}
