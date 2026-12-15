"use client"

import { useRef, useState } from "react"
import { useTheme } from "@/contexts/ThemeContext"
import { useTypeHeadings } from "@/contexts/typeHeadings"
import { formatRecoveryCode, parseRecoveryCode, switchDevice, useDevice, useDeviceMutation, useDeviceQuery } from "@/contexts/device"
import { api } from "@/convex/_generated/api"
import { useTipsSeen, useTutorials } from "./Tips"
import { BackupControls } from "./BackupControls"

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
function RecoveryCodeSection() {
  const device = useDevice()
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

  function switchToCode(event: React.FormEvent) {
    event.preventDefault()
    const key = parseRecoveryCode(code)
    if (!key) return setError("THAT ISN'T A RECOVERY CODE")
    if (key === device) return setError("THAT'S THIS DEVICE'S CODE ALREADY")
    try {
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
        {!switching && (
          <button type="button" onClick={() => setSwitching(true)} className={button}>
            USE ANOTHER CODE
          </button>
        )}
      </div>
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
            IF YOU&apos;LL WANT IT BACK.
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
// for after the tips are put away.
function ExamplePiecesSection({ isOpen }: { isOpen: boolean }) {
  const count = useDeviceQuery(api.examples.exampleCount, isOpen ? {} : "skip")
  const removeExamples = useDeviceMutation(api.examples.removeExamplePieces)
  const [confirming, setConfirming] = useState(false)
  const [removing, setRemoving] = useState(false)
  if (!count) return null

  async function remove() {
    setRemoving(true)
    try {
      await removeExamples()
    } finally {
      setRemoving(false)
      setConfirming(false)
    }
  }

  return (
    <div className="flex flex-col gap-2">
      <span className={settingName}>EXAMPLE PIECES</span>
      <p className={note}>
        {confirming
          ? `REMOVE ALL ${count}, AND THE OUTFITS MADE WITH THEM?`
          : `${count} LEFT. EACH KIND GOES WHEN YOU ADD YOUR OWN.`}
      </p>
      {confirming ? (
        <div className="flex gap-2">
          <button type="button" onClick={remove} disabled={removing} className={filledButton}>
            {removing ? "REMOVING…" : "REMOVE"}
          </button>
          <button type="button" onClick={() => setConfirming(false)} className={button}>
            KEEP THEM
          </button>
        </div>
      ) : (
        <button type="button" onClick={() => setConfirming(true)} className={`${button} self-start`}>
          REMOVE EXAMPLE PIECES
        </button>
      )}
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

        <div className="flex items-center justify-between">
          {/* Dark is the default, so the switch is for light: off (left)
              is dark. */}
          <span id="light-mode-label" className={settingName}>
            LIGHT MODE
          </span>
          <SettingSwitch checked={!darkMode} onChange={() => toggleDarkMode()} labelledBy="light-mode-label" />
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

        <div className="border-t border-black/10 dark:border-white/10" />
        <KeepingSection isOpen={isOpen} />
      </div>
    </div>
  )
}

export { SettingsModal }
export default SettingsModal