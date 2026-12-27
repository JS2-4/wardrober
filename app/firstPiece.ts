// Whether the closet has a piece of its own yet, rather than only the example
// pieces a first visit opens on (convex/examples.ts) or nothing at all. A
// piece still on its way in counts: it's yours, just not saved yet. Until
// there is one, ADD ITEM opens on how to photograph a piece
// (./FirstPhotoTutorial.tsx).
export function hasOwnPiece(items: readonly { example?: boolean }[], pendingUploads: number): boolean {
  return pendingUploads > 0 || items.some((item) => item.example !== true)
}
