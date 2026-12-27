"use client"

import Link from "next/link"

// On a phone, the add action of the closet and the outfits page: a wide
// rounded button at the bottom centre, in reach of a thumb, that stays put
// while the page scrolls, 24px above the bottom safe area. It stands in for
// the header's add button (HeaderActionButton), which wider screens keep,
// in the same colours: black with a white plus, white with a black one in
// DARK MODE. Each page pads its scrolling content at the bottom on a phone
// so the last row of cards clears it.
export function FloatingAddButton({ label, href, onClick }: { label: string; href?: string; onClick?: () => void }) {
  const className =
    "fixed bottom-[calc(env(safe-area-inset-bottom,0px)+24px)] left-1/2 z-20 flex h-[54px] w-[84px] -translate-x-1/2 items-center justify-center rounded-[14px] bg-black text-white transition-transform duration-150 active:scale-[0.97] sm:hidden dark:bg-white dark:text-black"
  const plus = (
    // A touch softer than the button's white (black in DARK MODE), as the
    // header's plus is (PlusIcon).
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" className="h-6 w-6 opacity-85" aria-hidden="true">
      <path strokeLinecap="round" d="M12 5v14M5 12h14" />
    </svg>
  )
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

// What a page's scrolling content keeps clear at the bottom on a phone: the
// button's 54px, its 24px above the safe area, and 18px between it and the
// last row, plus the safe area itself. Wider screens keep their pb-14.
export const clearsFloatingAdd = "pb-[calc(6rem+env(safe-area-inset-bottom,0px))] sm:pb-14"
