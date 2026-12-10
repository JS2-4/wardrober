import { ChevronRightIcon, CloseIcon } from "@/components/icons"

// Rows of the Add Item form: a choice that opens, and an on/off switch.

export const choiceIconBox =
  "flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-black/10 text-black/70 dark:border-white/10 dark:text-white/70"

export const detailField =
  "w-full min-w-0 rounded-lg border border-black/10 bg-white px-3 py-2 text-sm tracking-normal text-black dark:border-white/10 dark:bg-neutral-900 dark:text-white"

/**
 * One option: an icon (or the photo chosen) in a box, a title with a line
 * under it, and a chevron. With `onRemove`, a small × takes the chevron's
 * place, beside the row rather than inside it, since a button can't hold one.
 */
export function ChoiceRow({
  icon,
  title,
  sub,
  onClick,
  onRemove,
  removeLabel,
}: {
  icon: React.ReactNode
  title: string
  sub: string
  onClick: () => void
  onRemove?: () => void
  removeLabel?: string
}) {
  return (
    <div className="group flex items-center rounded-xl border border-black/10 transition-colors duration-150 hover:border-black/30 hover:bg-black/[0.02] dark:border-white/10 dark:hover:border-white/30 dark:hover:bg-white/[0.03]">
      <button
        type="button"
        onClick={onClick}
        className="flex min-w-0 flex-1 items-center gap-4 rounded-xl p-4 text-left"
      >
        <span className={choiceIconBox}>{icon}</span>
        <span className="min-w-0 flex-1">
          <span className="block text-xs tracking-widest">{title}</span>
          <span className="mt-1 block text-[10px] tracking-widest text-black/40 dark:text-white/40">
            {sub}
          </span>
        </span>
        {!onRemove && (
          <ChevronRightIcon className="h-4 w-4 shrink-0 text-black/30 transition-transform duration-150 group-hover:translate-x-0.5 dark:text-white/30" />
        )}
      </button>
      {onRemove && (
        <button
          type="button"
          onClick={onRemove}
          aria-label={removeLabel}
          className="mr-3 flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-black/40 transition-colors hover:bg-black/5 hover:text-black dark:text-white/40 dark:hover:bg-white/10 dark:hover:text-white"
        >
          <CloseIcon className="h-3.5 w-3.5" />
        </button>
      )}
    </div>
  )
}

/** A label with the app's pill switch, as on the item page. */
export function SwitchRow({
  label,
  checked,
  onChange,
}: {
  label: string
  checked: boolean
  onChange: (next: boolean) => void
}) {
  return (
    <label className="flex items-center justify-between gap-3">
      {label}
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={`relative h-5 w-9 shrink-0 rounded-full transition-colors duration-200 ${
          checked ? "bg-black dark:bg-white" : "bg-black/15 dark:bg-white/15"
        }`}
      >
        <span
          className={`absolute top-0.5 left-0.5 h-4 w-4 rounded-full bg-white shadow-sm transition-transform duration-200 dark:bg-neutral-900 ${
            checked ? "translate-x-4" : "translate-x-0"
          }`}
        />
      </button>
    </label>
  )
}
