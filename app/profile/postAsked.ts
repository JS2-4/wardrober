import { useEffect, useState, useSyncExternalStore } from "react"

// NEW POST's first tile, + for a new outfit or piece (./NewPost.tsx): the
// builder or the closet's Add Item form opens for it, and NEW POST comes back
// up on the page it was opened from, with the outfit picked once it's made.
// It's all in the address, so it's still there if a page is loaded again on
// the way.

export type Kind = "OUTFITS" | "CLOTHES"
/** NEW POST: what it offers first, and the outfit it's come back with, or is opened for, if any, with the day that was worn. */
export type Posting = { first: Kind; pick?: string; day?: string }

// The pages NEW POST opens on.
const postingPage = (path: string | null) => (path && /^\/(profile|feed|u\/[\w.%-]+)$/.test(path) ? path : "/profile")

const ASKING: Record<Kind, string> = { OUTFITS: "outfits", CLOTHES: "clothes" }

/** Where the first tile goes. `from` is the page NEW POST is on. */
export const makeToPost = (kind: Kind, from: string) =>
  `${kind === "OUTFITS" ? "/outfits/new?" : "/?add=1&"}post=${encodeURIComponent(postingPage(from))}`

/** For the page that's gone to: the way back to NEW POST, if that's what it was opened for. */
export function backToPosting(query: Pick<URLSearchParams, "get">, kind: Kind): ((outfit?: string) => string) | null {
  const from = query.get("post")
  return from === null ? null : (outfit) => `${postingPage(from)}?posting=${outfit ?? ASKING[kind]}`
}

const never = () => () => {}
// Not the name the way there goes by (post): a page first draws with the last
// one's address still up.
const asked = () => new URLSearchParams(window.location.search).get("posting")

/** Whether NEW POST is open on this page, and on what: opened here, or come back to. */
export function usePosting(): [Posting | null, (next: Posting | null) => void] {
  const [posting, setPosting] = useState<Posting | null>(null)
  const inAddress = useSyncExternalStore(never, asked, () => null)
  const [answered, setAnswered] = useState<string | null>(null)
  if (inAddress && inAddress !== answered) {
    setAnswered(inAddress)
    setPosting(inAddress === ASKING.CLOTHES ? { first: "CLOTHES" } : inAddress === ASKING.OUTFITS ? { first: "OUTFITS" } : { first: "OUTFITS", pick: inAddress })
  }
  // Out of the address once it's open, so loading the page again doesn't open it again.
  useEffect(() => {
    if (!answered) return
    const address = new URL(window.location.href)
    address.searchParams.delete("posting")
    window.history.replaceState(null, "", address)
  }, [answered])
  return [posting, setPosting]
}
