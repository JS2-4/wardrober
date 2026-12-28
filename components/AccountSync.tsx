"use client"

import { SERVICE_NAMES } from "@/convex/signInServices"
import { useEffect, useRef, useState } from "react"
import { useRouter } from "next/navigation"
import { useConvex, useMutation } from "convex/react"
import { useOauth } from "@convex-dev/auth/methods/oauth/react"
import { api } from "@/convex/_generated/api"
import {
  afterSignIn,
  closeStaleCloset,
  onAccount,
  openAccountCloset,
  pendingNotice,
  signingIn,
  useAccount,
  useEndSession,
  type Notice,
} from "@/contexts/account"
import { formatRecoveryCode, keyOnItsWay, settleKeyChange, useDevice, useDeviceQuery } from "@/contexts/device"
import { useHydrated } from "@/contexts/storedSetting"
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
// After that it does nothing but notice when the closet's code was changed
// on another device, which signs this one out.

type Dialog =
  | { kind: Notice }
  | { kind: "conflict"; closet: string; pieces: number }
  | { kind: "taken" }
  | { kind: "failed"; message: string }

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

  if (dialog) {
    return (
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
        onStay={async () => {
          await endSession()
          setDialog(null)
        }}
      />
    )
  }
  if (!waiting) return null
  return (
    <div role="status" className="fixed inset-0 z-[65] flex items-center justify-center bg-white dark:bg-neutral-950">
      <p className="animate-pulse text-[10px] tracking-[0.25em] text-black/50 dark:text-white/50">SIGNING IN</p>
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
  const conflict = dialog.kind === "conflict" ? dialog : null
  const pieces = conflict ? `${conflict.pieces} ${conflict.pieces === 1 ? "piece" : "pieces"}` : ""
  const code = device ? formatRecoveryCode(device) : ""

  const title = {
    kept: "SIGNED IN",
    opened: "SIGNED IN",
    signedOut: "SIGNED OUT",
    conflict: "WHICH CLOSET?",
    taken: "ALREADY ON AN ACCOUNT",
    failed: "COULDN'T SIGN IN",
  }[dialog.kind]
  const detail = {
    kept: "This closet is on your account now. Sign in anywhere to open it. Its recovery code still works too.",
    opened: "This is your account's closet.",
    signedOut:
      "Your closet's recovery code was changed on another device, which signed this one out. Sign in again to open it here, or use the new code in Settings.",
    conflict: `Your account has a closet already, and this browser has another with ${pieces} in it. They stay separate. Copy this one's recovery code before you leave it: it's the only way back.`,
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
    <div className="animate-fade-in fixed inset-0 z-[70] flex items-center justify-center bg-black/20 p-4" onClick={conflict ? undefined : onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="account-title"
        aria-describedby="account-detail"
        onClick={(event) => event.stopPropagation()}
        className="flex w-[360px] max-w-full flex-col gap-5 rounded-2xl border border-black/5 bg-white p-6 shadow-lg dark:border-white/10 dark:bg-neutral-900"
      >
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
            <button type="button" onClick={() => openAccountCloset(conflict.closet)} className={filled}>
              OPEN MY ACCOUNT&apos;S CLOSET
            </button>
            <button
              type="button"
              onClick={() => void onStay()}
              className="min-h-11 text-[10px] tracking-widest text-black/55 underline-offset-4 transition-colors hover:text-black hover:underline dark:text-white/55 dark:hover:text-white"
            >
              STAY IN THIS ONE, SIGNED OUT
            </button>
          </div>
        ) : (
          <>
            {account && (dialog.kind === "kept" || dialog.kind === "opened") && <p className={`-mt-3 ${text}`}>{account}</p>}
            <div className="flex flex-col gap-2">
              {dialog.kind === "signedOut" && <SignInButtons className={filled} />}
              <button type="button" autoFocus onClick={onClose} className={dialog.kind === "signedOut" ? outlined : filled}>
                {dialog.kind === "signedOut" ? "NOT NOW" : "OK"}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  )
}
