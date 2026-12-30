// Photos that'll be wanted in a moment, loaded before they are: those of the
// pieces beside the one that's open (app/item/[id]/page.web.tsx), the tabs
// beside the closet's (app/page.tsx), and a profile's calendar
// (app/profile/ProfileView.tsx). So that what's swiped to is already there.

// The most that are held on to, so that the browser does too.
const MOST = 40
const held = new Map<string, HTMLImageElement>()

/** Loads these, the first of them first. Any that are here already are left as they are. */
export function loadAhead(photos: (string | null | undefined)[]) {
  for (const url of photos) {
    if (!url) continue
    const image = held.get(url) ?? new Image()
    // The latest asked for is the last to go.
    held.delete(url)
    held.set(url, image)
    if (image.src) continue
    image.onerror = () => held.delete(url)
    image.src = url
  }
  for (const oldest of held.keys()) {
    if (held.size <= MOST) break
    held.delete(oldest)
  }
}
