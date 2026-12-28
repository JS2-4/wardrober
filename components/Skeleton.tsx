// The shapes a page holds while its things load: a soft block, the colour of
// a card, with a slow, faint sweep (.skeleton in app/globals.css; still with
// Reduce Motion on). Restrained on purpose: it says the page is on its way,
// in the layout it's about to have, rather than drawing the eye.
//
// SkeletonPage wraps a page's set of them: it says "Loading" to a screen
// reader, and fades in only after a moment, so a page that loads quickly
// never flashes them at all.

// `fade`: for one on its own, outside a SkeletonPage, to fade in as a
// SkeletonPage does.
export function Skeleton({ className = "", fade = false }: { className?: string; fade?: boolean }) {
  return <span aria-hidden className={`skeleton block ${fade ? "skeleton-in" : ""} ${className}`} />
}

export function SkeletonPage({
  label = "Loading",
  className = "",
  children,
}: {
  label?: string
  className?: string
  children: React.ReactNode
}) {
  return (
    <div role="status" className={`skeleton-in ${className}`}>
      <span className="sr-only">{label}</span>
      {children}
    </div>
  )
}

/** A closet tile or an outfit card, as it will be: its picture, then a line
 *  or two of name under it. */
export function SkeletonTile({ aspect = "aspect-square", lines = 1 }: { aspect?: string; lines?: 1 | 2 }) {
  return (
    <div aria-hidden className="flex flex-col rounded-xl border border-black/[0.07] p-3 dark:border-white/[0.07]">
      <Skeleton className={`${aspect} w-full rounded-lg`} />
      <Skeleton className="mt-3.5 h-2.5 w-2/3 rounded-full" />
      {lines === 2 && <Skeleton className="mt-2 h-2 w-1/3 rounded-full" />}
    </div>
  )
}
