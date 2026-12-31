"use client"

import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react"

// One row of the outfit builder: the pieces you could wear in one place,
// side by side. The picked piece sits full size in a frame in the middle that
// never moves; the rest are smaller, packed close on either side, all on one
// bottom line. Picking another piece slides the row along until it's in the
// frame.
//
// Pick by clicking a piece, dragging or swiping the row, a sideways trackpad
// swipe, the arrows (if shown), or the left/right keys: the row is one radio
// group, so Tab lands on the picked piece and the arrow keys move the pick.
//
// The first entry is usually "nothing": empty space you can still pick. The
// picked piece, clicked, can be taken out where it is (`out`): it stays in the
// frame, with a + on it, to be put back.
//
// A row can take several pieces instead (`multi`, the accessories). Then the
// frame is only where you are in the row, and every way of moving along it
// moves the frame and nothing else. A piece goes in, and is ticked, when it's
// clicked beside the frame, which brings it into the frame too; clicking the
// piece in the frame puts it in or takes it out (it shows a + until it's in).
// Clicking "nothing" takes them all out.

export type SliderEntry = {
  key: string
  // What it's called, for screen readers and the tooltip.
  label: string
  img?: string | null
  // Draw the photo mirrored (footwear photographed facing left).
  flip?: boolean
  // Shown in place of a photo when there isn't one.
  code?: string
  // The "nothing" entry: empty space, still pickable.
  empty?: boolean
}

// The size of a piece that isn't picked, against the picked one.
const SMALL = 0.62

// Where an entry sits when it's d places from the picked one (d is fractional
// mid-drag): how far its centre is from the middle, and its scale. The gap
// beside the big piece is a little wider than the gaps between small ones.
function place(d: number, size: number) {
  const small = size * SMALL
  const first = size / 2 + size * 0.13 + small / 2
  const step = small + size * 0.11
  const a = Math.abs(d)
  const distance = a <= 1 ? a * first : first + (a - 1) * step
  return { x: Math.sign(d) * distance, scale: a >= 1 ? SMALL : 1 - (1 - SMALL) * a }
}

function Arrow({
  direction,
  disabled,
  onClick,
  label,
  lift,
}: {
  direction: -1 | 1
  disabled: boolean
  onClick: () => void
  label: string
  lift: number
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-black/50 transition-colors duration-150 hover:text-black disabled:opacity-25 disabled:hover:text-black/50 dark:text-white/50 dark:hover:text-white dark:disabled:hover:text-white/50"
      style={{ marginBottom: lift }}
    >
      <svg
        xmlns="http://www.w3.org/2000/svg"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        className="h-5 w-5"
        aria-hidden
      >
        <path
          strokeLinecap="round"
          strokeLinejoin="round"
          d={direction < 0 ? "M15 5l-7 7 7 7" : "M9 5l7 7-7 7"}
        />
      </svg>
    </button>
  )
}

