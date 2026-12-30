"use client"

import { useEffect, useRef, useState } from "react"
import { ConvexError } from "convex/values"
import { api } from "@/convex/_generated/api"
import { useDeviceMutation } from "@/contexts/device"
import { categoryDisplayName } from "../closetCatalog"
import type { ClosetItem } from "../closetTiles"
import { PiecePhoto } from "./parts"
import { priceText, typedPrice } from "../price"
import { parseValue } from "./wardrobeRating"

// ADD PRICES, from PURCHASE COST on the analytics page: every piece with a
// box for its price, the ones without one first, to fill in one after
// another. A price saves as you leave its box (ENTER goes on to the next),
// into the same PRICE as a piece's edit menu (items.setPrice).

type Status = "saving" | "saved" | string

// A record without one key.
function without<T>(record: Record<string, T>, key: string): Record<string, T> {
  const rest = { ...record }
  delete rest[key]
  return rest
}

// Leaving the box being typed in saves it (onBlur), so closing does that first.
const leaveBox = () => (document.activeElement as HTMLElement | null)?.blur()

export function PricesDialog({ pieces, symbol, onClose }: { pieces: ClosetItem[]; symbol: string; onClose: () => void }) {
  const setPrice = useDeviceMutation(api.items.setPrice)
  // The order when it opened, so a piece doesn't jump away as it's priced.
  const [order] = useState(() => [
    ...pieces.filter((piece) => !piece.itemValue).map((piece) => piece._id),
    ...pieces.filter((piece) => piece.itemValue).map((piece) => piece._id),
  ])
  const [drafts, setDrafts] = useState<Record<string, string>>({})
  const [status, setStatus] = useState<Record<string, Status>>({})
  const inputs = useRef<(HTMLInputElement | null)[]>([])
  const shown = order.flatMap((id) => pieces.find((piece) => piece._id === id) ?? [])
  const priced = pieces.filter((piece) => parseValue(piece.itemValue)).length

  function close() {
    leaveBox()
    onClose()
  }

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return
      leaveBox()
      onClose()
    }
    document.addEventListener("keydown", onKey)
    return () => document.removeEventListener("keydown", onKey)
  }, [onClose])

  async function save(piece: ClosetItem) {
    const draft = drafts[piece._id]
    if (draft === undefined) return
    const price = priceText(draft, symbol)
    if (price === (piece.itemValue ?? "")) {
      setDrafts((now) => without(now, piece._id))
      return
    }
    setStatus((now) => ({ ...now, [piece._id]: "saving" }))
    try {
      await setPrice({ id: piece._id, price })
      setDrafts((now) => without(now, piece._id))
      setStatus((now) => ({ ...now, [piece._id]: "saved" }))
    } catch (error) {
      if (!(error instanceof ConvexError)) console.error(error)
      const message = error instanceof ConvexError && typeof error.data === "string" ? error.data : "That didn't save. Try again."
      setStatus((now) => ({ ...now, [piece._id]: message }))
    }
  }

  return (
    <div className="animate-fade-in fixed inset-0 z-50 flex items-end justify-center bg-black/40 sm:items-center sm:p-4" onClick={close}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="prices-title"
        onClick={(event) => event.stopPropagation()}
        className="flex max-h-[88vh] w-full flex-col rounded-t-2xl border border-black/5 bg-white shadow-lg sm:w-[460px] sm:rounded-2xl dark:border-white/10 dark:bg-neutral-900"
      >
        <div className="flex items-start justify-between gap-4 border-b border-black/10 px-5 pt-5 pb-4 sm:px-6 dark:border-white/10">
          <div className="flex flex-col gap-1.5">
            <h2 id="prices-title" className="text-xs tracking-widest">
              ADD PRICES
            </h2>
            <p className="sentence text-black/55 dark:text-white/55">
              What you paid for each. {priced} of {pieces.length} priced.
            </p>
          </div>
          <button type="button" onClick={close} aria-label="Close" className="-mt-1 text-2xl leading-none text-black/50 hover:text-black dark:text-white/50 dark:hover:text-white">
            ×
          </button>
        </div>

        <ul className="min-h-0 flex-1 overflow-y-auto px-5 sm:px-6">
          {shown.map((piece, index) => {
            const state = status[piece._id]
            const failed = state && state !== "saving" && state !== "saved"
            return (
              <li key={piece._id} className="flex flex-col gap-1 border-b border-black/10 py-2.5 last:border-b-0 dark:border-white/10">
                <div className="flex items-center gap-3">
                  <PiecePhoto piece={piece} className="h-11 w-11 p-1" />
                  <label htmlFor={`price-${piece._id}`} className="flex min-w-0 flex-1 flex-col gap-1">
                    <span className="truncate text-[11px] tracking-widest uppercase">{piece.name ?? piece.code}</span>
                    <span className="truncate text-[10px] tracking-[0.15em] text-black/50 dark:text-white/50">
                      {categoryDisplayName(piece.category)}
                      {piece.subcategory ? ` · ${piece.subcategory}` : ""}
                    </span>
                  </label>
                  <span aria-live="polite" className="w-4 shrink-0 text-center text-[11px] text-black/50 dark:text-white/50">
                    {state === "saving" ? "…" : state === "saved" ? "✓" : ""}
                  </span>
                  <input
                    id={`price-${piece._id}`}
                    ref={(element) => {
                      inputs.current[index] = element
                    }}
                    value={drafts[piece._id] ?? piece.itemValue ?? ""}
                    onChange={(event) => {
                      const value = typedPrice(event.target.value, symbol)
                      setDrafts((now) => ({ ...now, [piece._id]: value }))
                      setStatus((now) => without(now, piece._id))
                    }}
                    onBlur={() => void save(piece)}
                    onKeyDown={(event) => {
                      if (event.key !== "Enter") return
                      event.preventDefault()
                      const next = inputs.current[index + 1]
                      if (next) next.focus()
                      else event.currentTarget.blur()
                    }}
                    inputMode="decimal"
                    enterKeyHint={index < shown.length - 1 ? "next" : "done"}
                    autoComplete="off"
                    placeholder={`${symbol}0`}
                    maxLength={20}
                    autoFocus={index === 0}
                    aria-invalid={failed ? true : undefined}
                    className="h-9 w-24 shrink-0 rounded-lg border border-black/10 bg-white px-2.5 text-right text-sm tabular-nums text-black placeholder:text-black/25 dark:border-white/10 dark:bg-neutral-900 dark:text-white dark:placeholder:text-white/25"
                  />
                </div>
                {failed && (
                  <p role="alert" className="pl-14 text-[11px] text-red-500">
                    {state}
                  </p>
                )}
              </li>
            )
          })}
        </ul>

        <div className="border-t border-black/10 px-5 pt-4 pb-[max(1.25rem,env(safe-area-inset-bottom))] sm:px-6 sm:pb-5 dark:border-white/10">
          <button
            type="button"
            onClick={close}
            className="flex min-h-11 w-full items-center justify-center rounded-lg bg-black text-xs tracking-widest text-white dark:bg-neutral-200 dark:text-black"
          >
            DONE
          </button>
        </div>
      </div>
    </div>
  )
}
