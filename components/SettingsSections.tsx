"use client"

import { useEffect, useState } from "react"
import { useMutation } from "convex/react"
import { usePathname, useRouter } from "next/navigation"
import { ConvexError } from "convex/values"
import { problemText } from "@/components/problemText"
import { formatRecoveryCode, parseRecoveryCode, switchDevice, useDevice, useDeviceMutation, useDeviceQuery, useDeviceResult } from "@/contexts/device"
import { DAYS_KEPT } from "@/convex/daysKept"
import { SERVICE_NAMES } from "@/convex/signInServices"
import { SERVICES, serviceName, useAccount, useChangeKey, useEndSession, useSignOut, useDeleteCloset } from "@/contexts/account"
import { api } from "@/convex/_generated/api"
import { PhoneQr, useOnComputer } from "./PhoneQr"
import { SignInButtons } from "./SignInButtons"

// The settings themselves, each on its page of SETTINGS
// (components/SettingsModal.tsx). `data-setting` is what SEARCH SETTINGS
// finds one by (components/settingsSearch.ts).

// The looks of the app's other dialogs (DELETE OUTFIT, NEW COLLECTION, ADD
// SIZE CHART…), so SETTINGS reads as one of them: rounded buttons, the same
// field, a setting's name in the menus' size and its note under it.
export const button =
  "rounded-lg border border-black/10 px-4 py-2 text-xs tracking-widest text-black/70 transition-colors duration-200 hover:border-black/30 hover:text-black disabled:opacity-40 dark:border-white/10 dark:text-white/70 dark:hover:border-white/30 dark:hover:text-white"

const filledButton =
  "rounded-lg bg-black px-4 py-2 text-xs tracking-widest text-white transition-opacity hover:opacity-85 disabled:opacity-40 dark:bg-neutral-200 dark:text-black"

const field =
  "h-11 min-w-0 rounded-lg border border-black/15 bg-transparent px-3 text-black outline-none placeholder:text-black/30 focus:border-black/40 dark:border-white/15 dark:text-white dark:placeholder:text-white/30 dark:focus:border-white/40"

export const settingName = "text-xs tracking-widest text-black/80 dark:text-white/80"

export const note = "sentence text-black/60 dark:text-white/60"

