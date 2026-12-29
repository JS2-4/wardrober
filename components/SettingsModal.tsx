"use client"

import { useEffect, useRef, useState } from "react"
import { useMutation } from "convex/react"
import Link from "next/link"
import { usePathname, useRouter } from "next/navigation"
import { ConvexError } from "convex/values"
import { problemText } from "@/components/problemText"
import { useTheme } from "@/contexts/ThemeContext"
import { useTypeHeadings } from "@/contexts/typeHeadings"
import { formatRecoveryCode, parseRecoveryCode, switchDevice, useDevice, useDeviceMutation, useDeviceQuery } from "@/contexts/device"
import { SERVICE_NAMES } from "@/convex/signInServices"
import { SERVICES, useAccount, useChangeKey, useEndSession, useSignOut, useDeleteCloset } from "@/contexts/account"
import { api } from "@/convex/_generated/api"
import { useTipsSeen, useTutorials } from "./Tips"
import { BackupControls } from "./BackupControls"
import { PhoneQr, useOnComputer } from "./PhoneQr"
import { SignInButtons } from "./SignInButtons"
import { PolicyLinks } from "./PolicyPage"

// The looks of the app's other dialogs (DELETE OUTFIT, NEW COLLECTION, ADD
// SIZE CHART…), so SETTINGS reads as one of them: rounded buttons, the same
// field, a setting's name in the menus' size and its note under it.
const button =
  "rounded-lg border border-black/10 px-4 py-2 text-xs tracking-widest text-black/70 transition-colors duration-200 hover:border-black/30 hover:text-black disabled:opacity-40 dark:border-white/10 dark:text-white/70 dark:hover:border-white/30 dark:hover:text-white"

const filledButton =
  "rounded-lg bg-black px-4 py-2 text-xs tracking-widest text-white transition-opacity hover:opacity-85 disabled:opacity-40 dark:bg-neutral-200 dark:text-black"

const field =
  "h-11 min-w-0 rounded-lg border border-black/15 bg-transparent px-3 text-black outline-none placeholder:text-black/30 focus:border-black/40 dark:border-white/15 dark:text-white dark:placeholder:text-white/30 dark:focus:border-white/40"

const settingName = "text-xs tracking-widest text-black/70 dark:text-white/70"

const note = "sentence text-black/60 dark:text-white/60"

