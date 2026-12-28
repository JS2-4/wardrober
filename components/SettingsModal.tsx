"use client"

import { useEffect, useRef, useState } from "react"
import { useMutation } from "convex/react"
import Link from "next/link"
import { usePathname, useRouter } from "next/navigation"
import { ConvexError } from "convex/values"
import { useTheme } from "@/contexts/ThemeContext"
import { useTypeHeadings } from "@/contexts/typeHeadings"
import { formatRecoveryCode, parseRecoveryCode, switchDevice, useDevice, useDeviceMutation, useDeviceQuery } from "@/contexts/device"
import { SERVICES, serviceName, useAccount, useChangeKey, useEndSession, useSignOut } from "@/contexts/account"
import { api } from "@/convex/_generated/api"
import { useTipsSeen, useTutorials } from "./Tips"
import { BackupControls } from "./BackupControls"
import { PhoneQr, useOnComputer } from "./PhoneQr"
import { SignInButtons } from "./SignInButtons"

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

const note = "text-[10px] leading-relaxed tracking-widest text-black/50 dark:text-white/50"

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
      setError(caught instanceof ConvexError && typeof caught.data === "string" ? caught.data.toUpperCase() : "THAT DIDN'T WORK. TRY AGAIN")
    }
  }

  async function switchToCode(event: React.FormEvent) {
    event.preventDefault()
    const key = parseRecoveryCode(code)
    if (!key) return setError("THAT ISN'T A RECOVERY CODE")
    if (key === device) return setError("THAT'S THIS DEVICE'S CODE ALREADY")
    try {
      // Signed in, this browser would only be taken back to the account's.
      if (account) await endSession()
      switchDevice(key)
    } catch {
      return setError("THIS BROWSER WON'T KEEP IT. TRY OUTSIDE PRIVATE BROWSING")
    }
    // A full reload onto the closet's front page, so nothing on screen (or
    // held in memory, like uploads in progress) carries over from the
    // previous closet.
    window.location.assign(window.location.origin)
  }

  return (
    <div className="flex flex-col gap-3">
      <p className={note}>
        OPENS THIS CLOSET IN ANY BROWSER, AND BRINGS IT BACK IF THIS ONE&apos;S DATA IS CLEARED.
        KEEP IT PRIVATE: IT&apos;S THE KEY TO YOUR CLOSET.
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
          THIS IS THE NEW ONE. THE OLD CODE OPENS NOTHING NOW. KEEP THIS SOMEWHERE SAFE.
        </p>
      )}
      {(renewing === "asking" || renewing === "working") && (
        <div className="flex flex-col gap-2">
          <p className={note}>
            CHANGE THE CODE? FOR WHEN SOMEONE ELSE MAY HAVE IT. THE OLD ONE STOPS WORKING, AND ANY OTHER DEVICE USING IT
            LOSES THIS CLOSET{account ? ", OR IS SIGNED OUT," : ""} UNTIL IT&apos;S OPENED THERE AGAIN.
          </p>
          {error && (
            <p role="alert" className="text-[10px] tracking-widest text-red-500">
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
            THIS BROWSER WILL SHOW THAT CODE&apos;S CLOSET INSTEAD. COPY THIS ONE&apos;S CODE FIRST
            IF YOU&apos;LL WANT IT BACK.{account ? " YOU'LL BE SIGNED OUT HERE." : ""}
          </p>
          {error && (
            <p role="alert" className="text-[10px] tracking-widest text-red-500">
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
      setError(caught instanceof ConvexError && typeof caught.data === "string" ? caught.data.toUpperCase() : "THAT DIDN'T WORK. TRY AGAIN")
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
          ? `REMOVE ALL ${count}, AND THE OUTFITS MADE WITH THEM?`
          : confirming === "restart"
            ? "PUT THE DEMO BACK AS IT WAS? WHAT YOU'VE DELETED, CHANGED OR MADE IN IT IS UNDONE."
            : demo
              ? `${count} EXAMPLE PIECES. CHANGES ONLY TOUCH THIS DEVICE'S COPY, AND EACH KIND GOES WHEN YOU ADD YOUR OWN.`
              : `${count} LEFT. EACH KIND GOES WHEN YOU ADD YOUR OWN.`}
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
        <p role="alert" className="text-[10px] tracking-widest text-red-500">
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
      setError("THAT DIDN'T WORK. TRY AGAIN")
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
            ? "SIGN OUT? YOUR CLOSET STAYS ON YOUR ACCOUNT, AND THIS BROWSER GOES BACK TO THE DEMO."
            : confirming === "remove"
              ? "REMOVE YOUR ACCOUNT? IT'S SIGNED OUT EVERYWHERE AND FORGOTTEN. YOUR CLOSET STAYS HERE, ON ITS RECOVERY CODE ALONE."
              : account
                ? `SIGNED IN WITH ${serviceName(account.service)}${account.label ? ` AS ${account.label}` : ""}.`
                : other
                  ? `THIS CLOSET IS ON A ${serviceName(other.service)} ACCOUNT${other.label ? ` (${other.label})` : ""}. SIGN IN TO IT TO CHANGE THE RECOVERY CODE.`
                  : "SIGN IN TO KEEP THIS CLOSET ON AN ACCOUNT, AND OPEN IT ANYWHERE WITHOUT ITS RECOVERY CODE."}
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
        <p role="alert" className="text-[10px] tracking-widest text-red-500">
          {error}
        </p>
      )}
    </div>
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
        <p className={note}>POINT YOUR PHONE&apos;S CAMERA AT THE CODE. IT INSTALLS TO A HOME SCREEN LIKE AN APP.</p>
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
        className={`no-scrollbar flex max-h-[calc(100dvh-2rem)] w-[380px] max-w-[calc(100vw-2rem)] flex-col gap-6 overflow-y-auto rounded-2xl border border-black/5 bg-white p-6 shadow-lg transition-all duration-200 ease-out dark:border-white/10 dark:bg-neutral-900 ${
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
            GROUPS THE CLOSET BY TYPE, UNDER A HEADING EACH, HOWEVER IT&apos;S SORTED.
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
            SHOWS EACH OUTFIT ON A MODEL INSTEAD OF ITS PIECES LAID OUT FLAT.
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
            A FEW TIPS ON EACH PAGE, UNTIL YOU PUT THEM AWAY.
          </p>
        </div>

        <ExamplePiecesSection isOpen={isOpen} />

        <PhoneSection />

        <div className="border-t border-black/10 dark:border-white/10" />
        <AccountSection isOpen={isOpen} />
        <KeepingSection isOpen={isOpen} />
        <Link
          href="/privacy"
          onClick={onClose}
          className="-my-2 self-center py-2 text-[10px] tracking-widest text-black/40 underline-offset-4 transition-colors hover:text-black hover:underline dark:text-white/40 dark:hover:text-white"
        >
          PRIVACY
        </Link>
      </div>
    </div>
  )
}

export { SettingsModal }
export default SettingsModal