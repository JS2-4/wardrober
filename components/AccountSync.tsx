"use client"

import { SERVICE_NAMES } from "@/convex/signInServices"
import { useEffect, useRef, useState, useSyncExternalStore } from "react"
import { useRouter } from "next/navigation"
import { useConvex, useMutation } from "convex/react"
import { useOauth } from "@convex-dev/auth/methods/oauth/react"
import { api } from "@/convex/_generated/api"
import {
  afterSignIn,
  brought,
  closeStaleCloset,
  onAccount,
  openAccountCloset,
  openBroughtCloset,
  pendingNotice,
  signingIn,
  useAccount,
  useEndSession,
  type Notice,
} from "@/contexts/account"
import { formatRecoveryCode, keyOnItsWay, settleKeyChange, useDevice, useDeviceQuery } from "@/contexts/device"
import { useHydrated } from "@/contexts/storedSetting"
import { DrawnTick, Popup, PopupItems, useLinger, usePopupExit } from "./Popup"
import { useSplashGone } from "./SplashScreen"
import { SignInButtons } from "./SignInButtons"

// What signing in comes to, on whichever page the app opens on
// (contexts/account.ts). Back from Google or Apple:
//
// - An account with no closet yet is given the one that's here.
// - One that has a closet opens it here. If this browser has pieces of its
//   own in another, it asks first, and gives that one's recovery code, since
//   the code is the only way back to it.
//
// The same goes for a closet brought from the site's old address
// (public/move.html) to a browser with one here already.
//
// After that it does nothing but notice when the closet's code was changed
// on another device, which signs this one out.

type Dialog =
  | { kind: Notice }
  | { kind: "conflict"; closet: string; pieces: number }
  | { kind: "brought"; closet: string; pieces: number; theirs: number }
  | { kind: "taken" }
  | { kind: "failed"; message: string }

// Whether it's signing in, or saying what came of it, for what would
// otherwise open over it (components/InstallPrompt.tsx).
let speaking = false
const listeners = new Set<() => void>()
function setSpeaking(next: boolean) {
  if (next === speaking) return
  speaking = next
  for (const listener of listeners) listener()
}
export function useAccountSpeaking(): boolean {
  return useSyncExternalStore(
    (onChange) => {
      listeners.add(onChange)
      return () => listeners.delete(onChange)
    },
    () => speaking,
    () => false
  )
}

const FLOW_ERRORS = {
  EXPIRED: "That took too long. Try again.",
  INVALID_FLOW: "It was started in another browser, or from the home screen app. Try again from here.",
  OTHER_ERROR: "Nothing was changed. Try again.",
} as const

const text = "sentence text-black/60 dark:text-white/60"
const filled =
  "min-h-11 rounded-lg bg-black text-xs tracking-widest text-white transition-opacity hover:opacity-85 disabled:opacity-40 dark:bg-neutral-200 dark:text-black"
const outlined =
  "min-h-11 rounded-lg border border-black/10 text-xs tracking-widest transition-colors hover:border-black/30 disabled:opacity-40 dark:border-white/10 dark:hover:border-white/30"

