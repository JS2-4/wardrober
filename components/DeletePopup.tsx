"use client"

import { useEffect, useRef } from "react"
import { api } from "@/convex/_generated/api"
import { useDeviceResult } from "@/contexts/device"

/**
 * The question before a piece or an outfit is deleted: what it is, what stays,
 * and how to have it back (RECENTLY DELETED, convex/deleted.ts), or that it
 * can't be, for one of the demo's. The server's asked how long it's kept, so
 * that it's never promised by a page whose server doesn't.
 */
export function DeletePopup({
  what,
  name,
  example,
  deleting,
  onDelete,
  onCancel,
}: {
  what: "PIECE" | "OUTFIT"
  name: string
  example: boolean
  deleting: boolean
  onDelete: () => void
  onCancel: () => void
}) {
  const { data: days, error } = useDeviceResult(api.deleted.days, example ? "skip" : {})
  const gone = example || !!error
  const card = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const before = document.activeElement
    card.current?.focus({ preventScroll: true })
    return () => {
      if (before instanceof HTMLElement && before.isConnected) before.focus({ preventScroll: true })
    }
  }, [])
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !deleting) onCancel()
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [deleting, onCancel])
  const line = "text-[11px] leading-relaxed tracking-[0.14em] text-balance text-black/60 dark:text-white/60"

  return (
    <div className="animate-fade-in fixed inset-0 z-50 flex items-center justify-center bg-black/20 p-4 dark:bg-black/40">
      <div
        ref={card}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="delete-title"
        aria-describedby="delete-about"
        tabIndex={-1}
        className="flex w-[360px] max-w-full flex-col gap-6 rounded-2xl border border-black/5 bg-white p-6 shadow-lg outline-none dark:border-white/10 dark:bg-neutral-900"
      >
        <h2 id="delete-title" className="text-xs tracking-widest">
          DELETE {what}?
        </h2>
        <div id="delete-about" className="flex flex-col gap-4">
          <p className="text-[15px] leading-snug tracking-[0.1em] text-balance uppercase [overflow-wrap:anywhere]">{name}</p>
          <p className={line}>{what === "OUTFIT" ? "YOUR PIECES WILL STAY IN YOUR CLOSET." : "YOUR OUTFITS WILL STAY, WITHOUT THIS PIECE."}</p>
          {/* Its place is kept until it's known how long. */}
          <p className={`${line} ${gone || days !== undefined ? "" : "invisible"}`}>
            {gone ? "THIS CAN'T BE UNDONE." : `RESTORE THIS ${what} WITHIN ${days ?? 30} DAYS FROM SETTINGS → RECENTLY DELETED.`}
          </p>
        </div>
        <div className="flex gap-3">
          <button
            type="button"
            onClick={onDelete}
            disabled={deleting}
            className="flex-1 rounded-lg bg-black py-2 text-xs tracking-widest text-white disabled:opacity-50 dark:bg-neutral-200 dark:text-black"
          >
            {deleting ? "DELETING..." : "DELETE"}
          </button>
          <button type="button" onClick={onCancel} className="flex-1 rounded-lg border border-black/10 py-2 text-xs tracking-widest dark:border-white/10">
            CANCEL
          </button>
        </div>
      </div>
    </div>
  )
}