// This browser's key, shown as a code (contexts/device.ts). Typed into any
// browser, it opens this same closet: that's how a cleared browser gets its
// closet back, and how two of your devices can share one. Named by the
// switch above it (KeepingSection), so it has no heading of its own.
//
// NEW CODE moves the closet to another (convex/accounts.ts changeKey), for
// when this one's got out: whatever else was using it loses the closet.
function RecoveryCodeSection() {
  const device = useDevice()
  const account = useAccount()
  const changeKey = useChangeKey()
  const endSession = useEndSession()
  const [renewing, setRenewing] = useState<"asking" | "working" | "done" | null>(null)
  const [shown, setShown] = useState(false)
  const [copied, setCopied] = useState(false)
  const [switching, setSwitching] = useState(false)
  const [code, setCode] = useState("")
  const [error, setError] = useState<string | null>(null)
  if (!device) return null
  const formatted = formatRecoveryCode(device)

  async function copy() {
    try {
      await navigator.clipboard.writeText(formatted)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      setShown(true) // no clipboard here: show it to copy by hand
    }
  }

  async function renew() {
    setRenewing("working")
    setError(null)
    try {
      await changeKey()
      setRenewing("done")
      setShown(true)
    } catch (caught) {
      if (!(caught instanceof ConvexError)) console.error(caught)
      setRenewing("asking")
      setError(problemText(caught))
    }
  }

  async function switchToCode(event: React.FormEvent) {
    event.preventDefault()
    const key = parseRecoveryCode(code)
    if (!key) return setError("That isn't a recovery code.")
    if (key === device) return setError("That's this device's code already.")
    try {
      // Signed in, this browser would only be taken back to the account's.
      if (account) await endSession()
      switchDevice(key)
    } catch {
      return setError("This browser won't keep it. Try outside private browsing.")
    }
    // A full reload onto the closet's front page, so nothing on screen (or
    // held in memory, like uploads in progress) carries over from the
    // previous closet.
    window.location.assign(window.location.origin)
  }

  return (
    <div className="flex flex-col gap-3">
      <p className={note}>
        Opens this closet in any browser, and brings it back if this one&apos;s data is cleared. Keep it private: it&apos;s the
        key to your closet.
      </p>
      {shown && (
        <code className="select-all rounded-lg bg-black/[0.04] px-3 py-2.5 font-mono text-xs tracking-wider text-black dark:bg-white/[0.06] dark:text-white">
          {formatted}
        </code>
      )}
      <div className="flex flex-wrap gap-2">
        {!shown && (
          <button type="button" onClick={() => setShown(true)} className={button}>
            SHOW
          </button>
        )}
        <button type="button" onClick={copy} className={button}>
          {copied ? "COPIED" : "COPY"}
        </button>
        {!switching && !(renewing === "asking" || renewing === "working") && (
          <>
            <button
              type="button"
              onClick={() => {
                setSwitching(true)
                setError(null)
              }}
              className={button}
            >
              USE ANOTHER CODE
            </button>
            <button
              type="button"
              onClick={() => {
                setRenewing("asking")
                setError(null)
              }}
              className={button}
            >
              NEW CODE
            </button>
          </>
        )}
      </div>
      {renewing === "done" && !switching && (
        <p role="status" className={note}>
          This is the new one. The old code opens nothing now. Keep this somewhere safe.
        </p>
      )}
      {(renewing === "asking" || renewing === "working") && (
        <div className="flex flex-col gap-2">
          <p className={note}>
            Change the code? For when someone else may have it. The old one stops working, and any other device using it loses
            this closet{account ? ", or is signed out," : ""} until it&apos;s opened there again.
          </p>
          {error && (
            <p role="alert" className="sentence text-red-500">
              {error}
            </p>
          )}
          <div className="flex gap-2">
            <button type="button" onClick={renew} disabled={renewing === "working"} className={filledButton}>
              {renewing === "working" ? "CHANGING…" : "CHANGE IT"}
            </button>
            <button
              type="button"
              onClick={() => {
                setRenewing(null)
                setError(null)
              }}
              disabled={renewing === "working"}
              className={button}
            >
              KEEP THIS ONE
            </button>
          </div>
        </div>
      )}
      {switching ? (
        <form onSubmit={switchToCode} className="flex flex-col gap-2">
          <input
            aria-label="Recovery code"
            placeholder="XXXXX-XXXXX-XXXXX-XXXXX-XXXXX"
            value={code}
            onChange={(e) => {
              setCode(e.target.value)
              setError(null)
            }}
            autoCapitalize="characters"
            autoComplete="off"
            spellCheck={false}
            className={`${field} font-mono text-xs tracking-wider`}
            autoFocus
          />
          <p className={note}>
            This browser will show that code&apos;s closet instead. Copy this one&apos;s code first if you&apos;ll want it back.
            {account ? " You'll be signed out here." : ""}
          </p>
          {error && (
            <p role="alert" className="sentence text-red-500">
              {error}
            </p>
          )}
          <div className="flex gap-2">
            <button type="submit" disabled={!code} className={filledButton}>
              SWITCH
            </button>
            <button
              type="button"
              onClick={() => {
                setSwitching(false)
                setCode("")
                setError(null)
              }}
              className={button}
            >
              CANCEL
            </button>
          </div>
        </form>
      ) : null}
    </div>
  )
}

