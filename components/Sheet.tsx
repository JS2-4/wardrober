"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import { createPortal } from "react-dom"
import { SheetGrabber, sheetCardClass, useSheetDrag } from "./BottomSheet"
import { CloseIcon } from "./icons"

type Inside = React.ReactNode | ((close: () => void) => React.ReactNode)

// A sheet for a page to put up and take away: from the bottom on a phone, a
// card in the middle of a wider screen, as OUTFIT OPTIONS and a day on the
// calendar are. It's put up by being rendered, so what's in it starts afresh
// each time, and `onClose` is called once it's slid away. Its contents can
// close it too, given as a function of `close`. `action` goes beside the ×,
// and `about`, what it's of, under the title.
//
// Drawn at the end of the page (a portal): inside anything that fades in, it
// would sit under the bar along the bottom, whatever its z-index.
export function Sheet({
  title,
  about,
  onClose,
  width = "sm:w-[440px]",
  action,
  children,
}: {
  title: string
  about?: string
  onClose: () => void
  width?: string
  action?: Inside
  children: Inside
}) {
  const [open, setOpen] = useState(false)
  const card = useRef<HTMLDivElement>(null)
  const closing = useRef<number | undefined>(undefined)

  const close = useCallback(() => {
    if (closing.current !== undefined) return
    setOpen(false)
    // As long as sheetCardClass takes to slide it away.
    closing.current = window.setTimeout(onClose, 280)
  }, [onClose])
  const drag = useSheetDrag(close)

  useEffect(() => {
    const before = document.activeElement
    // Drawn closed first, so that it has somewhere to rise from.
    const frame = requestAnimationFrame(() => {
      setOpen(true)
      card.current?.focus({ preventScroll: true })
    })
    return () => {
      cancelAnimationFrame(frame)
      window.clearTimeout(closing.current)
      closing.current = undefined
      // Unless what it led to has it already: a question before deleting, say.
      if (before instanceof HTMLElement && (document.activeElement ?? document.body) === document.body) before.focus({ preventScroll: true })
    }
  }, [])

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") close()
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [close])

  return createPortal(
    <div
      onClick={close}
      className={`fixed inset-0 z-40 flex items-end justify-center bg-black/30 transition-opacity duration-200 sm:items-center sm:p-4 ${
        open ? "opacity-100" : "pointer-events-none opacity-0"
      }`}
    >
      <div
        ref={card}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
        onClick={(event) => event.stopPropagation()}
        style={drag.style}
        // The rounded box, and the part of it that scrolls, are two: in one,
        // Chrome paints its corners black when anything inside is moving or
        // fading. (sheetCardClass scrolls and pads, for sheets that are one.)
        className={`flex overflow-hidden! p-0! text-black outline-none dark:text-white ${sheetCardClass(open, width)}`}
      >
        <div className="no-scrollbar flex min-h-0 flex-col overflow-y-auto overscroll-contain px-5 pt-2.5 pb-[calc(1.5rem+env(safe-area-inset-bottom,0px))] sm:p-7">
          <div {...drag.handle} className="-mx-5 -mt-2.5 flex shrink-0 touch-none flex-col gap-3 px-5 pt-2.5 pb-4 select-none sm:m-0 sm:touch-auto sm:p-0 sm:pb-4 sm:select-auto">
            <SheetGrabber />
            <div className={`flex justify-between gap-4 ${about ? "items-start" : "items-center"}`}>
              <div className={`flex min-w-0 flex-col ${about ? "gap-2 pt-2.5 pb-1" : ""}`}>
                <h2 className={title.startsWith("@") ? "as-typed text-[16px]" : "text-sm tracking-[0.2em]"}>{title}</h2>
                {about && <p className="truncate text-xs tracking-[0.2em] text-black/50 uppercase dark:text-white/50">{about}</p>}
              </div>
              <span className="-my-0.5 -mr-3 flex shrink-0 items-center">
                {action && <Contents close={close}>{action}</Contents>}
                <button
                  type="button"
                  onClick={close}
                  aria-label="Close"
                  className="flex h-11 w-11 items-center justify-center rounded-full text-black/80 transition-colors hover:bg-black/5 hover:text-black dark:text-white/80 dark:hover:bg-white/10 dark:hover:text-white"
                >
                  <CloseIcon className="h-5 w-5" />
                </button>
              </span>
            </div>
          </div>
          <Contents close={close}>{children}</Contents>
        </div>
      </div>
    </div>,
    document.body
  )
}

function Contents({ close, children }: { close: () => void; children: Inside }) {
  return typeof children === "function" ? children(close) : children
}
