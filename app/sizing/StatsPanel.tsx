import { useState } from "react"
import { useDeviceMutation } from "@/contexts/device"
import { fadeWhenMoreBelow } from "@/components/EdgeFade"
import { HelpNote } from "@/components/HelpNote"
import { api } from "@/convex/_generated/api"
import type { Doc } from "@/convex/_generated/dataModel"
import { FIT_OPTIONS, type TapeKey, TAPE_FIELDS, IN_TO_CM, splitFeetInches, trim, INPUT_CLASS, FIELD_CLASS, type NumericField, lengthField, weightField, parseLength, parseWeight, round1, round2 } from "./shared"

// The stats form. There is exactly ONE of these in the tree: on a laptop it is
// the sidebar, on a phone the same element becomes a bottom sheet (see the
// wrapper in SizingPage). That is deliberate and it is what makes the whole
// draft problem go away — a single instance cannot hold stale values, cannot
// disagree with a second copy, and cannot lose what you typed when the window
// is resized, because it never unmounts.
//
// Draft and saved are kept apart: everything below is the draft, and the
// recommendation on the right is computed from the saved profile only. Nothing
// here reaches a chart until ENTER STATS succeeds.
export function StatsPanel({
  initialProfile,
  imperial,
  onUnitsChange,
  onSaved,
  onDirtyChange,
}: {
  initialProfile: Doc<"bodyProfile"> | null
  imperial: boolean
  onUnitsChange: (units: "IMPERIAL" | "METRIC") => void
  /** Called once a save lands — the phone's sheet closes itself on it. */
  onSaved?: () => void
  /** Reports whether the draft differs from what's saved. */
  onDirtyChange?: (dirty: boolean) => void
}) {
  const saveProfile = useDeviceMutation(api.sizing.saveBodyProfile)

  const startsImperial = initialProfile?.units !== "METRIC"

  const [height, setHeight] = useState(() => {
    const cm = typeof initialProfile?.heightCm === "number" ? initialProfile.heightCm : null
    const parts = cm === null ? null : splitFeetInches(cm)
    return {
      feet: parts ? String(parts.feet) : "",
      inches: parts ? String(parts.inches) : "",
      cmText: cm === null ? "" : trim(cm),
      cm,
    }
  })
  const [weight, setWeight] = useState(() => weightField(initialProfile?.weightKg, startsImperial))
  const [sex, setSex] = useState(initialProfile?.sex ?? "")
  const [fitPreference, setFitPreference] = useState(
    initialProfile?.fitPreference ?? "TRUE_TO_SIZE"
  )
  const [tape, setTape] = useState<Record<TapeKey, NumericField>>(() => {
    const next = {} as Record<TapeKey, NumericField>
    for (const field of TAPE_FIELDS) {
      next[field.key] = lengthField(initialProfile?.[field.key], startsImperial)
    }
    return next
  })
  // Open when there is something in it, so a saved measurement is never
  // hidden behind a collapsed header.
  const [showTape, setShowTape] = useState(() =>
    TAPE_FIELDS.some((field) => typeof initialProfile?.[field.key] === "number")
  )
  const [saveState, setSaveState] = useState<"IDLE" | "SAVING" | "SAVED" | "ERROR">("IDLE")
  const [errorMessage, setErrorMessage] = useState<string | null>(null)

  // Any edit invalidates both the "CHARTS UPDATED" label and any error left
  // over from a failed attempt, and tells the page the draft has diverged.
  function touched() {
    setSaveState("IDLE")
    setErrorMessage(null)
    onDirtyChange?.(true)
  }

  function setHeightFromImperial(feet: string, inches: string) {
    touched()
    const f = Number(feet)
    const i = Number(inches || "0")
    const cm =
      feet.trim() && Number.isFinite(f) && Number.isFinite(i) ? (f * 12 + i) * IN_TO_CM : null
    setHeight({ feet, inches, cmText: cm === null ? "" : trim(cm), cm })
  }

  function setHeightFromMetric(cmText: string) {
    touched()
    const cm = parseLength(cmText, false)
    const parts = cm === null ? null : splitFeetInches(cm)
    setHeight({
      feet: parts ? String(parts.feet) : "",
      inches: parts ? String(parts.inches) : "",
      cmText,
      cm,
    })
  }

  function setWeightText(text: string) {
    touched()
    setWeight({ text, value: parseWeight(text, imperial) })
  }

  function setTapeText(key: TapeKey, text: string) {
    touched()
    setTape((prev) => ({ ...prev, [key]: { text, value: parseLength(text, imperial) } }))
  }

  function editSex(value: string) {
    touched()
    setSex(value)
  }

  function editFitPreference(value: string) {
    touched()
    setFitPreference(value)
  }

  // Re-derives every displayed string from the stored numbers. Nothing is
  // converted from text here, which is the whole point: see NumericField.
  function switchUnits(toImperial: boolean) {
    if (toImperial === imperial) return
    setHeight((prev) => ({ ...prev }))
    setWeight((prev) => weightField(prev.value, toImperial))
    setTape((prev) => {
      const next = {} as Record<TapeKey, NumericField>
      for (const field of TAPE_FIELDS) next[field.key] = lengthField(prev[field.key].value, toImperial)
      return next
    })
    setSaveState("IDLE")
    setErrorMessage(null)
    onUnitsChange(toImperial ? "IMPERIAL" : "METRIC")
  }

  async function handleSave() {
    setSaveState("SAVING")
    setErrorMessage(null)

    const tapeArgs: Partial<Record<TapeKey, number | null>> = {}
    for (const field of TAPE_FIELDS) {
      // null, not undefined: clearing a box has to clear the stored figure,
      // and the mutation treats an absent field as "leave it alone".
      tapeArgs[field.key] = round1(tape[field.key].value)
    }

    try {
      await saveProfile({
        heightCm: round1(height.cm),
        weightKg: round2(weight.value),
        sex: sex || null,
        units: imperial ? "IMPERIAL" : "METRIC",
        fitPreference,
        ...tapeArgs,
      })
      setSaveState("SAVED")
      onDirtyChange?.(false)
      onSaved?.()
    } catch (error) {
      // The sheet stays open and the draft stays put. Closing it on a failure
      // would hide the one thing that needs acting on, and the previous
      // version did something worse than that: with no catch at all the
      // button sat disabled on "UPDATING..." for good.
      setSaveState("ERROR")
      setErrorMessage(
        error instanceof Error && error.message
          ? error.message
          : "Couldn't save your stats. Check your connection and try again."
      )
    }
  }
  const unitSuffix = imperial ? "IN" : "CM"

  return (
    // Its title and its button stay put as the rest scrolls between them.
    <div className="flex min-h-0 flex-col lg:rounded-lg lg:border lg:border-black/10 dark:lg:border-white/10">
      <div className="flex shrink-0 items-center justify-between px-5 pt-5 pb-3">
        <h2 className="text-xs tracking-widest">YOUR STATS</h2>
        <div className="flex overflow-hidden rounded-md border border-black/10 dark:border-white/10">
          {[
            { imperial: true, label: "IN / LB" },
            { imperial: false, label: "CM / KG" },
          ].map((option) => (
            <button
              key={option.label}
              onClick={() => switchUnits(option.imperial)}
              className={`px-2 py-1 text-[10px] tracking-widest transition-colors duration-200 ${
                imperial === option.imperial
                  ? "bg-black text-white dark:bg-neutral-200 dark:text-black"
                  : "text-black/50 hover:text-black dark:text-white/50 dark:hover:text-white"
              }`}
            >
              {option.label}
            </button>
          ))}
        </div>
      </div>

      <div ref={fadeWhenMoreBelow} className="fade-more no-scrollbar min-h-0 overflow-y-auto overscroll-contain px-5 pt-2 pb-2">
      <div className="flex flex-col gap-4">
        <label className={FIELD_CLASS}>
          HEIGHT
          {imperial ? (
            <div className="flex items-center gap-2">
              <input
                inputMode="decimal"
                value={height.feet}
                onChange={(e) => setHeightFromImperial(e.target.value, height.inches)}
                placeholder="5"
                className={`w-full ${INPUT_CLASS}`}
              />
              <span className="text-black/40 dark:text-white/40">ft</span>
              <input
                inputMode="decimal"
                value={height.inches}
                onChange={(e) => setHeightFromImperial(height.feet, e.target.value)}
                placeholder="10"
                className={`w-full ${INPUT_CLASS}`}
              />
              <span className="text-black/40 dark:text-white/40">in</span>
            </div>
          ) : (
            <input
              inputMode="decimal"
              value={height.cmText}
              onChange={(e) => setHeightFromMetric(e.target.value)}
              placeholder="178"
              className={INPUT_CLASS}
            />
          )}
        </label>

        <label className={FIELD_CLASS}>
          WEIGHT ({imperial ? "LB" : "KG"})
          <input
            inputMode="decimal"
            value={weight.text}
            onChange={(e) => setWeightText(e.target.value)}
            placeholder={imperial ? "165" : "75"}
            className={INPUT_CLASS}
          />
        </label>

        <div className={FIELD_CLASS}>
          SIZE RUN
          <div className="flex gap-2">
            {[
              { value: "MALE", label: "MEN'S" },
              { value: "FEMALE", label: "WOMEN'S" },
            ].map((option) => (
              <button
                key={option.value}
                onClick={() => editSex(option.value)}
                className={`flex-1 rounded-md border py-2 text-[10px] tracking-widest transition-colors duration-200 ${
                  sex === option.value
                    ? "border-black bg-black text-white dark:border-neutral-200 dark:bg-neutral-200 dark:text-black"
                    : "border-black/10 text-black/60 hover:text-black dark:border-white/10 dark:text-white/60 dark:hover:text-white"
                }`}
              >
                {option.label}
              </button>
            ))}
          </div>
        </div>

        <div className={FIELD_CLASS}>
          HOW YOU LIKE IT
          <div className="flex gap-2">
            {FIT_OPTIONS.map((option) => (
              <button
                key={option.value}
                onClick={() => editFitPreference(option.value)}
                className={`flex-1 rounded-md border px-1 py-2 text-[10px] leading-tight tracking-widest transition-colors duration-200 ${
                  fitPreference === option.value
                    ? "border-black bg-black text-white dark:border-neutral-200 dark:bg-neutral-200 dark:text-black"
                    : "border-black/10 text-black/60 hover:text-black dark:border-white/10 dark:text-white/60 dark:hover:text-white"
                }`}
              >
                {option.label}
              </button>
            ))}
          </div>
        </div>

        {/* Optional, and framed as an upgrade rather than a requirement.
            Height and weight are enough to get an answer; a tape measurement
            is what turns that answer from an estimate into a fact. */}
        <div className="border-t border-black/10 pt-4 dark:border-white/10">
          <button
            onClick={() => setShowTape((prev) => !prev)}
            className="flex w-full items-center justify-between text-[10px] tracking-widest text-black/60 transition-colors duration-200 hover:text-black dark:text-white/60 dark:hover:text-white"
          >
            <span>TAPE MEASUREMENTS (OPTIONAL)</span>
            <span>{showTape ? "−" : "+"}</span>
          </button>

          {/* grid-template-rows 0fr → 1fr, the same collapse animation the
              closet's TYPE row uses, because height:auto can't be
              transitioned. */}
          <div
            className="grid transition-all duration-300 ease-out"
            style={{ gridTemplateRows: showTape ? "1fr" : "0fr" }}
          >
            <div className="overflow-hidden">
              <HelpNote id="tape" className="pt-4">
                Anything you fill in here replaces the estimate made from your
                height and weight.
              </HelpNote>
              <div className="flex flex-col gap-3 pt-3">
                {TAPE_FIELDS.map((field) => (
                  <label key={field.key} className={FIELD_CLASS}>
                    {field.label} ({unitSuffix})
                    <input
                      inputMode="decimal"
                      value={tape[field.key].text}
                      onChange={(e) => setTapeText(field.key, e.target.value)}
                      placeholder={field.hint}
                      className={`${INPUT_CLASS} placeholder:text-[10px] placeholder:tracking-normal`}
                    />
                  </label>
                ))}
              </div>
            </div>
          </div>
        </div>

      </div>
      </div>

      <div className="flex shrink-0 flex-col gap-4 px-5 pt-2 pb-[max(1.25rem,env(safe-area-inset-bottom,0px))] lg:pb-5">
        {/* The only commit on this page. Nothing in this panel is written
            until it's pressed — not the measurements, not the fit preference —
            and pressing it is what moves every chart, because a chart's
            recommendation is derived from the stored profile on read rather
            than saved alongside the chart. The finished label says the charts
            updated rather than "SAVED", because that's the part worth
            knowing. */}
        <button
          onClick={handleSave}
          disabled={saveState === "SAVING"}
          className="rounded-md bg-black py-2 text-[10px] tracking-widest text-white transition-opacity duration-200 disabled:opacity-50 dark:bg-neutral-200 dark:text-black"
        >
          {saveState === "SAVING"
            ? "UPDATING..."
            : saveState === "SAVED"
              ? "CHARTS UPDATED"
              : "ENTER STATS"}
        </button>

        {saveState === "ERROR" && errorMessage && (
          <p
            role="alert"
            className="sentence text-red-500 dark:text-red-400"
          >
            {errorMessage}
          </p>
        )}
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------------
// One chart
// ---------------------------------------------------------------------------
