// Where someone is in a list of posts, for keeping them there: on coming back
// to it, and when more come in over the one they're looking at. Each post in
// `list` has its id in `data-post`; `box` is what scrolls.

/** How far down a post is from the top of what it scrolls in. */
export const fromTop = (card: Element, box: Element) => card.getBoundingClientRect().top - box.getBoundingClientRect().top

// The first post that's still in sight, unless it's as good as at the top.
export function lookingAt(box: HTMLElement, list: HTMLElement | null) {
  if (!list || box.scrollTop <= 40) return null
  for (const card of list.children) {
    const from = fromTop(card, box)
    if (from + card.clientHeight > 0) return { id: (card as HTMLElement).dataset.post!, from }
  }
  return null
}
