import { useEffect, ViewTransition } from "react"

// Those that are on the page and may fly from it, by id.
const here = new Map<string, number>()

/**
 * Whether one of this id is on the page that's open: asked by the one it'll
 * fly to, as its page is first drawn, so that it's just there rather than
 * fading in where the photo lands.
 */
export const isHere = (id: string) => here.has(id)

/**
 * A piece's photo that flies as its page opens, from where it was to where it
 * is there, and back: from its closet tile, an outfit's pictures, or the
 * pieces another goes with. `id` is the piece's, or null while it stays put.
 *
 * What's in it has to be one element, and square, with the photo in the
 * middle: the two are laid over each other on the way, and in frames of
 * different shapes they'd show as two. Only one of a piece can be on a page.
 *
 * An outfit's picture flies too, between its card and its page, in the 4:5 of
 * its board (./FlatLay.tsx).
 *
 * `onShow` is false while it's there but can't be seen, as a picture that's
 * been swiped past: it's nothing to fly from.
 */
export function FlyingPhoto({ id, onShow = true, children }: { id: string | null; onShow?: boolean; children: React.ReactNode }) {
  useEffect(() => {
    if (id === null || !onShow) return
    here.set(id, (here.get(id) ?? 0) + 1)
    return () => {
      const others = here.get(id)! - 1
      if (others > 0) here.set(id, others)
      else here.delete(id)
    }
  }, [id, onShow])
  return (
    // Put up afresh when it changes: React only takes note of who has a name as
    // they come and go.
    <ViewTransition key={id} name={id === null ? "auto" : `item-image-${id}`} share={onShow ? "flying-photo" : "none"} default="none">
      {children}
    </ViewTransition>
  )
}

/**
 * For the `onLoad` of a photo in one. Without any, React has the whole page
 * wait for it to load, with nothing on it meanwhile, and then it doesn't fly.
 * It's the photo that's on the screen already, so there's nothing to wait for.
 */
export const dontWait = () => {}

/**
 * Whether one may fly at all. Not after a swipe: the page has already gone, and
 * the photo would come back from off the screen. Without this, React puts the
 * next page up as a browser that can't do it would.
 */
export function letPhotosFly(yes: boolean) {
  if (yes) delete (document as { startViewTransition?: unknown }).startViewTransition
  else Object.defineProperty(document, "startViewTransition", { configurable: true, value: undefined })
}
