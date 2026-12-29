"use client"

import { useEffect, useRef, useState, type ReactNode } from "react"
import { api } from "@/convex/_generated/api"
import { useDeviceQuery } from "@/contexts/device"
import { Step } from "./Step"
import { goOutside, useInAppBrowser } from "./inAppBrowser"

// OPEN IN YOUR BROWSER, inside Instagram and the like
// (components/inAppBrowser.ts): in TRY WARDROBER, in place of ADD IT TO YOUR
// HOME SCREEN, and wherever there'd be CONTINUE WITH GOOGLE. Nothing
// anywhere else.

const text = "sentence text-black/60 dark:text-white/60"

// Instagram's, Threads', Facebook's and Messenger's menus say the same.
const META = ["Instagram", "Threads", "Facebook", "Messenger"]

/** Why anyone would. */
export function WhyOutside({ id }: { id?: string }) {
  const inApp = useInAppBrowser()
  if (!inApp) return null
  return (
    <p id={id} className={text}>
      {inApp.app ? `You're in ${inApp.app}'s browser.` : "You're in another app's browser."} In your own, you can sign in and add Wardrober to your Home Screen.
    </p>
  )
}

/**
 * The button, and once it's been pressed, how to do it by hand: an app can
 * ignore the button, and nothing says when it has. Someone with pieces of
 * their own here is told first that they won't be there by themselves.
 */
export function OpenOutside({ className, children = "OPEN IN YOUR BROWSER" }: { className: string; children?: ReactNode }) {
  const inApp = useInAppBrowser()
  const mode = useDeviceQuery(api.examples.demoMode, inApp ? {} : "skip")
  const [pressed, setPressed] = useState(false)
  const [copied, setCopied] = useState<"yes" | "no" | null>(null)
  const timer = useRef<number | null>(null)
  useEffect(
    () => () => {
      if (timer.current !== null) window.clearTimeout(timer.current)
    },
    []
  )
  // On a small phone they come in below what can be seen.
  const steps = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!pressed) return
    const smooth = !window.matchMedia("(prefers-reduced-motion: reduce)").matches
    steps.current?.scrollIntoView({ block: "nearest", behavior: smooth ? "smooth" : "auto" })
  }, [pressed, copied])
  if (!inApp) return null
  const address = `${window.location.origin}${window.location.pathname}`

  function open() {
    goOutside(inApp!)
    // Not before the phone's had a moment to switch.
    timer.current ??= window.setTimeout(() => setPressed(true), 700)
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(address)
      setCopied("yes")
    } catch {
      setCopied("no")
    }
  }

  return (
    <div className="flex flex-col gap-3">
      {(mode?.own ?? 0) > 0 && (
        <p className={text}>
          Your wardrobe here won&apos;t be there by itself. Copy your recovery code from Settings → Data &amp; Backup → Codes &amp; Backups first, then use Log In there.
        </p>
      )}
      <button type="button" onClick={open} className={className}>
        {children}
      </button>
      {pressed && (
        <div ref={steps} className="animate-fade-in flex scroll-mb-6 flex-col gap-3 pt-1">
          <p className={text}>Still here? Do it by hand:</p>
          <ol className="flex flex-col gap-2.5">
            <Step number={1} lit>
              Tap <Dots /> at the top{inApp.app ? ` of ${inApp.app}'s browser` : " of the screen"}
            </Step>
            <Step number={2} lit>
              {inApp.app && META.includes(inApp.app) ? "Tap Open in external browser" : "Choose to open it in your browser"}
            </Step>
          </ol>
          <button
            type="button"
            onClick={copy}
            className="-my-1 min-h-11 self-center px-4 text-[11px] tracking-widest text-black/65 underline underline-offset-4 transition-colors hover:text-black dark:text-white/65 dark:hover:text-white"
          >
            {copied === "yes" ? "COPIED" : "OR COPY THE LINK"}
          </button>
          {copied && (
            <p role="status" className={`-mt-2 text-center ${text}`}>
              {copied === "yes" ? (
                `Paste it into ${inApp.phone === "apple" ? "Safari" : "Chrome"}.`
              ) : (
                <>
                  Type this into your browser: <span className="as-typed inline-block select-all">{window.location.host}</span>
                </>
              )}
            </p>
          )}
        </div>
      )}
    </div>
  )
}

// The three dots of an app's own menu.
function Dots() {
  return (
    <svg viewBox="0 0 24 24" aria-label="the three dots" role="img" className="inline-block h-3.5 w-3.5 -translate-y-px align-middle fill-current">
      <circle cx="5" cy="12" r="1.9" />
      <circle cx="12" cy="12" r="1.9" />
      <circle cx="19" cy="12" r="1.9" />
    </svg>
  )
}
