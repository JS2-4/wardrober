/** Whether what's under the finger is something that's swiped sideways itself: a row of tabs, a piece's photos. */
export function isSideways(target: Element, within: HTMLElement): boolean {
  if (target.closest("input, textarea, select")) return true
  for (let element: Element | null = target; element && element !== within; element = element.parentElement) {
    const own = (element as HTMLElement).dataset?.swipes
    if (own === "false") return false
    const { overflowX, touchAction } = getComputedStyle(element)
    if (touchAction !== "auto" && touchAction !== "manipulation") return true
    if ((overflowX === "auto" || overflowX === "scroll") && element.scrollWidth > element.clientWidth + 1) return true
  }
  return false
}
