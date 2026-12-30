import { CheckIcon } from "./icons"

/** One to tick, with what it is beside it. `disabled`: it can't be unticked, as the only one left. */
export function Check({ label, checked, disabled, onChange }: { label: string; checked: boolean; disabled?: boolean; onChange: (next: boolean) => void }) {
  return (
    <button type="button" role="checkbox" aria-checked={checked} disabled={disabled} onClick={() => onChange(!checked)} className="flex min-h-9 items-center gap-2.5 text-left">
      <span
        aria-hidden
        className={`flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-[5px] border transition-colors duration-200 ${
          checked ? "border-black bg-black text-white dark:border-white dark:bg-white dark:text-black" : "border-black/30 dark:border-white/35"
        }`}
      >
        <CheckIcon className={`h-3 w-3 transition-[opacity,scale] duration-200 ${checked ? "scale-100 opacity-100" : "scale-50 opacity-0"}`} />
      </span>
      {label}
    </button>
  )
}
