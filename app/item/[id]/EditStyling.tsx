import { useState } from "react"
import { api } from "@/convex/_generated/api"
import type { Id } from "@/convex/_generated/dataModel"
import type { WhenKey, WhenToApply } from "@/convex/scentWhen"
import { useDeviceMutation } from "@/contexts/device"
import { HelpNote } from "@/components/HelpNote"
import { Foot } from "@/components/MenuFoot"
import { Sheet } from "@/components/Sheet"
import { problemText } from "@/components/problemText"
import { WHEN_TO_APPLY_CATEGORIES } from "./fragrance"
import { editPillOff, editPillOn } from "./parts"

// EDIT STYLING on a fragrance's page: when to wear it, and with what. It
// starts on what's picked now, which analysis did unless it's been changed.
export function EditStyling({ id, now, onClose }: { id: Id<"items">; now: WhenToApply | undefined; onClose: () => void }) {
  const save = useDeviceMutation(api.items.setStyling)
  const [picks, setPicks] = useState<WhenToApply>(now ?? { timeOfDay: [], season: [], temperature: [], setting: [], outfit: [] })
  const [saving, setSaving] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)

  const toggle = (key: WhenKey, option: string) =>
    setPicks({ ...picks, [key]: picks[key].includes(option) ? picks[key].filter((other) => other !== option) : [...picks[key], option] })

  return (
    <Sheet title="EDIT STYLING" onClose={onClose}>
      {(close) => (
        <div className="flex flex-col gap-6 pt-1">
          {WHEN_TO_APPLY_CATEGORIES.map(({ key, label, options }) => (
            <div key={key} role="group" aria-labelledby={`styling-${key}`} className="flex flex-col gap-3">
              <h3 id={`styling-${key}`} className="text-[11px] tracking-[0.16em] text-black/55 dark:text-white/55">
                {label}
              </h3>
              <div className="flex flex-wrap gap-2">
                {options.map((option) => {
                  const on = picks[key].includes(option)
                  return (
                    <button
                      key={option}
                      type="button"
                      aria-pressed={on}
                      onClick={() => toggle(key, option)}
                      className={`h-9 rounded-full border px-3.5 text-[11px] tracking-[0.1em] transition-colors duration-150 ${on ? editPillOn : editPillOff}`}
                    >
                      {option}
                    </button>
                  )
                })}
              </div>
            </div>
          ))}
          <HelpNote id="scentStyling">Analyzing it again replaces these.</HelpNote>
          <Foot>
            {problem && (
              <p role="alert" className="sentence text-red-500 dark:text-red-400">
                {problem}
              </p>
            )}
            <button
              type="button"
              disabled={saving}
              onClick={async () => {
                setSaving(true)
                setProblem(null)
                try {
                  await save({ id, whenToApply: picks })
                  close()
                } catch (error) {
                  setProblem(problemText(error))
                  setSaving(false)
                }
              }}
              className="h-12 shrink-0 rounded-xl bg-black text-[12px] tracking-[0.2em] text-white transition-opacity hover:opacity-85 disabled:opacity-50 dark:bg-white dark:text-black"
            >
              {saving ? "SAVING…" : "SAVE"}
            </button>
          </Foot>
        </div>
      )}
    </Sheet>
  )
}
