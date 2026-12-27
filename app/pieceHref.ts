// Links to a piece's page that say which page opened it, so the piece page's
// back button (app/item/[id]/page.tsx) goes back there, to Analytics or an
// outfit, rather than to the closet. The closet's own tiles don't need one:
// the closet is where the back button goes when nothing says otherwise.

export function pieceHref(id: string, from?: string): string {
  return from ? `/item/${id}?from=${encodeURIComponent(from)}` : `/item/${id}`
}

// The page a piece page's `from` names, if it's one of this app's own: a
// path on this site, never another site's address (//other.site and
// /\other.site both leave it).
export function backPath(from: string | null | undefined): string | null {
  return from && /^\/(?![/\\])/.test(from) ? from : null
}
