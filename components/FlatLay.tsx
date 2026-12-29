"use client"

import { useState, type ReactNode } from "react"
import { arrangeFlatLay } from "@/app/outfits/flatLay"
import { smallFront } from "@/app/smallPhotos"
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
//
// `picture` is the same thing already drawn, as one picture (app/smallPhotos.ts),
// and shown instead when there is one: one small download rather than one for
// every piece.
export type FlatLayInput = {
  _id: string
  frontImageUrl: string | null
  // Its small copy, once it has one: plenty for the size it is here.
  frontSmallUrl?: string | null
  category?: string | null
  subcategory?: string | null
  slot?: string | null
  needsFlip?: boolean | null
}

export function FlatLay({
  pieces,
  picture,
  label,
  lit,
  moving = false,
}: {
  pieces: FlatLayInput[]
  picture?: string | null
  label: string
  lit?: ReadonlySet<string> | null
  moving?: boolean
}) {
  // Laid out here, it stays that way while it's on the page: a picture made
  // of it meanwhile looks no different, and is there the next time.
  const [laidOut, setLaidOut] = useState(!picture)
  if (!picture && !laidOut) setLaidOut(true)
  const drawn = picture && !laidOut ? picture : null
  const boundsOf = usePhotoBounds(
    drawn
      ? []
      : pieces.flatMap((piece) => {
          const url = smallFront(piece)
          return url ? [url] : []
        })
  )
  // A small copy that's made while the photo itself is on show here takes
  // over once it's been measured too, so nothing blinks.
  const photoOf = (piece: FlatLayInput) =>
    piece.frontSmallUrl && piece.frontImageUrl && !boundsOf(piece.frontSmallUrl) && boundsOf(piece.frontImageUrl)
      ? piece.frontImageUrl
      : smallFront(piece)
  if (drawn) {
    return (
      <Board label={label}>
        <Drawn key={drawn} url={drawn} />
      </Board>
    )
  }
  const placed = arrangeFlatLay(
    pieces.flatMap((piece) => {
      const url = photoOf(piece)
      return url
        ? [
            {
              id: piece._id,
              url,
              category: piece.category,
              subcategory: piece.subcategory,
              slot: piece.slot,
              flip: piece.needsFlip,
              bounds: boundsOf(url),
            },
          ]
        : []
    })
  )
  if (placed.length === 0) return null
  const measured = placed.every((piece) => boundsOf(piece.url) !== undefined)

  // Each piece keyed by its id, and which of its copies it is (a pair of
  // shoes is one photo twice), so it keeps its element as the outfit
  // changes around it, and can glide from where it was.
  const copies = new Map<string, number>()
  return (
    <Board label={label}>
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
    </Board>
  )
}

function Board({ label, children }: { label: string; children: ReactNode }) {
  return (
    // The layout's worked out for a 4:5 board, so it's drawn in one, as big
    // as fits and centred, whatever shape its box is: an outfit's page has
    // a wider one on a wide screen, and laid out across all of it the
    // pieces came out stretched.
    // Without a label, what's beside it already says what it is.
    <div role={label ? "img" : undefined} aria-label={label || undefined} aria-hidden={label ? undefined : true} className="flex h-full w-full items-center justify-center [container-type:size]">
      {/* isolate: its pieces are stacked among themselves, under anything
          over it (the ••• on an outfit's card). Clipped: a photo with a
          wide empty margin can reach past the edge. */}
      <div className="relative isolate h-[min(100cqh,125cqw)] w-[min(100cqw,80cqh)] shrink-0 overflow-hidden">{children}</div>
    </div>
  )
}

/** The outfit already drawn, fading in once it's loaded, as its pieces do. */
function Drawn({ url }: { url: string }) {
  const [loaded, setLoaded] = useState(false)
  return (
    <img
      // One that was loaded already may never say so again.
      ref={(image) => {
        if (image?.complete && !loaded) setLoaded(true)
      }}
      src={url}
      alt=""
      draggable={false}
      onLoad={() => setLoaded(true)}
      className={`flat-lay-piece absolute inset-0 h-full w-full object-contain transition-opacity duration-200 ${loaded ? "" : "opacity-0"}`}
    />
  )
}
