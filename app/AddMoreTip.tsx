"use client"

import { useEffect, useRef, useState } from "react"
import { storedSetting } from "@/contexts/storedSetting"
import { HoldButton } from "@/components/HoldButton"
import { isBusy } from "@/components/KeepClosetPrompt"
import { Popup, PopupItems, usePopupExit } from "@/components/Popup"
import { useTips } from "@/components/Tips"
import { isLoading, useEnhancing } from "./enhancing"
import { usePendingUploads } from "./PendingUploadsContext"

// KEEP ADDING: a few seconds into someone's first piece loading, that there's
// no need to sit and wait for it. Once, in this browser, and not with
// tutorials off (SETTINGS → TUTORIALS).

const AFTER_MS = 3000
const LOOK_EVERY_MS = 500

const useTold = storedSetting<boolean>("addMoreTold", false, (stored) => stored === "true")

/** A piece on its way in, and which it is once it's saved. */
export type First = { localId: string; itemId?: string }

/** `first`: the first piece of their own, until there's a second. */
export function AddMoreTip({ first, onAdd }: { first: First | null; onAdd: () => void }) {
  const { on } = useTips()
  const { pendingUploads } = usePendingUploads()
  // Saved and read, its photo can still be being enhanced, and its tile a silhouette.
  const enhancing = useEnhancing(first?.itemId ?? "", "front")
  const loading = first !== null && (pendingUploads.some(({ localId }) => localId === first.localId) || (!!first.itemId && isLoading(enhancing)))
  const [told, setTold] = useTold()
  const [open, setOpen] = useState(false)
  const [leaving, leave] = usePopupExit()
  const card = useRef<HTMLDivElement>(null)

  const due = loading && on && !told
  useEffect(() => {
    if (!due) return
    let timer = window.setTimeout(look, AFTER_MS)
    // Not over anything else, such as USE AI WITH YOUR CLOTHES?
    function look() {
      if (isBusy()) {
        timer = window.setTimeout(look, LOOK_EVERY_MS)
        return
      }
      setTold(true)
      setOpen(true)
    }
    return () => window.clearTimeout(timer)
  }, [due, setTold])

  useEffect(() => {
    if (!open) return
    card.current?.focus({ preventScroll: true })
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") leave(() => setOpen(false))
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  if (!open) return null
  return (
    <Popup labelledBy="add-more-title" describedBy="add-more-detail" leaving={leaving} cardRef={card}>
      <PopupItems>
        <div className="flex flex-col gap-2">
          <h2 id="add-more-title" className="text-xs tracking-widest">
            KEEP ADDING
          </h2>
          <p id="add-more-detail" className="sentence text-black/60 dark:text-white/60">
            Your first piece is loading. No need to wait for it: feel free to upload more in the meantime.
          </p>
        </div>
        <div className="flex flex-col gap-2">
          <button
            type="button"
            onClick={() =>
              leave(() => {
                setOpen(false)
                onAdd()
              })
            }
            className="min-h-11 rounded-lg bg-black text-xs tracking-widest text-white transition-opacity hover:opacity-85 dark:bg-neutral-200 dark:text-black"
          >
            ADD ANOTHER PIECE
          </button>
          <HoldButton look="outline" onHeld={() => leave(() => setOpen(false))} className="min-h-11 rounded-lg text-xs tracking-widest">
            GOT IT
          </HoldButton>
        </div>
      </PopupItems>
    </Popup>
  )
}