// The example pieces a new device starts with (convex/examples.ts), while
// there are any: the same REMOVE EXAMPLE PIECES as the closet's tips card,
// for after the tips are put away. A closet that's only example pieces is
// the demo, and can START THE DEMO OVER: back to the sample as it was
// published, whatever's been deleted, changed or made in it since
// (convex/sample.ts restartDemo).
function ExamplePiecesSection({ isOpen }: { isOpen: boolean }) {
  const mode = useDeviceQuery(api.examples.demoMode, isOpen ? {} : "skip")
  const removeExamples = useDeviceMutation(api.examples.removeExamplePieces)
  const restartDemo = useDeviceMutation(api.sample.restartDemo)
  const router = useRouter()
  const pathname = usePathname()
  const [confirming, setConfirming] = useState<"remove" | "restart" | null>(null)
  const [working, setWorking] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const count = mode?.examples ?? 0
  if (!count) return null
  const demo = mode?.own === 0

  async function run(work: () => Promise<unknown>) {
    setWorking(true)
    setError(null)
    try {
      await work()
      // An example piece's or outfit's own page has gone with it.
      if (pathname !== "/" && pathname !== "/outfits") router.push("/")
    } catch (caught) {
      if (!(caught instanceof ConvexError)) console.error(caught)
      setError(problemText(caught))
    } finally {
      setWorking(false)
      setConfirming(null)
    }
  }

  return (
    <div className="flex flex-col gap-2">
      <span className={settingName}>{demo ? "DEMO CLOSET" : "EXAMPLE PIECES"}</span>
      <p className={note}>
        {confirming === "remove"
          ? `Remove all ${count}, and the outfits made with them?`
          : confirming === "restart"
            ? "Put the demo back as it was? What you've deleted, changed or made in it is undone."
            : demo
              ? `${count} example pieces. Changes only touch this device's copy, and each kind goes when you add your own.`
              : `${count} left. Each kind goes when you add your own.`}
      </p>
      {confirming ? (
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => run(confirming === "remove" ? () => removeExamples() : () => restartDemo())}
            disabled={working}
            className={filledButton}
          >
            {working ? (confirming === "remove" ? "REMOVING…" : "STARTING OVER…") : confirming === "remove" ? "REMOVE" : "START OVER"}
          </button>
          <button type="button" onClick={() => setConfirming(null)} disabled={working} className={button}>
            {confirming === "remove" ? "KEEP THEM" : "KEEP IT"}
          </button>
        </div>
      ) : (
        <div className="flex flex-wrap gap-2">
          {demo && (
            <button type="button" onClick={() => setConfirming("restart")} className={button}>
              START THE DEMO OVER
            </button>
          )}
          <button type="button" onClick={() => setConfirming("remove")} className={button}>
            REMOVE EXAMPLE PIECES
          </button>
        </div>
      )}
      {error && (
        <p role="alert" className="sentence text-red-500">
          {error}
        </p>
      )}
    </div>
  )
}

// ACCOUNT: signing in with Google or Apple (contexts/account.ts), which puts
// this closet on an account that opens it anywhere. Not here at all while no
// service is on (convex/signInServices.ts).
function AccountSection({ isOpen }: { isOpen: boolean }) {
  const account = useAccount()
  // On an account, but signed out of it: opened here by its code.
  const other = useDeviceQuery(api.accounts.accountFor, isOpen && account === null && SERVICES.length > 0 ? {} : "skip")
  const removeAccount = useMutation(api.accounts.removeAccount)
  const signOut = useSignOut()
  const endSession = useEndSession()
  const [confirming, setConfirming] = useState<"out" | "remove" | null>(null)
  const [working, setWorking] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // Put away, it's back to how it starts.
  useEffect(() => {
    if (isOpen) return
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setConfirming(null)
    setError(null)
  }, [isOpen])

  if (SERVICES.length === 0 && !account) return null

  async function run(work: () => Promise<unknown>) {
    setWorking(true)
    setError(null)
    try {
      await work()
      setConfirming(null)
    } catch (caught) {
      console.error(caught)
      setError("That didn't work. Try again.")
    } finally {
      setWorking(false)
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-2">
        <span className={settingName}>ACCOUNT</span>
        <p className={note}>
          {confirming === "out"
            ? "Sign out? Your closet stays on your account, and this browser goes back to the demo."
            : confirming === "remove"
              ? "Remove your account? It's signed out everywhere and forgotten. Your closet stays here, on its recovery code alone."
              : account
                ? `Signed in with ${SERVICE_NAMES[account.service]}${account.label ? ` as ${account.label}` : ""}.`
                : other
                  ? `This closet's account is with ${SERVICE_NAMES[other.service]}${other.label ? ` (${other.label})` : ""}. Sign in to it to change the recovery code.`
                  : "Sign in to keep this closet on an account, and open it anywhere without its recovery code."}
        </p>
      </div>
      {!account ? (
        <SignInButtons className={button} />
      ) : confirming ? (
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() =>
              run(
                confirming === "out"
                  ? signOut
                  : async () => {
                      await removeAccount({})
                      await endSession()
                    }
              )
            }
            disabled={working}
            className={filledButton}
          >
            {confirming === "out" ? (working ? "SIGNING OUT…" : "SIGN OUT") : working ? "REMOVING…" : "REMOVE"}
          </button>
          <button type="button" onClick={() => setConfirming(null)} disabled={working} className={button}>
            CANCEL
          </button>
        </div>
      ) : (
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => setConfirming("out")} className={button}>
            SIGN OUT
          </button>
          <button type="button" onClick={() => setConfirming("remove")} className={button}>
            REMOVE ACCOUNT
          </button>
        </div>
      )}
      {error && (
        <p role="alert" className="sentence text-red-500">
          {error}
        </p>
      )}
    </div>
  )
}

