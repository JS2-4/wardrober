"use client"

import { useState } from "react"
import { ConvexError } from "convex/values"
import { useDeviceMutation } from "@/contexts/device"
import { api } from "@/convex/_generated/api"
import type { Id } from "@/convex/_generated/dataModel"

// SHARE, from an outfit's page: a link that shows the outfit to anyone who
// has it (app/look/[token]/page.tsx), read-only: its picture, its pieces and
// its rating, nothing else of the closet. Nothing is shared until CREATE
// LINK, and STOP SHARING ends the link for good; sharing again makes a new
// one.

// 20 characters from the browser's own random source, as a device's key is
// (contexts/device.ts): 100 bits, a-z and 2-7, nothing to mistype.
const ALPHABET = "abcdefghijklmnopqrstuvwxyz234567"
function newToken(): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(20)), (byte) => ALPHABET[byte % 32]).join("")
}

export const shareUrl = (token: string) => `${window.location.origin}/look/${token}`

const filled =
  "flex min-h-11 flex-1 items-center justify-center rounded-lg bg-black text-xs tracking-widest text-white disabled:opacity-50 dark:bg-neutral-200 dark:text-black"
const outlined =
  "flex min-h-11 flex-1 items-center justify-center rounded-lg border border-black/10 text-xs tracking-widest disabled:opacity-50 dark:border-white/10"

export function ShareDialog({
  id,
  title,
  token,
  onClose,
}: {
  id: Id<"outfits">
  title: string
  /** The outfit's link, when it's shared. */
  token: string | undefined
  onClose: () => void
}) {
  const share = useDeviceMutation(api.outfits.shareOutfit)
  const stop = useDeviceMutation(api.outfits.stopSharing)
  const [busy, setBusy] = useState(false)
  const [copied, setCopied] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const url = token ? shareUrl(token) : null
  const canShare = typeof navigator !== "undefined" && typeof navigator.share === "function"

  async function run(work: () => Promise<unknown>) {
    setBusy(true)
    setError(null)
    try {
      await work()
    } catch (caught) {
      if (!(caught instanceof ConvexError)) console.error(caught)
      setError(caught instanceof ConvexError && typeof caught.data === "string" ? caught.data.toUpperCase() : "THAT DIDN'T WORK. TRY AGAIN")
    } finally {
      setBusy(false)
    }
  }

  async function copy() {
    if (!url) return
    try {
      await navigator.clipboard.writeText(url)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      // No clipboard here: the link is selectable above.
      setError("SELECT THE LINK ABOVE TO COPY IT")
    }
  }

  return (
    <div className="animate-fade-in fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={() => !busy && onClose()}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="share-title"
        onClick={(event) => event.stopPropagation()}
        className="flex w-[380px] max-w-full flex-col gap-4 rounded-2xl border border-black/5 bg-white p-6 shadow-lg dark:border-white/10 dark:bg-neutral-900"
      >
        <h2 id="share-title" className="text-xs tracking-widest">
          SHARE OUTFIT
        </h2>
        <p className="text-[10px] leading-relaxed tracking-widest text-black/50 dark:text-white/50">
          ANYONE WITH THE LINK CAN SEE {title.toUpperCase()}: ITS PICTURE, ITS PIECES AND ITS RATING. NOTHING ELSE IN YOUR CLOSET.
        </p>
        {url ? (
          <>
            <input
              readOnly
              value={url}
              aria-label="Link to this outfit"
              onFocus={(event) => event.currentTarget.select()}
              className="h-11 min-w-0 rounded-lg border border-black/15 bg-black/[0.03] px-3 font-mono text-xs text-black outline-none dark:border-white/15 dark:bg-white/[0.05] dark:text-white"
            />
            <div className="flex gap-3">
              <button type="button" autoFocus onClick={copy} disabled={busy} className={filled}>
                {copied ? "COPIED" : "COPY LINK"}
              </button>
              {canShare && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => navigator.share({ title, url }).catch(() => {})}
                  className={outlined}
                >
                  SHARE…
                </button>
              )}
            </div>
            <button
              type="button"
              disabled={busy}
              onClick={() => run(() => stop({ id }))}
              className="min-h-11 self-start text-[10px] tracking-[0.2em] text-black/50 transition-colors hover:text-black disabled:opacity-50 dark:text-white/50 dark:hover:text-white"
            >
              {busy ? "STOPPING…" : "STOP SHARING"}
            </button>
          </>
        ) : (
          <div className="flex gap-3">
            <button type="button" autoFocus disabled={busy} onClick={() => run(() => share({ id, token: newToken() }))} className={filled}>
              {busy ? "MAKING IT…" : "CREATE LINK"}
            </button>
            <button type="button" disabled={busy} onClick={onClose} className={outlined}>
              CANCEL
            </button>
          </div>
        )}
        {error && (
          <p role="alert" className="text-[10px] tracking-widest text-red-500">
            {error}
          </p>
        )}
      </div>
    </div>
  )
}
