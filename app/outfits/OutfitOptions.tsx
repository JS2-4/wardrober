"use client"

import Link from "next/link"
import { SheetGrabber, useSheetDrag } from "@/components/BottomSheet"
import { CloseIcon, CopyIcon, FolderMinusIcon, FolderPlusIcon, PencilIcon, TrashIcon } from "@/components/icons"

// OUTFIT OPTIONS: an outfit card's ••• on a phone (app/outfits/page.tsx), as
// a sheet up from the bottom, as ADD ITEM's is: the outfit's name under the
// title, then EDIT OUTFIT and DUPLICATE (the builder, with its pieces, to
// change it or to save them as a new outfit, as the pencil and copy on its
// page do), ADD TO COLLECTION, REMOVE FROM COLLECTION inside a collection of
// your own, and DELETE OUTFIT, which asks first. Dragged down by its top,
// tapped outside, or ×, it closes. A wider screen has the card's own menu.
//
// Always there, so it can slide away; `outfit` is the last one opened, kept
// while it does.

export type OptionsFor = {
  id: string
  name: string
  // Inside a collection of your own: taking it out of that one.
  onRemoveFromCollection?: () => void
}

export function OutfitOptions({
  open,
  outfit,
  onClose,
  onAddToCollection,
  onDelete,
}: {
  open: boolean
  outfit: OptionsFor | null
  onClose: () => void
  onAddToCollection: () => void
  onDelete: () => void
}) {
  const drag = useSheetDrag(onClose)
  const row = "flex min-h-[60px] w-full items-center gap-5 px-1 text-left text-[13px] tracking-[0.2em] transition-colors duration-150"
  const plain = `${row} text-black/85 hover:text-black dark:text-white/85 dark:hover:text-white`
  const icon = "h-6 w-6 shrink-0"
  // An action, then the sheet away.
  const then = (act: () => void) => () => {
    onClose()
    act()
  }

  return (
    <div
      aria-hidden={!open}
      inert={!open}
      onClick={onClose}
      className={`fixed inset-0 z-40 flex items-end bg-black/30 transition-opacity duration-200 sm:hidden ${
        open ? "opacity-100" : "pointer-events-none opacity-0"
      }`}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="outfit-options-title"
        onClick={(event) => event.stopPropagation()}
        style={drag.style}
        className={`flex max-h-[85dvh] w-full flex-col overflow-y-auto overscroll-contain rounded-t-[28px] bg-white px-5 pt-2.5 pb-[calc(1.5rem+env(safe-area-inset-bottom,0px))] shadow-lg transition-[translate] duration-300 ease-out dark:bg-neutral-900 ${
          open ? "" : "translate-y-full"
        }`}
      >
        {/* The top, which the sheet is dragged down by. */}
        <div {...drag.handle} className="-mx-5 -mt-2.5 flex touch-none flex-col gap-4 px-5 pt-2.5 pb-5 select-none">
          <SheetGrabber />
          <div className="flex items-start justify-between gap-4">
            <div className="flex min-w-0 flex-col gap-2 pt-1">
              <h2 id="outfit-options-title" className="text-sm tracking-[0.2em]">
                OUTFIT OPTIONS
              </h2>
              <p className="truncate text-xs tracking-[0.2em] text-black/50 uppercase dark:text-white/50">
                {outfit?.name}
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="-mr-2 flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-black/80 transition-colors hover:bg-black/5 hover:text-black dark:text-white/80 dark:hover:bg-white/10 dark:hover:text-white"
            >
              <CloseIcon className="h-5 w-5" />
            </button>
          </div>
        </div>

        {outfit && (
          <ul className="flex flex-col divide-y divide-black/10 border-t border-black/10 dark:divide-white/10 dark:border-white/10">
            <li>
              <Link href={`/outfits/new?edit=${outfit.id}`} onClick={onClose} className={plain}>
                <PencilIcon className={icon} />
                EDIT OUTFIT
              </Link>
            </li>
            <li>
              <Link href={`/outfits/new?copy=${outfit.id}`} onClick={onClose} className={plain}>
                <CopyIcon className={icon} />
                DUPLICATE
              </Link>
            </li>
            <li>
              <button type="button" onClick={then(onAddToCollection)} className={plain}>
                <FolderPlusIcon className={icon} />
                ADD TO COLLECTION
              </button>
            </li>
            {outfit.onRemoveFromCollection && (
              <li>
                <button type="button" onClick={then(outfit.onRemoveFromCollection)} className={plain}>
                  <FolderMinusIcon className={icon} />
                  REMOVE FROM COLLECTION
                </button>
              </li>
            )}
            <li>
              <button
                type="button"
                onClick={then(onDelete)}
                className={`${row} text-red-500 hover:text-red-600 dark:text-[#f0907a] dark:hover:text-[#f5a896]`}
              >
                <TrashIcon className={icon} />
                DELETE OUTFIT
              </button>
            </li>
          </ul>
        )}
      </div>
    </div>
  )
}