// USE AI: the answer given when it was first asked (components/
// AiPermission.tsx), to change. What it sends is under it, so turning it on
// here says as much as being asked does.
function AiSection({ isOpen }: { isOpen: boolean }) {
  const ai = useDeviceQuery(api.aiChoice.mine, isOpen ? {} : "skip")
  const choose = useDeviceMutation(api.aiChoice.choose)
  // As it's just been switched, until the server's said so too.
  const [asked, setAsked] = useState<boolean | null>(null)
  const [failed, setFailed] = useState(false)
  if (!ai) return null
  const on = asked ?? ai.on ?? ai.demo

  async function change(next: boolean) {
    setAsked(next)
    setFailed(false)
    try {
      await choose({ on: next })
    } catch (error) {
      console.error(error)
      setFailed(true)
    } finally {
      setAsked(null)
    }
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between">
        <span id="ai-label" className={settingName}>
          USE AI
        </span>
        <SettingSwitch checked={on} onChange={change} labelledBy="ai-label" describedBy="ai-note" />
      </div>
      <p id="ai-note" className={note}>
        Names, describes and rates your clothes, reads size charts and tidies up photos. Sends their photos and details to Anthropic, and
        photos you enhance to Google. Off, the ratings it makes are hidden.
      </p>
      {failed && (
        <p role="alert" className="sentence text-red-500">
          That didn&apos;t save. Try again.
        </p>
      )}
    </div>
  )
}

// DELETE MY CLOSET (convex/closet.ts): everything, for good. It takes typing
// DELETE, since there's no undoing it. Not on the demo, which there's nothing
// of anyone's in.
function DeleteClosetSection({ isOpen }: { isOpen: boolean }) {
  const mode = useDeviceQuery(api.examples.demoMode, isOpen ? {} : "skip")
  const mine = useDeviceQuery(api.profiles.mine, isOpen ? {} : "skip")
  const account = useAccount()
  const deleteCloset = useDeleteCloset()
  const [open, setOpen] = useState(false)
  const [typed, setTyped] = useState("")
  const [working, setWorking] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // Put away, it's back to how it starts.
  useEffect(() => {
    if (isOpen) return
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setOpen(false)
    setTyped("")
    setError(null)
  }, [isOpen])

  if (!mode || (mode.own === 0 && !mine && !account)) return null

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="-mb-3 min-h-11 self-center px-4 text-[10px] tracking-widest text-red-600 underline-offset-4 hover:underline dark:text-red-400"
      >
        DELETE MY CLOSET
      </button>
    )
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault()
    setWorking(true)
    setError(null)
    try {
      // The page loads afresh once it's gone.
      await deleteCloset()
    } catch (caught) {
      if (!(caught instanceof ConvexError)) console.error(caught)
      setError(caught instanceof ConvexError && typeof caught.data === "string" ? `${caught.data}.` : "That didn't work. Nothing was deleted. Try again.")
      setWorking(false)
    }
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-3 rounded-xl border border-red-600/40 p-4 dark:border-red-400/40">
      <span className="text-xs tracking-widest text-red-600 dark:text-red-400">DELETE MY CLOSET</span>
      <p className={note}>
        This deletes everything: your pieces and their photos, outfits, calendar, selfies, measurements, size charts, profile, posts and account.
        It can&apos;t be undone, by you or by me. To keep a copy, save a backup first.
      </p>
      <label className="flex flex-col gap-2">
        <span className={note}>Type DELETE to go ahead</span>
        <input
          value={typed}
          onChange={(event) => setTyped(event.target.value)}
          autoCapitalize="characters"
          autoCorrect="off"
          autoComplete="off"
          spellCheck={false}
          className={field}
        />
      </label>
      {error && (
        <p role="alert" className="sentence text-red-500">
          {error}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <button
          type="submit"
          disabled={working || typed.trim().toUpperCase() !== "DELETE"}
          className="rounded-lg bg-red-600 px-4 py-2 text-xs tracking-widest text-white transition-opacity hover:opacity-85 disabled:opacity-40"
        >
          {working ? "DELETING…" : "DELETE EVERYTHING"}
        </button>
        <button type="button" onClick={() => setOpen(false)} disabled={working} className={button}>
          KEEP IT
        </button>
      </div>
    </form>
  )
}

