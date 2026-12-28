"use client"

import { arrangeFlatLay } from "@/app/outfits/flatLay"
import { usePhotoBounds } from "./photoBounds"

// An outfit's picture for now: its pieces' own photos laid out flat, as if
// worn (app/outfits/flatLay.ts arranges them). It fills its box, which is
// 4:5 wherever it's used, on whatever's behind it, light or dark. null when
// none of the pieces has a photo, so the caller can show something else.
//
// The outfit builder's live preview adds two things: `lit`, the pieces of
// the row being picked, which get a bright aura, and `moving`, which glides
// each piece to its new place when the outfit changes (a hoodie added puts
// it on top and the shirt beside) and fades a new piece in.
//
// Each piece is sized by the garment in its photo, measured in the browser
// (./photoBounds.ts), since photos aren't all framed alike. Where one goes
// depends on the shapes of the rest, so they all show together, once every
// photo's measured (straight away when they were before), and none jumps to
// its place. In the builder, where they glide, each shows once its own is.
export type FlatLayInput = {
  _id: string
  frontImageUrl: string | null
  category?: string | null
  subcategory?: string | null
  slot?: string | null
  needsFlip?: boolean | null
}

export function FlatLay({
  pieces,
  label,
  lit,
  moving = false,
}: {
  pieces: FlatLayInput[]
  label: string
  lit?: ReadonlySet<string> | null
  moving?: boolean
}) {
  const boundsOf = usePhotoBounds(pieces.flatMap((piece) => (piece.frontImageUrl ? [piece.frontImageUrl] : [])))
  const placed = arrangeFlatLay(
    pieces.flatMap((piece) =>
      piece.frontImageUrl
        ? [
            {
              id: piece._id,
              url: piece.frontImageUrl,
              category: piece.category,
              subcategory: piece.subcategory,
              slot: piece.slot,
              flip: piece.needsFlip,
              bounds: boundsOf(piece.frontImageUrl),
            },
          ]
        : []
    )
  )
  if (placed.length === 0) return null
  const measured = placed.every((piece) => boundsOf(piece.url) !== undefined)

  // Each piece keyed by its id, and which of its copies it is (a pair of
  // shoes is one photo twice), so it keeps its element as the outfit
  // changes around it, and can glide from where it was.
  const copies = new Map<string, number>()
  return (
    // The layout's worked out for a 4:5 board, so it's drawn in one, as big
    // as fits and centred, whatever shape its box is: an outfit's page has
    // a wider one on a wide screen, and laid out across all of it the
    // pieces came out stretched.
    <div role="img" aria-label={label} className="flex h-full w-full items-center justify-center [container-type:size]">
      {/* isolate: its pieces are stacked among themselves, under anything
          over it (the ••• on an outfit's card). Clipped: a photo with a
          wide empty margin can reach past the edge. */}
      <div className="relative isolate h-[min(100cqh,125cqw)] w-[min(100cqw,80cqh)] shrink-0 overflow-hidden">
        {placed.map((piece) => {
          const copy = copies.get(piece.id) ?? 0
          copies.set(piece.id, copy + 1)
          return (
            <img
              key={`${piece.id}-${copy}`}
              src={piece.url}
              alt=""
              draggable={false}
              data-role={piece.role}
              className={`flat-lay-piece absolute object-contain transition-opacity duration-200 ${
                piece.behind ? "flat-lay-behind" : ""
              } ${moving ? "flat-lay-moving" : ""} ${lit?.has(piece.id) ? "flat-lay-lit" : ""} ${
                (moving ? boundsOf(piece.url) !== undefined : measured) ? "" : "opacity-0"
              }`}
              style={{
                left: `${(piece.image ?? piece).left}%`,
                top: `${(piece.image ?? piece).top}%`,
                width: `${(piece.image ?? piece).width}%`,
                height: `${(piece.image ?? piece).height}%`,
                zIndex: piece.z,
                // A photo drawn whole is its own shape already; fitting it
                // too means it can never be stretched.
                objectPosition: piece.image ? "50% 50%" : piece.position,
                transform: [piece.rotate ? `rotate(${piece.rotate}deg)` : "", piece.flip ? "scaleX(-1)" : ""].join(" ").trim() || undefined,
              }}
            />
          )
        })}
      </div>
    </div>
  )
}
