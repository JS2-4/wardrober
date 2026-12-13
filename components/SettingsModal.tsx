"use client"

import { useState } from "react"
import { useTheme } from "@/contexts/ThemeContext"
import { useTypeHeadings } from "@/contexts/typeHeadings"
import { formatRecoveryCode, parseRecoveryCode, switchDevice, useDevice, useDeviceMutation, useDeviceQuery } from "@/contexts/device"
import { api } from "@/convex/_generated/api"
import { useTipsSeen, useTutorials } from "./Tips"

const smallButton =
  "self-start text-[10px] tracking-widest text-black/60 underline-offset-4 transition-colors duration-200 hover:text-black hover:underline disabled:opacity-40 dark:text-white/60 dark:hover:text-white"

const field =
  "min-w-0 flex-1 border border-black/10 bg-white px-2 py-2 text-sm dark:border-white/10 dark:bg-neutral-900 dark:text-white"

const filledButton =
  "bg-black px-3 py-2 text-[10px] tracking-widest text-white disabled:opacity-40 dark:bg-neutral-200 dark:text-black"

// This browser's key, shown as a code (contexts/device.ts). Typed into any
// browser, it opens this same closet: that's how a cleared browser gets its
// closet back, and how two of your devices can share one.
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
      <span className="text-sm tracking-widest text-black/70 dark:text-white/70">RECOVERY CODE</span>
      <p className="text-[10px] leading-relaxed tracking-widest text-black/40 dark:text-white/40">
        OPENS THIS CLOSET IN ANY BROWSER, AND BRINGS IT BACK IF THIS ONE&apos;S DATA IS CLEARED.
        KEEP IT PRIVATE: IT&apos;S THE KEY TO YOUR CLOSET.
      </p>
      <div className="flex items-center gap-4">
        {shown ? (
          <code className="select-all font-mono text-xs tracking-wider text-black dark:text-white">
            {formatted}
          </code>
        ) : (
          <button type="button" onClick={() => setShown(true)} className={smallButton}>
            SHOW
          </button>
        )}
        <button type="button" onClick={copy} className={smallButton}>
          {copied ? "COPIED" : "COPY"}
        </button>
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
            className={`${field} font-mono text-xs`}
            autoFocus
          />
          <p className="text-[10px] leading-relaxed tracking-widest text-black/40 dark:text-white/40">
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
              className="border border-black/10 px-3 py-2 text-[10px] tracking-widest dark:border-white/10"
            >
              CANCEL
            </button>
          </div>
        </form>
      ) : (
        <button type="button" onClick={() => setSwitching(true)} className={smallButton}>
          USE ANOTHER CODE
        </button>
      )}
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
      <span className="text-sm tracking-widest text-black/70 dark:text-white/70">EXAMPLE PIECES</span>
      <p className="text-[10px] leading-relaxed tracking-widest text-black/40 dark:text-white/40">
        {confirming
          ? `REMOVE ALL ${count}, AND THE OUTFITS MADE WITH THEM?`
          : `${count} LEFT. EACH KIND GOES WHEN YOU ADD YOUR OWN.`}
      </p>
      {confirming ? (
        <div className="flex gap-4">
          <button type="button" onClick={remove} disabled={removing} className="text-[10px] tracking-widest text-red-500 disabled:opacity-50">
            {removing ? "REMOVING…" : "REMOVE"}
          </button>
          <button type="button" onClick={() => setConfirming(false)} className={smallButton}>
            KEEP THEM
          </button>
        </div>
      ) : (
        <button type="button" onClick={() => setConfirming(true)} className={smallButton}>
          REMOVE EXAMPLE PIECES
        </button>
      )}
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
        className={`flex max-h-[calc(100dvh-2rem)] w-[360px] max-w-[calc(100vw-2rem)] flex-col gap-6 overflow-y-auto bg-white p-8 shadow-lg transition-all duration-200 ease-out dark:bg-neutral-900 ${
          isOpen ? "scale-100 opacity-100" : "scale-95 opacity-0"
        }`}
      >
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-medium tracking-widest text-black dark:text-white">
            SETTINGS
          </h2>
          <button
            onClick={onClose}
            aria-label="Close settings"
            className="text-2xl leading-none text-black dark:text-white"
          >
            ×
          </button>
        </div>

        <div className="flex items-center justify-between">
          {/* Dark is the default, so the switch is for light: off (left)
              is dark. */}
          <span id="light-mode-label" className="text-sm tracking-widest text-black/70 dark:text-white/70">
            LIGHT MODE
          </span>
          <SettingSwitch checked={!darkMode} onChange={() => toggleDarkMode()} labelledBy="light-mode-label" />
        </div>

        {/* The closet grouped by type (contexts/typeHeadings.ts). */}
        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between">
            <span id="type-headings-label" className="text-sm tracking-widest text-black/70 dark:text-white/70">
              TYPE HEADINGS
            </span>
            <SettingSwitch checked={typeHeadings} onChange={setTypeHeadings} labelledBy="type-headings-label" />
          </div>
          <p className="text-[10px] leading-relaxed tracking-widest text-black/40 dark:text-white/40">
            GROUPS THE CLOSET BY TYPE, UNDER A HEADING EACH, HOWEVER IT&apos;S SORTED.
          </p>
        </div>

        {/* Outfits on the model instead of laid out flat. Not ready yet
            (convex/outfits.ts modelsOn), so it's here to say it's coming,
            and can't be switched. */}
        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between gap-3">
            <span className="flex flex-wrap items-center gap-2">
              <span id="models-label" className="text-sm tracking-widest text-black/70 dark:text-white/70">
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
          <p className="text-[10px] leading-relaxed tracking-widest text-black/40 dark:text-white/40">
            SHOWS EACH OUTFIT ON A MODEL INSTEAD OF ITS PIECES LAID OUT FLAT.
          </p>
        </div>

        {/* Each page's tips card (components/Tips.tsx). Switched back on,
            every page shows its card again. */}
        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between">
            <span id="tutorials-label" className="text-sm tracking-widest text-black/70 dark:text-white/70">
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
          <p className="text-[10px] leading-relaxed tracking-widest text-black/40 dark:text-white/40">
            A FEW TIPS ON EACH PAGE, UNTIL YOU PUT THEM AWAY.
          </p>
        </div>

        <ExamplePiecesSection isOpen={isOpen} />

        <div className="border-t border-black/10 dark:border-white/10" />
        <RecoveryCodeSection />
      </div>
    </div>
  )
}

export { SettingsModal }
export default SettingsModal