// OPEN ON YOUR PHONE, on a computer only (components/PhoneQr.tsx).
function PhoneSection() {
  const onComputer = useOnComputer()
  if (!onComputer) return null
  return (
    <div className="flex items-center gap-4">
      <PhoneQr size={96} />
      <div className="flex flex-col gap-2">
        <span className={settingName}>OPEN ON YOUR PHONE</span>
        <p className={note}>Point your phone&apos;s camera at the code. It installs to a home screen like an app.</p>
      </div>
    </div>
  )
}

const keepingParts = [
  { key: "code", label: "RECOVERY CODE" },
  { key: "backup", label: "BACKUP" },
] as const
type KeepingPart = (typeof keepingParts)[number]["key"]

// The two ways to keep the closet, one at a time to keep SETTINGS short,
// with a switch between them: RECOVERY CODE, the key that opens this same
// closet anywhere, and BACKUP, a copy of it saved as a file
// (components/BackupControls.tsx). Both stay mounted, only hidden, so an
// export or restore that's under way carries on while the other's shown.
function KeepingSection({ isOpen }: { isOpen: boolean }) {
  const [part, setPart] = useState<KeepingPart>("code")
  const tabs = useRef<(HTMLButtonElement | null)[]>([])

  // The arrow keys move between the two, as in any set of tabs.
  function onKeyDown(event: React.KeyboardEvent, index: number) {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return
    event.preventDefault()
    const next = (index + (event.key === "ArrowRight" ? 1 : -1) + keepingParts.length) % keepingParts.length
    setPart(keepingParts[next].key)
    tabs.current[next]?.focus()
  }

  return (
    <div className="flex flex-col gap-4">
      <div
        role="tablist"
        aria-label="Keeping your closet"
        className="flex gap-0.5 rounded-lg border border-black/10 p-0.5 dark:border-white/10"
      >
        {keepingParts.map((tab, index) => {
          const chosen = tab.key === part
          return (
            <button
              key={tab.key}
              ref={(el) => {
                tabs.current[index] = el
              }}
              type="button"
              role="tab"
              id={`keeping-tab-${tab.key}`}
              aria-selected={chosen}
              aria-controls={`keeping-panel-${tab.key}`}
              tabIndex={chosen ? 0 : -1}
              onClick={() => setPart(tab.key)}
              onKeyDown={(e) => onKeyDown(e, index)}
              className={`flex-1 rounded-md py-2 text-[10px] tracking-widest transition-colors duration-200 ${
                chosen
                  ? "bg-black text-white dark:bg-neutral-200 dark:text-black"
                  : "text-black/50 hover:text-black dark:text-white/50 dark:hover:text-white"
              }`}
            >
              {tab.label}
            </button>
          )
        })}
      </div>
      <div role="tabpanel" id="keeping-panel-code" aria-labelledby="keeping-tab-code" hidden={part !== "code"}>
        <RecoveryCodeSection />
      </div>
      <div role="tabpanel" id="keeping-panel-backup" aria-labelledby="keeping-tab-backup" hidden={part !== "backup"}>
        {/* Asks the server when it was last backed up only once it's shown. */}
        <BackupControls open={isOpen && part === "backup"} />
      </div>
    </div>
  )
}

// An on/off switch, coloured as the app's others are (SwitchRow in
// app/page.tsx, EditSwitch on the piece page): on, black with a white knob
// in light mode and white with a dark one in dark mode, so the knob always
// stands out from the track. A size up from those, beside this modal's
// larger labels.
function SettingSwitch({
  checked,
  onChange,
  labelledBy,
  describedBy,
  disabled = false,
}: {
  checked: boolean
  onChange: (next: boolean) => void
  labelledBy: string
  describedBy?: string
  disabled?: boolean
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-labelledby={labelledBy}
      aria-describedby={describedBy}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`relative h-6 w-11 shrink-0 rounded-full transition-colors duration-200 disabled:cursor-not-allowed disabled:opacity-40 ${
        checked ? "bg-black dark:bg-white" : "bg-black/15 dark:bg-white/15"
      }`}
    >
      <span
        className={`absolute top-0.5 left-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform duration-200 dark:bg-neutral-900 ${
          checked ? "translate-x-5" : "translate-x-0"
        }`}
      />
    </button>
  )
}

