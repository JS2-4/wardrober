"use client"

import { useState } from "react"
import { ConvexError } from "convex/values"
import { useDeviceMutation, useDeviceQuery } from "@/contexts/device"
import { api } from "@/convex/_generated/api"
import type { Id } from "@/convex/_generated/dataModel"
import { newToken, VisitorStars } from "../../outfits/ShareDialog"
import { EditSwitch } from "./parts"

// SHARE, from a piece's page, as an outfit's SHARE is: a link that shows the
// piece to anyone who has it (app/piece/[token]/page.tsx), read-only: its
// photos, name, brand and type, and what it cost only with INCLUDE PRICE.
// Nothing else of the closet. Whoever opens it can give it stars, which only
// this closet sees, here. Nothing is shared until CREATE LINK, and STOP
// SHARING ends the link for good.

const pieceUrl = (token: string) => `${window.location.origin}/piece/${token}`

const filled =
  "flex min-h-11 flex-1 items-center justify-center rounded-lg bg-black text-xs tracking-widest text-white disabled:opacity-50 dark:bg-neutral-200 dark:text-black"
const outlined =
  "flex min-h-11 flex-1 items-center justify-center rounded-lg border border-black/10 text-xs tracking-widest disabled:opacity-50 dark:border-white/10"
const small = "text-[10px] leading-relaxed tracking-widest text-black/50 dark:text-white/50"

export function PieceShareDialog({
  id,
  title,
  token,
  price,
  sharePrice,
  onClose,
}: {
  id: Id<"items">
  title: string
  /** The piece's link, when it's shared. */
  token: string | undefined
  /** What it cost, if it has a price. */
  price: string | undefined
  /** Whether its link shows the price. */
  sharePrice: boolean
  onClose: () => void
}) {
  const share = useDeviceMutation(api.pieceShare.sharePiece)
  const stop = useDeviceMutation(api.pieceShare.stopSharingPiece)
  const setPriceShown = useDeviceMutation(api.pieceShare.setSharePrice)
  const ratings = useDeviceQuery(api.pieceShare.pieceRatings, { id })
  const [busy, setBusy] = useState(false)
  const [copied, setCopied] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // INCLUDE PRICE: before there's a link, what it'll be made with; after,
  // shown at once while it saves.
  const [showPrice, setShowPrice] = useState<boolean | null>(null)
  const priceShown = showPrice ?? sharePrice
  const url = token ? pieceUrl(token) : null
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

  function togglePrice(next: boolean) {
    setShowPrice(next)
    if (!token) return
    void run(async () => {
      try {
        await setPriceShown({ id, showPrice: next })
      } catch (caught) {
        setShowPrice(null)
        throw caught
      }
    })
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
        aria-labelledby="share-piece-title"
        onClick={(event) => event.stopPropagation()}
        className="flex w-[380px] max-w-full flex-col gap-4 rounded-2xl border border-black/5 bg-white p-6 shadow-lg dark:border-white/10 dark:bg-neutral-900"
      >
        <h2 id="share-piece-title" className="text-xs tracking-widest">
          SHARE PIECE
        </h2>
        <p className={small}>
          ANYONE WITH THE LINK CAN SEE {title.toUpperCase()}: ITS PHOTOS, NAME, BRAND AND TYPE{priceShown && price ? ", AND WHAT IT COST" : ""}, AND
          GIVE IT STARS. NOTHING ELSE IN YOUR CLOSET.
        </p>
        {/* Only offered when there's a price to show. */}
        {price && (
          <div className="flex flex-col gap-1 text-[10px] tracking-widest">
            <EditSwitch label="INCLUDE PRICE" checked={priceShown} onChange={togglePrice} />
            <span className="text-black/50 dark:text-white/50">{priceShown ? `THE LINK SHOWS ${price.toUpperCase()}` : "THE LINK DOESN'T SHOW WHAT IT COST"}</span>
          </div>
        )}
        {url ? (
          <>
            <input
              readOnly
              value={url}
              aria-label="Link to this piece"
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
            {ratings && <VisitorStars count={ratings.count} average={ratings.average} />}
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                run(async () => {
                  await stop({ id })
                  setShowPrice(null)
                })
              }
              className="min-h-11 self-start text-[10px] tracking-[0.2em] text-black/50 transition-colors hover:text-black disabled:opacity-50 dark:text-white/50 dark:hover:text-white"
            >
              {busy ? "WORKING…" : "STOP SHARING"}
            </button>
          </>
        ) : (
          <>
            {ratings && ratings.count > 0 && <VisitorStars count={ratings.count} average={ratings.average} />}
            <div className="flex gap-3">
              <button
                type="button"
                autoFocus
                disabled={busy}
                onClick={() => run(() => share({ id, token: newToken(), showPrice: priceShown && !!price }))}
                className={filled}
              >
                {busy ? "MAKING IT…" : "CREATE LINK"}
              </button>
              <button type="button" disabled={busy} onClick={onClose} className={outlined}>
                CANCEL
              </button>
            </div>
          </>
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