export function OutfitSlider({
  entries,
  index,
  onPick,
  onPickedClick,
  size,
  label,
  lit = true,
  arrows = false,
  emptyNote,
  tileClassName = "bg-neutral-100 dark:bg-neutral-900",
  className = "",
  out = false,
  multi,
}: {
  entries: SliderEntry[]
  // Which entry is picked: the one in the frame.
  index: number
  onPick: (index: number) => void
  // Clicking the piece that's already picked, or, taken out, in the frame.
  onPickedClick?: () => void
  // The piece in the frame isn't in the outfit: it's been taken out.
  out?: boolean
  // Several pieces, rather than one (see the top of this file): which are
  // in, and putting one in or taking it out. index and onPick are then just
  // where the frame is.
  multi?: { isChecked: (index: number) => boolean; onToggle: (index: number) => void }
  // The picked piece's width and height, in px.
  size: number
  // The row's name, for screen readers: "Shirt".
  label: string
  // A bright frame for the row being picked, a dim one for the others.
  lit?: boolean
  arrows?: boolean
  // Written in the frame when there's nothing to pick but "nothing".
  emptyNote?: string
  tileClassName?: string
  className?: string
}) {
  const stripRef = useRef<HTMLDivElement | null>(null)
  const dragRef = useRef<{
    id: number
    startX: number
    lastX: number
    lastTime: number
    speed: number
    moved: boolean
  } | null>(null)
  // A drag ends in a click too. This tells the click to leave it alone.
  const justDraggedRef = useRef(false)
  // How far the row has been dragged, in places, while a drag is on.
  const [dragShift, setDragShift] = useState<number | null>(null)

  const last = entries.length - 1
  const stepPx = size * SMALL + size * 0.11
  const position =
    dragShift === null ? index : Math.min(last + 0.35, Math.max(-0.35, index - dragShift))

  function pick(to: number) {
    const next = Math.max(0, Math.min(last, to))
    if (next !== index) onPick(next)
    return next
  }

  // For the wheel listener below, which is set up once.
  const pickRef = useRef(pick)
  useEffect(() => {
    pickRef.current = pick
  })
  const indexRef = useRef(index)
  useEffect(() => {
    indexRef.current = index
  }, [index])

  // A sideways two-finger swipe on a trackpad steps through the row. It's a
  // listener of our own, not onWheel, because React's is passive and can't
  // stop the browser treating the swipe as Back. Up-and-down is left alone so
  // the page around the row still scrolls.
  useEffect(() => {
    const strip = stripRef.current
    if (!strip) return
    let total = 0
    let quietUntil = 0
    let lastWheel = 0
    function onWheel(event: WheelEvent) {
      if (Math.abs(event.deltaX) <= Math.abs(event.deltaY)) return
      event.preventDefault()
      const now = performance.now()
      // A nudge a while ago doesn't count toward this swipe.
      if (now - lastWheel > 250) total = 0
      lastWheel = now
      if (now < quietUntil) return
      total += event.deltaX
      if (Math.abs(total) >= 40) {
        pickRef.current(indexRef.current + Math.sign(total))
        total = 0
        quietUntil = now + 160
      }
    }
    strip.addEventListener("wheel", onWheel, { passive: false })
    return () => strip.removeEventListener("wheel", onWheel)
  }, [])

  function handleKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    const to =
      event.key === "ArrowLeft"
        ? index - 1
        : event.key === "ArrowRight"
          ? index + 1
          : event.key === "Home"
            ? 0
            : event.key === "End"
              ? last
              : null
    if (to === null) return
    event.preventDefault()
    const next = pick(to)
    // The picked entry is the one that takes focus (it alone is tabbable),
    // so focus follows it once it has re-rendered.
    requestAnimationFrame(() => {
      stripRef.current?.querySelector<HTMLElement>(`[data-index="${next}"]`)?.focus()
    })
  }

  // Dragging, with a finger or a mouse. touch-action: pan-y on the strip
  // leaves an up-and-down swipe to the browser (the page still scrolls) and
  // hands a sideways one to these.
  function handlePointerDown(event: PointerEvent<HTMLDivElement>) {
    if (event.button !== 0 || entries.length < 2) return
    dragRef.current = {
      id: event.pointerId,
      startX: event.clientX,
      lastX: event.clientX,
      lastTime: event.timeStamp,
      speed: 0,
      moved: false,
    }
  }

  function handlePointerMove(event: PointerEvent<HTMLDivElement>) {
    const drag = dragRef.current
    if (!drag || drag.id !== event.pointerId) return
    const dx = event.clientX - drag.startX
    // A few px of slack, so a slightly shaky click is still a click.
    if (!drag.moved) {
      if (Math.abs(dx) < 6) return
      drag.moved = true
      stripRef.current?.setPointerCapture(event.pointerId)
    }
    const dt = event.timeStamp - drag.lastTime
    if (dt > 0) drag.speed = 0.8 * ((event.clientX - drag.lastX) / dt) + 0.2 * drag.speed
    drag.lastX = event.clientX
    drag.lastTime = event.timeStamp
    setDragShift(dx / stepPx)
  }

  function handlePointerUp(event: PointerEvent<HTMLDivElement>) {
    const drag = dragRef.current
    dragRef.current = null
    if (!drag || drag.id !== event.pointerId || !drag.moved) return
    if (stripRef.current?.hasPointerCapture(event.pointerId)) {
      stripRef.current.releasePointerCapture(event.pointerId)
    }
    // A flick carries on a little past where the finger let go; a finger
    // that stopped before letting go doesn't.
    const speed = event.timeStamp - drag.lastTime > 80 ? 0 : drag.speed
    const travel = event.clientX - drag.startX + speed * 120
    setDragShift(null)
    pick(Math.round(index - travel / stepPx))
    justDraggedRef.current = true
    setTimeout(() => {
      justDraggedRef.current = false
    }, 0)
  }

  function handlePointerCancel() {
    dragRef.current = null
    setDragShift(null)
  }

  const lift = Math.max(0, Math.round((size * SMALL - 40) / 2))
  const noun = label.toLowerCase()

  return (
    <div className={`flex items-end gap-1 ${className}`}>
      {arrows && (
        <Arrow
          direction={-1}
          disabled={index <= 0}
          onClick={() => pick(index - 1)}
          label={`Previous ${noun}`}
          lift={lift}
        />
      )}

      <div
        ref={stripRef}
        role={multi ? "group" : "radiogroup"}
        aria-label={label}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerCancel}
        className="relative min-w-0 flex-1 touch-pan-y select-none overflow-hidden [mask-image:linear-gradient(to_right,transparent,black_6%,black_94%,transparent)]"
        style={{ height: size }}
      >
        {entries.map((entry, i) => {
          const { x, scale } = place(i - position, size)
          const framed = i === index
          // In the outfit: the one in the frame, or, taking several, each
          // one that's ticked.
          const checked = multi ? multi.isChecked(i) : framed && !out
          return (
            <button
              key={entry.key}
              type="button"
              role={multi ? undefined : "radio"}
              aria-checked={multi ? undefined : checked}
              aria-pressed={multi ? checked : undefined}
              aria-label={entry.label}
              title={entry.empty ? undefined : entry.label}
              tabIndex={framed ? 0 : -1}
              data-index={i}
              data-checked={multi && checked ? "" : undefined}
              onClick={() => {
                if (justDraggedRef.current) return
                if (multi) {
                  if (framed) multi.onToggle(i)
                  else {
                    pick(i)
                    if (!checked) multi.onToggle(i)
                  }
                } else if (framed) onPickedClick?.()
                else pick(i)
              }}
              onKeyDown={handleKeyDown}
              className="group absolute bottom-0 left-1/2 rounded-xl focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-black dark:focus-visible:outline-white"
              style={{
                width: size,
                height: size,
                marginLeft: -size / 2,
                transform: `translateX(${x}px) scale(${scale})`,
                transformOrigin: "50% 100%",
                transition:
                  dragShift === null ? "transform 320ms cubic-bezier(0.2, 0.8, 0.2, 1)" : "none",
              }}
            >
              {entry.empty ? (
                <span className="block h-full w-full rounded-xl border border-dashed border-transparent transition-colors duration-150 group-hover:border-black/20 dark:group-hover:border-white/25" />
              ) : (
                <span
                  className={`flex h-full w-full items-center justify-center overflow-hidden rounded-xl ${tileClassName}`}
                >
                  {entry.img ? (
                    <img
                      src={entry.img}
                      alt=""
                      draggable={false}
                      className={`h-full w-full object-contain p-[3%] ${entry.flip ? "-scale-x-100" : ""}`}
                    />
                  ) : (
                    <span className="px-1 text-center text-[10px] tracking-widest text-black/30 dark:text-white/30">
                      {entry.code}
                    </span>
                  )}
                </span>
              )}
              {/* Taking several: a tick on each piece that's in, and a + on
                  the one in the frame while it isn't. Taking one, only the +. */}
              {(multi || (framed && out)) && !entry.empty && (
                <span
                  aria-hidden
                  className={`pointer-events-none absolute right-[7%] top-[7%] flex aspect-square w-[19%] items-center justify-center rounded-full border transition-[opacity,background-color,border-color,color] duration-200 ${
                    checked
                      ? "border-black bg-black text-white dark:border-white dark:bg-white dark:text-black"
                      : "border-black/25 bg-white/90 text-black/55 dark:border-white/30 dark:bg-neutral-900/90 dark:text-white/65"
                  } ${checked || framed ? "opacity-100" : "opacity-0"}`}
                >
                  <svg
                    xmlns="http://www.w3.org/2000/svg"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.25"
                    className="h-[58%] w-[58%]"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      d={checked ? "M5 12.5l4.5 4.5L19 7.5" : "M12 5.5v13M5.5 12h13"}
                    />
                  </svg>
                </span>
              )}
            </button>
          )
        })}

        {/* The frame. Drawn once and never moves; the pieces slide under it,
            and it takes no clicks, so the piece inside is still clickable. */}
        <div
          aria-hidden
          className={`pointer-events-none absolute bottom-0 left-1/2 flex -translate-x-1/2 items-center justify-center rounded-xl border transition-colors duration-200 ${
            lit ? "border-black dark:border-white" : "border-black/30 dark:border-white/35"
          }`}
          style={{ width: size, height: size }}
        >
          {emptyNote && entries.length <= 1 && (
            <span className="px-2 text-center text-[10px] leading-relaxed tracking-widest text-black/40 dark:text-white/40">
              {emptyNote}
            </span>
          )}
        </div>
      </div>

      {arrows && (
        <Arrow
          direction={1}
          disabled={index >= last}
          onClick={() => pick(index + 1)}
          label={`Next ${noun}`}
          lift={lift}
        />
      )}
    </div>
  )
}
