import { IPHONE_APP } from "../../address"

// ---- PIECE DETAILS ---------------------------------------------------------
// The piece's details, styling and analytics, in tabs. A phone always has
// them, under the piece's name; on a wide screen they take the place of the
// details column once they're opened. The tab is in the address (#details,
// #styling, #analytics), so the back button closes them on a wide screen, and
// switching tabs doesn't add to history.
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

/**
 * The tab this piece's address says. A page is drawn a moment before the
 * address is its own, so while it's still another piece's, it says nothing.
 */
export function hashOf(id: string): string {
  const { pathname, search } = window.location
  const which = IPHONE_APP ? new URLSearchParams(search).get("id") : decodeURIComponent(pathname.split("/").at(-1) ?? "")
  return which === id ? currentHash() : ""
}

export const pageAddress = () => `${window.location.pathname}${window.location.search}`

// Next.js keeps its own copy of the address, and syncs it from a pushState or
// replaceState whose state isn't one of its own, so neither is passed
// window.history.state.
/** Goes to a tab, from another or on a phone. */
export function pickTab(tab: DetailsTab) {
  window.history.replaceState({ pieceDetails: window.history.state?.pieceDetails === true }, "", `${pageAddress()}#${tab}`)
  window.dispatchEvent(new Event(HASH_CHANGED))
}

/** Opens the tabs on a wide screen, on this one. */
export function showDetails(tab: DetailsTab) {
  if (DETAILS_TABS.some((entry) => `#${entry.key}` === window.location.hash)) return pickTab(tab)
  window.history.pushState({ pieceDetails: true }, "", `${pageAddress()}#${tab}`)
  window.dispatchEvent(new Event(HASH_CHANGED))
}

/** To another piece's page, on this tab, in the place of the one that's open. */
export function swapPiece(address: string, tab: DetailsTab) {
  window.history.replaceState({}, "", tab === "details" ? address : `${address}#${tab}`)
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