function SettingsModal({
  isOpen,
  onClose,
}: {
  isOpen: boolean
  onClose: () => void
}) {
  const { darkMode, toggleDarkMode } = useTheme()
  const [typeHeadings, setTypeHeadings] = useTypeHeadings()
  const [tutorials, setTutorials] = useTutorials()
  const [, setTipsSeen] = useTipsSeen()

  return (
    <div
      aria-hidden={!isOpen}
      inert={!isOpen}
      onClick={onClose}
      className={`fixed inset-0 z-50 flex items-center justify-center bg-black/20 transition-opacity duration-200 ${
        isOpen ? "opacity-100" : "pointer-events-none opacity-0"
      }`}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby="settings-title"
        className={`no-scrollbar flex max-h-[calc(100dvh-2*max(1rem,env(safe-area-inset-top,0px)))] w-[380px] max-w-[calc(100vw-2rem)] flex-col gap-6 overflow-y-auto rounded-2xl border border-black/5 bg-white p-6 shadow-lg transition-all duration-200 ease-out dark:border-white/10 dark:bg-neutral-900 ${
          isOpen ? "scale-100 opacity-100" : "scale-95 opacity-0"
        }`}
      >
        <div className="flex items-center justify-between">
          <h2 id="settings-title" className="text-xs tracking-widest text-black dark:text-white">
            SETTINGS
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings"
            className="text-2xl leading-none text-black/50 transition-colors hover:text-black dark:text-white/50 dark:hover:text-white"
          >
            ×
          </button>
        </div>

        {/* On a phone, SIZING HELP is here: the bar along the bottom
            (components/PhoneNav.tsx) has no spot for it. Wider screens have it
            in the menu. */}
        <Link
          href="/sizing"
          onClick={onClose}
          className="group -my-1 flex min-h-11 items-center justify-between rounded-lg border border-black/10 px-4 transition-colors hover:border-black/30 sm:hidden dark:border-white/10 dark:hover:border-white/30"
        >
          <span className={settingName}>SIZING HELP</span>
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
            className="h-4 w-4 text-black/40 transition-transform group-hover:translate-x-0.5 dark:text-white/40"
          >
            <path d="m9 6 6 6-6 6" />
          </svg>
        </Link>

        <div className="flex items-center justify-between">
          {/* Light is the default, so the switch is for dark: off (left)
              is light. */}
          <span id="dark-mode-label" className={settingName}>
            DARK MODE
          </span>
          <SettingSwitch checked={darkMode} onChange={() => toggleDarkMode()} labelledBy="dark-mode-label" />
        </div>

        {/* The closet grouped by type (contexts/typeHeadings.ts). */}
        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between">
            <span id="type-headings-label" className={settingName}>
              TYPE HEADINGS
            </span>
            <SettingSwitch checked={typeHeadings} onChange={setTypeHeadings} labelledBy="type-headings-label" />
          </div>
          <p className={note}>
            Groups the closet by type, under a heading each, however it&apos;s sorted.
          </p>
        </div>

        {/* Outfits on the model instead of laid out flat. Not ready yet
            (convex/outfits.ts modelsOn), so it's here to say it's coming,
            and can't be switched. */}
        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between gap-3">
            <span className="flex flex-wrap items-center gap-2">
              <span id="models-label" className={settingName}>
                SWITCH TO MODELS
              </span>
              <span
                id="models-soon"
                className="rounded-full border border-black/15 px-2 py-0.5 text-[9px] tracking-widest text-black/50 dark:border-white/15 dark:text-white/50"
              >
                COMING SOON
              </span>
            </span>
            <SettingSwitch checked={false} onChange={() => {}} labelledBy="models-label" describedBy="models-soon" disabled />
          </div>
          <p className={note}>
            Shows each outfit on a model instead of its pieces laid out flat.
          </p>
        </div>

        {/* Each page's tips card (components/Tips.tsx). Switched back on,
            every page shows its card again. */}
        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between">
            <span id="tutorials-label" className={settingName}>
              TUTORIALS
            </span>
            <SettingSwitch
              checked={tutorials}
              onChange={(on) => {
                if (on) setTipsSeen("")
                setTutorials(on)
              }}
              labelledBy="tutorials-label"
            />
          </div>
          <p className={note}>
            A few tips on each page, until you put them away.
          </p>
        </div>

        <AiSection isOpen={isOpen} />

        <ExamplePiecesSection isOpen={isOpen} />

        <PhoneSection />

        <div className="border-t border-black/10 dark:border-white/10" />
        <AccountSection isOpen={isOpen} />
        <KeepingSection isOpen={isOpen} />
        <DeleteClosetSection isOpen={isOpen} />
        <PolicyLinks className="-my-2" onGo={onClose} />
      </div>
    </div>
  )
}

export { SettingsModal }
export default SettingsModal