// An on/off switch, coloured as the app's others are (SwitchRow in
// app/page.tsx, EditSwitch on the piece page): on, black with a white knob
// in light mode and white with a dark one in dark mode, so the knob always
// stands out from the track. A size up from those, beside SETTINGS' larger
// labels.
export function SettingSwitch({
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

// This browser's key, shown as a code (contexts/device.ts). Typed into any
// browser, it opens this same closet: that's how a cleared browser gets its
// closet back, and how two of your devices can share one.
//
// NEW CODE moves the closet to another (convex/accounts.ts changeKey), for
// when this one's got out: whatever else was using it loses the closet.
export function RecoveryCodeSection() {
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
    <div data-setting="RECOVERY CODE" className="flex flex-col gap-3">
      <h3 className={settingName}>RECOVERY CODE</h3>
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
export function ExamplePiecesSection({ isOpen }: { isOpen: boolean }) {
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
    <div data-setting="EXAMPLES" className="flex flex-col gap-2">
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

// The address it's signed in with, as it's written among the capitals.
function Address({ children }: { children: string }) {
  return <span className="as-typed text-[12px]">{children}</span>
}

// ACCOUNT: signing in with Google or Apple (contexts/account.ts), which puts
// this closet on an account that opens it anywhere; the account it's on, once
// it is; and the ways off it. While no service is on
// (convex/signInServices.ts), only what does the job instead.
export function AccountSection({ isOpen }: { isOpen: boolean }) {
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

  if (SERVICES.length === 0 && !account) {
    return <p className={note}>There&apos;s no signing in here yet. Your closet is kept by its recovery code, in Data &amp; Backup → Codes &amp; Backups.</p>
  }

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
        <span className={settingName}>{account ? `${serviceName(account.service)} ACCOUNT` : "SIGN IN"}</span>
        <p className={note}>
          {confirming === "out" ? (
            "Sign out? Your closet stays on your account, and this browser goes back to the demo."
          ) : confirming === "remove" ? (
            "Remove your account? It's signed out everywhere and forgotten. Your closet stays here, on its recovery code alone."
          ) : account ? (
            <>
              Signed in with {SERVICE_NAMES[account.service]}
              {account.label && (
                <>
                  {" "}
                  as <Address>{account.label}</Address>
                </>
              )}
              .
            </>
          ) : other ? (
            <>
              This closet&apos;s account is with {SERVICE_NAMES[other.service]}
              {other.label && (
                <>
                  {" "}
                  (<Address>{other.label}</Address>)
                </>
              )}
              . Sign in to it to change the recovery code.
            </>
          ) : (
            "Sign in to keep your closet on an account and open it on any device."
          )}
        </p>
      </div>
      {!account ? (
        <div data-setting="SIGN IN">
          <SignInButtons className={`${button} w-full`} />
        </div>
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
          <button type="button" data-setting="SIGN OUT" onClick={() => setConfirming("out")} className={button}>
            SIGN OUT
          </button>
          <button type="button" data-setting="REMOVE ACCOUNT" onClick={() => setConfirming("remove")} className={button}>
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
export function AiSection({ isOpen }: { isOpen: boolean }) {
  const ai = useDeviceQuery(api.aiChoice.mine, isOpen ? {} : "skip")
  const choose = useDeviceMutation(api.aiChoice.choose)
  // As it's just been switched, until the server's said so too.
  const [asked, setAsked] = useState<boolean | null>(null)
  const [failed, setFailed] = useState(false)
  const on = asked ?? ai?.on ?? ai?.demo ?? false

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
    <div className="flex flex-col gap-6">
      <div data-setting="USE AI" className="flex flex-col gap-2">
        <div className="flex items-center justify-between">
          <span id="ai-label" className={settingName}>
            USE AI
          </span>
          {/* Until it's known which way it is, only its place. */}
          <span className={`flex ${ai ? "" : "invisible"}`}>
            <SettingSwitch checked={on} onChange={change} labelledBy="ai-label" describedBy="ai-note" />
          </span>
        </div>
        <p id="ai-note" className={note}>
          Names, describes and rates your clothes, reads size charts and tidies up photos. Off, the ratings it makes are hidden.
        </p>
        {failed && (
          <p role="alert" className="sentence text-red-500">
            That didn&apos;t save. Try again.
          </p>
        )}
      </div>
      <div className="flex flex-col gap-2">
        <h3 className={settingName}>WHAT IT SENDS</h3>
        <ul className={`flex list-disc flex-col gap-1.5 pl-4 ${note}`}>
          <li>Photos and details of your clothes, and your size charts, to Anthropic</li>
          <li>Photos you enhance, as you took them, to Google</li>
        </ul>
        <p className={note}>Your selfies, measurements, prices and calendar are never sent.</p>
      </div>
    </div>
  )
}

// How the closet's kept, first thing in DATA & BACKUP: on an account, which is
// the way meant for everyone, or the way to put it on one. Codes and backups
// are a page further in (CODES & BACKUPS).
export function KeptSection({ isOpen }: { isOpen: boolean }) {
  const account = useAccount()
  // On an account, but signed out of it: opened here by its code.
  const other = useDeviceQuery(api.accounts.accountFor, isOpen && account === null && SERVICES.length > 0 ? {} : "skip")
  if (SERVICES.length === 0 && !account) return null
  const on = account ?? other
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-2">
        <h3 className={settingName}>{on ? "ON YOUR ACCOUNT" : "NOT ON AN ACCOUNT"}</h3>
        <p className={note}>
          {on ? (
            <>
              Your closet is on your {SERVICE_NAMES[on.service]} account
              {on.label && (
                <>
                  {" "}
                  (<Address>{on.label}</Address>)
                </>
              )}
              . {account ? "Sign in on any device to open it." : "You're signed out of it here."}
            </>
          ) : (
            "For now it only opens here, or with its recovery code. Sign in to keep it on an account and open it on any device."
          )}
        </p>
      </div>
      {account === null && other !== undefined && <SignInButtons className={`${button} w-full`} />}
    </div>
  )
}

// RECENTLY DELETED (convex/deleted.ts): pieces and outfits deleted in the last
// 30 days, to put back, or to be rid of now.
export function DeletedSection() {
  const { data: all, error } = useDeviceResult(api.deleted.list)
  const putBack = useDeviceMutation(api.deleted.putBack)
  const empty = useDeviceMutation(api.deleted.empty)
  // The one going back, or "all" for the lot being deleted.
  const [busy, setBusy] = useState<string | null>(null)
  const [confirming, setConfirming] = useState(false)
  const [said, setSaid] = useState<{ text: string; wrong: boolean } | null>(null)
  // When it was opened, for how long each has left.
  const [now] = useState(() => Date.now())

  async function run(what: string, work: () => Promise<unknown>, done: string) {
    setBusy(what)
    setSaid(null)
    try {
      await work()
      setSaid({ text: done, wrong: false })
    } catch (caught) {
      if (!(caught instanceof ConvexError)) console.error(caught)
      setSaid({ text: problemText(caught), wrong: true })
    } finally {
      setBusy(null)
      setConfirming(false)
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <p className={note}>
        {error
          ? "This couldn't be opened. Try again in a moment."
          : all?.length === 0
            ? `Nothing here. Pieces and outfits you delete are kept for ${DAYS_KEPT} days, to put back.`
            : `Kept for ${DAYS_KEPT} days after you delete them, then gone for good.`}
      </p>
      <p role="status" className={`sentence empty:hidden ${said?.wrong ? "text-red-500" : "text-black/60 dark:text-white/60"}`}>
        {said?.text}
      </p>
      {all && all.length > 0 && (
        <>
          <ul className="flex flex-col gap-3">
            {all.map(({ id, kind, name, pictureUrl, goesAt }) => {
              const days = Math.max(1, Math.ceil((goesAt - now) / (24 * 60 * 60 * 1000)))
              const called = name ?? kind
              return (
                <li key={id} className="flex items-center gap-3">
                  <span className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-black/[0.04] p-1 dark:bg-white/[0.06]">
                    {pictureUrl && <img src={pictureUrl} alt="" loading="lazy" className="max-h-full max-w-full object-contain" />}
                  </span>
                  <span className="flex min-w-0 flex-1 flex-col gap-1">
                    <span className="truncate text-xs tracking-wide text-black/85 dark:text-white/90">{called}</span>
                    <span className="text-[10px] tracking-widest whitespace-nowrap text-black/55 dark:text-white/55">
                      {name && kind === "OUTFIT" ? "OUTFIT · " : ""}
                      {days} {days === 1 ? "DAY" : "DAYS"}
                    </span>
                  </span>
                  <button
                    type="button"
                    disabled={busy !== null}
                    onClick={() => run(id, () => putBack({ kind, id }), `${called} is back.`)}
                    aria-label={`Put back ${called}`}
                    className={`${button} shrink-0 px-3`}
                  >
                    {busy === id ? "PUTTING…" : "PUT BACK"}
                  </button>
                </li>
              )
            })}
          </ul>
          {confirming ? (
            <div className="flex flex-col gap-3 rounded-xl border border-red-600/40 p-4 dark:border-red-400/40">
              <p className={note}>Delete {all.length === 1 ? "it" : `all ${all.length}`} for good, photos and all? This can&apos;t be undone.</p>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={busy !== null}
                  onClick={() => run("all", () => empty(), "All gone.")}
                  className="rounded-lg bg-red-600 px-4 py-2 text-xs tracking-widest text-white transition-opacity hover:opacity-85 disabled:opacity-40"
                >
                  {busy === "all" ? "DELETING…" : "DELETE"}
                </button>
                <button type="button" disabled={busy !== null} onClick={() => setConfirming(false)} className={button}>
                  KEEP {all.length === 1 ? "IT" : "THEM"}
                </button>
              </div>
            </div>
          ) : (
            <button
              type="button"
              disabled={busy !== null}
              onClick={() => setConfirming(true)}
              className="-my-2 min-h-11 self-center px-4 text-[10px] tracking-widest text-red-600 underline-offset-4 hover:underline disabled:opacity-40 dark:text-red-400"
            >
              DELETE {all.length === 1 ? "IT" : "ALL"} NOW
            </button>
          )}
        </>
      )}
    </div>
  )
}

// DELETE MY CLOSET (convex/closet.ts): everything, for good. It takes typing
// DELETE, since there's no undoing it. Not on the demo, which there's nothing
// of anyone's in.
export function DeleteClosetSection({ isOpen }: { isOpen: boolean }) {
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
        data-setting="DELETE MY CLOSET"
        onClick={() => setOpen(true)}
        className="-my-3 min-h-11 self-center px-4 text-[10px] tracking-widest text-red-600 underline-offset-4 hover:underline dark:text-red-400"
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
export function PhoneSection() {
  const onComputer = useOnComputer()
  if (!onComputer) return null
  return (
    <div data-setting="OPEN ON YOUR PHONE" className="flex items-center gap-4">
      <PhoneQr size={96} />
      <div className="flex flex-col gap-2">
        <span className={settingName}>OPEN ON YOUR PHONE</span>
        <p className={note}>Point your phone&apos;s camera at the code. It installs to a home screen like an app.</p>
      </div>
    </div>
  )
}