export function AccountSync() {
  const convex = useConvex()
  const router = useRouter()
  const device = useDevice()
  const hydrated = useHydrated()
  const splashGone = useSplashGone()
  const account = useAccount()
  const { flowError } = useOauth()
  const keepCloset = useMutation(api.accounts.keepCloset)
  const endSession = useEndSession()
  const [dialog, setDialog] = useState<Dialog | null>(null)
  const [settled, setSettled] = useState(false)
  // What's been dealt with, so that nothing here is done twice while the
  // answer's on its way.
  const handled = useRef<string | null>(null)

  // Whose closet the account has, when it isn't this one: how many pieces of
  // its own this browser would be leaving.
  const elsewhere = account?.closet && device && account.closet !== device ? account.closet : null
  const here = useDeviceQuery(api.examples.demoMode, elsewhere ? {} : "skip")

  // A change of code that was cut short.
  useEffect(() => {
    if (!device) return
    settleKeyChange((key) => convex.query(api.accounts.closetExists, { device: key }), device).catch((error) =>
      console.warn("Couldn't check on the recovery code:", error)
    )
    // Only as the page opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [device !== null])

  useEffect(() => {
    if (!device || account === undefined) return

    if (account === null) {
      // Not signed in. If this browser was, and its closet's gone from under
      // it, the code was changed on another device.
      signingIn.set(null)
      if (!onAccount.get() || handled.current === "out") return
      handled.current = "out"
      convex.query(api.accounts.closetExists, { device }).then(
        (exists) => {
          if (exists) onAccount.set(null)
          else closeStaleCloset()
        },
        () => {}
      )
      return
    }

    if (account.closet === device) {
      onAccount.set("1")
      signingIn.set(null)
      return
    }

    if (account.closet === null) {
      if (handled.current === "keep") return
      handled.current = "keep"
      keepCloset({ device }).then(
        async (closet) => {
          signingIn.set(null)
          if (closet === device) setDialog({ kind: "kept" })
          else if (closet === null) {
            await endSession()
            setDialog({ kind: "taken" })
          }
        },
        (error) => {
          console.error(error)
          signingIn.set(null)
          setDialog({ kind: "failed", message: FLOW_ERRORS.OTHER_ERROR })
        }
      )
      return
    }

    // Its closet is another. Not while this browser is the one changing the
    // code, which takes it there itself.
    if (keyOnItsWay()?.key === account.closet || !here) return
    if (here.own === 0) openAccountCloset(account.closet)
    else {
      signingIn.set(null)
      const conflict: Dialog = { kind: "conflict", closet: account.closet, pieces: here.own }
      if (handled.current === account.closet) return
      handled.current = account.closet
      setDialog(conflict)
    }
  }, [account, convex, device, endSession, here, keepCloset])

  // One from the old address, once it's known whose the one here is.
  const settledIn = device !== null && (account === null || (account !== undefined && account.closet === device))
  const signedIn = account !== null
  useEffect(() => {
    const key = brought.get()
    if (!key || !device || !settledIn || !splashGone || handled.current === key) return
    handled.current = key
    if (key === device) return brought.set(null)
    Promise.all([convex.query(api.examples.demoMode, { device: key }), convex.query(api.examples.demoMode, { device })]).then(
      ([theirs, mine]) => {
        if (theirs.own === 0) brought.set(null)
        else if (mine.own === 0 && !signedIn) openBroughtCloset(key)
        else setDialog({ kind: "brought", closet: key, pieces: mine.own, theirs: theirs.own })
      },
      () => {}
    )
  }, [convex, device, settledIn, signedIn, splashGone])

  // Said once the page has settled: after a reload, or a sign-in that failed.
  useEffect(() => {
    if (!hydrated || !splashGone) return
    const notice = pendingNotice.get() as Notice | null
    if (notice) {
      pendingNotice.set(null)
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setDialog({ kind: notice })
    }
  }, [hydrated, splashGone])
  useEffect(() => {
    if (!flowError) return
    signingIn.set(null)
    if (flowError.error === "ACCESS_DENIED") return
    if (flowError.error === "OTHER_ERROR") console.error("Signing in failed:", flowError.cause)
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setDialog({ kind: "failed", message: FLOW_ERRORS[flowError.error] })
  }, [flowError])

  // Back from Google with the answer still on its way: covers the demo until
  // the closet opens, rather than showing it for a moment.
  const undecided = account === undefined || (account !== null && account.closet !== device)
  const waiting = hydrated && !settled && !dialog && !flowError && undecided && signingIn.get() !== null
  useEffect(() => {
    if (!waiting) return
    const giveUp = window.setTimeout(() => setSettled(true), 15_000)
    return () => window.clearTimeout(giveUp)
  }, [waiting])

  const busy = waiting || dialog !== null
  useEffect(() => {
    setSpeaking(busy)
    return () => setSpeaking(false)
  }, [busy])

  // It fades off whatever it was covering.
  const cover = useLinger(waiting, 320)

  return (
    <>
      {cover && <SigningIn leaving={cover === "out"} />}
      {dialog && (
        <AccountDialog
          dialog={dialog}
          device={device}
          account={account ? `${SERVICE_NAMES[account.service]}${account.label ? ` (${account.label})` : ""}` : null}
          onClose={() => {
            setDialog(null)
            // On to what signing in was for.
            const next = afterSignIn.get()
            afterSignIn.set(null)
            if (next && (dialog.kind === "kept" || dialog.kind === "opened")) router.push(next)
          }}
          onStay={endSession}
        />
      )}
    </>
  )
}

// SIGNING IN, over everything: the splash screen's icon, just where that
// leaves it, breathing, with the words under it.
function SigningIn({ leaving }: { leaving: boolean }) {
  return (
    <div
      role="status"
      className={`fixed inset-0 z-[65] flex items-center justify-center bg-white transition-opacity duration-300 ease-out motion-reduce:transition-none dark:bg-neutral-950 ${
        leaving ? "pointer-events-none opacity-0" : ""
      }`}
    >
      <div className="relative">
        <img src="/icon-512.png" alt="" width={512} height={512} draggable={false} className="icon-breathes h-24 w-24 select-none sm:h-28 sm:w-28" />
        <p className="animate-fade-in absolute left-1/2 top-full -translate-x-1/2 pt-7 text-[10px] tracking-[0.25em] whitespace-nowrap text-black/50 dark:text-white/50">
          SIGNING IN
        </p>
      </div>
    </div>
  )
}

function AccountDialog({
  dialog,
  device,
  account,
  onClose,
  onStay,
}: {
  dialog: Dialog
  device: string | null
  account: string | null
  onClose: () => void
  onStay: () => Promise<void>
}) {
  const [copied, setCopied] = useState(false)
  const [shown, setShown] = useState(false)
  const [leaving, leave] = usePopupExit()
  const close = () => leave(onClose)
  const worked = dialog.kind === "kept" || dialog.kind === "opened" || dialog.kind === "deleted"
  const conflict = dialog.kind === "conflict" || dialog.kind === "brought" ? dialog : null
  const counted = (count: number) => `${count} ${count === 1 ? "piece" : "pieces"}`
  const pieces = conflict ? counted(conflict.pieces) : ""
  const code = device ? formatRecoveryCode(device) : ""

  const title = {
    kept: "SIGNED IN",
    opened: "SIGNED IN",
    signedOut: "SIGNED OUT",
    deleted: "YOUR CLOSET IS DELETED",
    conflict: "WHICH CLOSET?",
    brought: "WHICH CLOSET?",
    taken: "ALREADY ON AN ACCOUNT",
    failed: "COULDN'T SIGN IN",
  }[dialog.kind]
  const detail = {
    kept: "This closet is on your account now. Sign in on any device to open it.",
    opened: "This is your account's closet.",
    signedOut:
      "Your closet's recovery code was changed on another device, which signed this one out. Sign in again to open it here, or use the new code, from Settings → Data & Backup → Codes & Backups there.",
    deleted: "Everything in it is gone, and so is its account if it had one. You're back at the demo.",
    conflict: `Your account has a closet already, and this browser has another with ${pieces} in it. They stay separate. Copy this one's recovery code before you leave it: it's the only way back.`,
    brought:
      dialog.kind === "brought"
        ? `Wardrober has a new address, wardrober.app. At the old one this browser had a closet with ${counted(dialog.theirs)} in it, and here it has another with ${pieces}. They stay separate. Copy this one's recovery code before you leave it.`
        : "",
    taken: "This closet is on a different account, so it can't go on this one. Sign in with the one it's on.",
    failed: dialog.kind === "failed" ? dialog.message : "",
  }[dialog.kind]

  async function copy() {
    try {
      await navigator.clipboard.writeText(code)
      setCopied(true)
    } catch {
      setShown(true) // no clipboard here: show it to copy by hand
    }
  }

  return (
    <Popup labelledBy="account-title" describedBy="account-detail" leaving={leaving} onDismiss={conflict ? undefined : close} layer="z-[70]">
      <PopupItems>
        {worked && <DrawnTick className="-mb-1 h-10 w-10" />}
        <div className="flex flex-col gap-2">
          <h2 id="account-title" className="text-xs tracking-widest">
            {title}
          </h2>
          <p id="account-detail" className={text}>
            {detail}
          </p>
        </div>
        {conflict ? (
          <div className="flex flex-col gap-2">
            {shown && (
              <code className="select-all rounded-lg bg-black/[0.04] px-3 py-2.5 font-mono text-xs tracking-wider text-black dark:bg-white/[0.06] dark:text-white">
                {code}
              </code>
            )}
            <button type="button" onClick={copy} className={outlined}>
              {copied ? "COPIED" : "COPY THIS ONE'S CODE"}
            </button>
            <button
              type="button"
              onClick={async () => {
                if (conflict.kind === "conflict") return openAccountCloset(conflict.closet)
                // Signed in, this browser would only be taken back to the account's.
                if (account) await onStay()
                openBroughtCloset(conflict.closet)
              }}
              className={filled}
            >
              {conflict.kind === "conflict" ? "OPEN MY ACCOUNT'S CLOSET" : "OPEN THE OTHER ONE"}
            </button>
            <button
              type="button"
              onClick={async () => {
                if (conflict.kind === "conflict") await onStay()
                // It's still at the old address, to be asked about again from there.
                else brought.set(null)
                close()
              }}
              className="min-h-11 text-[10px] tracking-widest text-black/55 underline-offset-4 transition-colors hover:text-black hover:underline dark:text-white/55 dark:hover:text-white"
            >
              {conflict.kind === "conflict" ? "STAY IN THIS ONE, SIGNED OUT" : "STAY IN THIS ONE"}
            </button>
          </div>
        ) : (
          <>
            {account && worked && <p className={`-mt-3 ${text}`}>{account}</p>}
            <div className="flex flex-col gap-2">
              {dialog.kind === "signedOut" && <SignInButtons className={filled} />}
              <button type="button" autoFocus onClick={close} className={dialog.kind === "signedOut" ? outlined : filled}>
                {dialog.kind === "signedOut" ? "NOT NOW" : "OK"}
              </button>
            </div>
          </>
        )}
      </PopupItems>
    </Popup>
  )
}
