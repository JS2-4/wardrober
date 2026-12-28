"use client"

import Link from "next/link"

// On a phone, the add button: a small rounded button, a little wider than it's
// tall, in the middle of the bar along the bottom (PhoneNav, which places it),
// in reach of a thumb. It stands in for the header's add button
// (HeaderActionButton), which wider screens keep, in the same colours: black
// with a white plus, white with a black one in DARK MODE. `dimmed` on a page
// with nothing to add from it: there, it's faded and does nothing. It never
// changes size, pressed or not: only its shade does.
export function FloatingAddButton({
  label,
  href,
  onClick,
  dimmed = false,
}: {
  label: string
  href?: string
  onClick?: () => void
  dimmed?: boolean
}) {
  // Dimmed with a solid grey, halfway to the page's colour, rather than see-
  // through, so nothing behind it shows.
  const className = `flex h-11 w-[50px] shrink-0 items-center justify-center rounded-[14px] max-[359px]:w-11 [-webkit-tap-highlight-color:transparent] transition-opacity duration-150 ${
    dimmed
      ? "cursor-default bg-[#8c8c8c] text-white dark:bg-[#7a7a7a] dark:text-black"
      : "bg-black text-white active:opacity-80 dark:bg-white dark:text-black"
  }`
  const plus = (
    // A touch softer than the button's white (black in DARK MODE), as the
    // header's plus is (PlusIcon).
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" className="h-[22px] w-[22px] opacity-90" aria-hidden="true">
      <path strokeLinecap="round" d="M12 5v14M5 12h14" />
    </svg>
  )
  if (dimmed) {
    return (
      <button type="button" disabled aria-label={`${label} (nothing to add on this page)`} className={className}>
        {plus}
      </button>
    )
  }
  return href ? (
    <Link href={href} aria-label={label} className={className}>
      {plus}
    </Link>
  ) : (
    <button type="button" aria-label={label} onClick={onClick} className={className}>
      {plus}
    </button>
  )
}
