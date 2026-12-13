"use client"

import { useMemo } from "react"
import { arrangeFlatLay } from "@/app/outfits/flatLay"

// An outfit's picture for now: its pieces' own photos laid out flat, as if
// worn (app/outfits/flatLay.ts arranges them). It fills its box, which is
// 4:5 wherever it's used, on whatever's behind it, light or dark. null when
// none of the pieces has a photo, so the caller can show something else.
export type FlatLayInput = {
  _id: string
  frontImageUrl: string | null
  category?: string | null
  subcategory?: string | null
  slot?: string | null
  needsFlip?: boolean | null
}

export function FlatLay({ pieces, label }: { pieces: FlatLayInput[]; label: string }) {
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

  return (
    // isolate: its pieces are stacked among themselves, under anything over it
    // (the ••• on an outfit's card).
    <div role="img" aria-label={label} className="relative isolate h-full w-full">
      {placed.map((piece, i) => (
        <img
          key={`${piece.id}-${i}`}
          src={piece.url}
          alt=""
          draggable={false}
          data-role={piece.role}
          className={`flat-lay-piece absolute object-contain ${piece.behind ? "flat-lay-behind" : ""}`}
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
      ))}
    </div>
  )
}
