/** How near the screen's left edge a swipe goes back from. */
export const EDGE = 30

/**
 * Whether what's under the finger is something that's swiped sideways itself:
 * a row of tabs, a piece's photos. Not what's only swiped one way
 * (`data-swipes="left"`), which is for what's round it to see to (onlyWay).
 */
export function isSideways(target: Element, within: HTMLElement): boolean {
  if (target.closest("input, textarea, select")) return true
  for (let element: Element | null = target; element && element !== within; element = element.parentElement) {
    const own = (element as HTMLElement).dataset?.swipes
    if (own === "false" || own === "left" || own === "right") return false
    const { overflowX, touchAction } = getComputedStyle(element)
    if (touchAction !== "auto" && touchAction !== "manipulation") return true
    if ((overflowX === "auto" || overflowX === "scroll") && element.scrollWidth > element.clientWidth + 1) return true
  }
  return false
}

/** The one way that what's under the finger is swiped itself, if there's only one: a piece's front, to its back. */
export const onlyWay = (target: Element) => target.closest<HTMLElement>('[data-swipes="left"], [data-swipes="right"]')?.dataset.swipes ?? null
