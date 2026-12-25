"use client"

import { useMemo } from "react"
import { arrangeFlatLay } from "@/app/outfits/flatLay"

// An outfit's picture for now: its pieces' own photos laid out flat, as if
// worn (app/outfits/flatLay.ts arranges them). It fills its box, which is
// 4:5 wherever it's used, on whatever's behind it, light or dark. null when
// none of the pieces has a photo, so the caller can show something else.
//
// The outfit builder's live preview adds two things: `lit`, the pieces of
// the row being picked, which get a bright aura, and `moving`, which glides
// each piece to its new place when the outfit changes (a hoodie added puts
// it on top and the shirt beside) and fades a new piece in.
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
  const placed = useMemo(
    () =>
      arrangeFlatLay(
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
                },
              ]
            : []
        )
      ),
    [pieces]
  )
  if (placed.length === 0) return null

  // Each piece keyed by its id, and which of its copies it is (a pair of
  // shoes is one photo twice), so it keeps its element as the outfit
  // changes around it, and can glide from where it was.
  const copies = new Map<string, number>()
  return (
    // isolate: its pieces are stacked among themselves, under anything over it
    // (the ••• on an outfit's card).
    <div role="img" aria-label={label} className="relative isolate h-full w-full">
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
            className={`flat-lay-piece absolute object-contain ${piece.behind ? "flat-lay-behind" : ""} ${
              moving ? "flat-lay-moving" : ""
            } ${lit?.has(piece.id) ? "flat-lay-lit" : ""}`}
            style={{
              left: `${piece.left}%`,
              top: `${piece.top}%`,
              width: `${piece.width}%`,
              height: `${piece.height}%`,
              zIndex: piece.z,
              objectPosition: piece.position,
              transform: [piece.rotate ? `rotate(${piece.rotate}deg)` : "", piece.flip ? "scaleX(-1)" : ""].join(" ").trim() || undefined,
            }}
          />
        )
      })}
    </div>
  )
}
