// ---- PIECE DETAILS ---------------------------------------------------------
// The piece's details, styling and analytics, in tabs: over the page on a
// phone, in place of the details column on a wide screen. The open tab is in
// the address (#details, #styling, #analytics), so the back button closes
// it as you'd expect on a phone, and switching tabs doesn't add to history.
export type DetailsTab = "details" | "styling" | "analytics"

export const DETAILS_TABS: { key: DetailsTab; label: string }[] = [
  { key: "details", label: "DETAILS" },
  { key: "styling", label: "STYLING" },
  { key: "analytics", label: "ANALYTICS" },
]

// pushState and replaceState don't fire an event of their own.
export const HASH_CHANGED = "wardrober:piece-hash"

export function subscribeToHash(onChange: () => void): () => void {
  window.addEventListener("popstate", onChange)
  window.addEventListener("hashchange", onChange)
  window.addEventListener(HASH_CHANGED, onChange)
  return () => {
    window.removeEventListener("popstate", onChange)
    window.removeEventListener("hashchange", onChange)
    window.removeEventListener(HASH_CHANGED, onChange)
  }
}

export const currentHash = () => window.location.hash.slice(1)

export const pageAddress = () => `${window.location.pathname}${window.location.search}`

// Next.js keeps its own copy of the address, and syncs it from a pushState or
// replaceState whose state isn't one of its own, so neither is passed
// window.history.state.
export function showDetails(tab: DetailsTab) {
  const address = `${pageAddress()}#${tab}`
  if (DETAILS_TABS.some((entry) => `#${entry.key}` === window.location.hash)) {
    window.history.replaceState({ pieceDetails: window.history.state?.pieceDetails === true }, "", address)
  } else {
    window.history.pushState({ pieceDetails: true }, "", address)
  }
  window.dispatchEvent(new Event(HASH_CHANGED))
}

export function hideDetails() {
  // Opened from this page: step back to before it was. Opened by the address
  // (a reload, or a link), there's nothing on this page to step back to.
  if (window.history.state?.pieceDetails === true) {
    window.history.back()
    return
  }
  window.history.replaceState({}, "", pageAddress())
  window.dispatchEvent(new Event(HASH_CHANGED))
}
