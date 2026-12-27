"use client"

import Link from "next/link"
import type { ReactNode } from "react"

// A header action: a black square with rounded corners carrying a white icon,
// which inverts to black-on-white on hover while the action's name slides out
// from underneath it to the left, the two together one rounded rectangle.
//
// Shared rather than written three times because the closet, the outfits page
// and Sizing Help all have the same add action in the same corner, and
// the whole point of the treatment is that the header doesn't change shape as
// you move between tabs.
//
// Two details worth knowing before changing it:
//
//  · The name is aria-hidden and the real accessible name is on the control
//    itself. A label that only exists on hover is not a name a screen reader
//    or a touch device can reach, so it cannot be the only one. It reveals on
//    focus as well as hover, so keyboard users get it too.
//
//  · The name is absolutely positioned, so opening it changes no layout at
//    all. It is worth stating why, because the obvious alternative was tried
//    and rejected: animating the control's width keeps the label clear of
//    whatever sits beside it, but on a header laid out with justify-between
//    it also drags the category tabs sideways on every hover. Nothing moving
//    beats nothing overlapping. The styling lives in app/globals.css.
export type HeaderActionButtonProps = {
  /** Slides out on hover, and is the accessible name unless ariaLabel is set. */
  label: string
  /** The icon. Sized by the caller; 20px squares match the rest of the header. */
  children: ReactNode
  ariaLabel?: string
  /** Renders a Link instead of a button. */
  href?: string
  onClick?: () => void
  /** Dimmed, and aria-disabled, but still pressable: for an action that
   *  isn't ready yet and says why when pressed (BUILD OUTFIT's save). */
  muted?: boolean
  /** The tooltip. */
  title?: string
}

export function HeaderActionButton({
  label,
  children,
  ariaLabel,
  href,
  onClick,
  muted = false,
  title,
}: HeaderActionButtonProps) {
  // Colour comes from app/globals.css rather than Tailwind classes, because
  // both the square and its icon depend on the theme AND on hover — four
  // combinations that are two CSS rules and an unreadable pile of utilities.
  // Its corners are the name's (rounded-[10px] on both), so the name reads
  // as the square stretching out rather than a tab behind it.
  const disc = `orb relative z-10 flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] outline-none${
    muted ? " opacity-30" : ""
  }`

  return (
    // z-index lifts while active so this control's label passes over its
    // neighbours rather than under them.
    <div className="orb-group group relative z-10 inline-flex items-center hover:z-20 focus-within:z-20">
      {/* pr-11 is the square's 36px plus a 8px gap: it holds the text clear
          of the square while the name's own right edge sits directly
          underneath it, so the name appears to slide out from beneath the
          button. */}
      <span
        aria-hidden="true"
        className="orb-label pointer-events-none absolute right-0 flex h-9 items-center rounded-[10px] pr-11 pl-4 text-[10px] tracking-widest whitespace-nowrap"
      >
        {label}
      </span>

      {href ? (
        <Link href={href} aria-label={ariaLabel ?? label} className={disc}>
          {children}
        </Link>
      ) : (
        <button
          type="button"
          onClick={onClick}
          aria-label={ariaLabel ?? label}
          aria-disabled={muted || undefined}
          title={title}
          className={disc}
        >
          {children}
        </button>
      )}
    </div>
  )
}

// The icons these squares carry: heavier than the app's other line icons
// (components/icons.tsx), so they hold their own on the solid square.

/** The plus carried by every "add" action in a header. */
// A touch softer than the button's own white (or black, in DARK MODE), so
// the plus doesn't glare. The floating add button's matches it
// (FloatingAddButton).
export function PlusIcon() {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.1"
      className="h-4 w-4 opacity-85"
      aria-hidden="true"
    >
      <path strokeLinecap="round" d="M12 5v14M5 12h14" />
    </svg>
  )
}

/** The tick carried by a "save" action (BUILD OUTFIT's SAVE OUTFIT). */
export function TickIcon() {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.1"
      className="h-4 w-4"
      aria-hidden="true"
    >
      <path strokeLinecap="round" strokeLinejoin="round" d="M5 12.5l4.5 4.5L19 7.5" />
    </svg>
  )
}

export default HeaderActionButton
