import type { ReactNode } from "react"

/** A numbered step; `lit` while it's the one being shown. */
export function Step({ number, lit, as = "li", children }: { number: number; lit: boolean; as?: "li" | "span"; children: ReactNode }) {
  const Tag = as
  return (
    <Tag
      className={`sentence flex gap-2.5 transition-colors duration-200 ${
        lit ? "text-black dark:text-white" : "text-black/35 dark:text-white/35"
      }`}
    >
      <span
        className={`flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-full border text-[9px] tracking-normal transition-colors duration-200 ${
          lit ? "border-black bg-black text-white dark:border-neutral-200 dark:bg-neutral-200 dark:text-black" : "border-current"
        }`}
      >
        {number}
      </span>
      <span className="min-w-0">{children}</span>
    </Tag>
  )
}
