// For a row that scrolls sideways (the closet's categories, the outfits'
// tabs, the builder's rows): marks it data-more-end while there's more of
// it to the right, and data-more-start once it's been scrolled, which fades
// that edge (.edge-fade in app/globals.css). A label cut off at the edge
// then reads as one that goes on, rather than as the end of the row. A row
// that fits gets neither.
//
// A ref callback; React runs what it returns when the row goes. Give it the
// class edge-fade too.
export function edgeFade(row: HTMLElement | null) {
  if (!row) return
  const update = () => {
    const end = row.scrollWidth - row.clientWidth
    row.toggleAttribute("data-more-start", row.scrollLeft > 2)
    row.toggleAttribute("data-more-end", row.scrollLeft < end - 2)
  }
  // The row, and what's in it, which can change width (a font arriving, a
  // label changing), or come and go (a row's pieces arriving).
  const resized = new ResizeObserver(update)
  const watch = () => {
    resized.disconnect()
    resized.observe(row)
    for (const child of Array.from(row.children)) resized.observe(child)
    update()
  }
  const changed = new MutationObserver(watch)
  changed.observe(row, { childList: true })
  row.addEventListener("scroll", update, { passive: true })
  watch()
  return () => {
    resized.disconnect()
    changed.disconnect()
    row.removeEventListener("scroll", update)
  }
}
