"use client"

import type { CSSProperties } from "react"
import { MODEL_PART_PATHS, MODEL_PARTS_SIZE } from "./outfitModelParts"

// The line drawing on the outfit builder. It's one picture per part of an
// outfit, stacked: your sketch, cut along each garment (public/outfit-model/).
// The part being picked is lit, so you can see where on the body a piece
// goes; any other part with a piece picked is a shade lighter than the rest,
// so you can see what the outfit has so far; the rest of the drawing stays
// one even grey. The face and hands are always drawn, and never lit.
//
// Given onPick, the drawing can be clicked, or tapped: a part picks that part
// (where each part is: components/outfitModelParts.ts).

// An outfit's picture is drawn in light on black, the way the builder draws
// its model in the dark (convex/look.ts). It goes on a dark stage in either
// theme, and is screened over it, so the black drops away and only the
// figure and its glow are left. A touch of contrast first takes the
// near-blacks the model leaves to true black, so no box shows round it.
export const LOOK_BLEND = "contrast-[1.15] mix-blend-screen"

export type ModelPart = "shirt" | "hoodie" | "jacket" | "pants" | "shoes" | "hat" | "chain" | "bag"

// Every picture is the same size (330x885) and lines up with the others.
// The face and hands belong to no part.
const LAYERS: { file: string; part: ModelPart | null }[] = [
  { file: "face", part: null },
  { file: "hands", part: null },
  { file: "shirt", part: "shirt" },
  { file: "hoodie", part: "hoodie" },
  { file: "chain", part: "chain" },
  { file: "jacket", part: "jacket" },
  { file: "pants", part: "pants" },
  { file: "shoes", part: "shoes" },
  { file: "hat", part: "hat" },
  { file: "bag", part: "bag" },
]

const PARTS = Object.keys(MODEL_PART_PATHS) as ModelPart[]

export function OutfitModel({
  lit,
  worn,
  label,
  className,
  style,
  onPick,
}: {
  // The parts being picked (the accessories are two: the chain and the bag),
  // or null for the whole outfit.
  lit: readonly ModelPart[] | null
  worn: (part: ModelPart) => boolean
  label: string
  // Set the height (or position it); the width follows the drawing.
  className?: string
  style?: CSSProperties
  // A part clicked or tapped on the drawing.
  onPick?: (part: ModelPart) => void
}) {
  return (
    <div role="img" aria-label={label} className={className} style={{ ...style, aspectRatio: "330 / 885" }}>
      <div className="relative h-full w-full">
        {LAYERS.map((layer) => {
          // Three looks. Lit: the part being picked (whether or not anything
          // is picked for it yet; the caption says which), or, for the whole
          // outfit, every part with something picked. Picked: any other part
          // with something picked (model-picked in app/globals.css). And one
          // plain grey for the rest.
          const picked = layer.part !== null && worn(layer.part)
          const on = layer.part !== null && (lit === null ? picked : lit.includes(layer.part))
          return (
            <img
              key={layer.file}
              src={`/outfit-model/${layer.file}.png`}
              alt=""
              draggable={false}
              className={`pointer-events-none absolute inset-0 h-full w-full select-none transition-[opacity,filter] duration-300 ${
                on ? "model-lit" : picked ? "model-picked" : ""
              }`}
              // model-picked sets its own, which differs by theme.
              style={on ? { opacity: 1 } : picked ? undefined : { opacity: 0.55 }}
            />
          )
        })}
        {onPick && (
          // A shape over each part, see-through, to click. Each part is also
          // a row (or a tab) beside the drawing, so these are for the pointer
          // only, and out of the way of the keyboard and screen readers.
          <svg
            aria-hidden
            viewBox={`0 0 ${MODEL_PARTS_SIZE.width} ${MODEL_PARTS_SIZE.height}`}
            preserveAspectRatio="none"
            className="absolute inset-0 h-full w-full"
          >
            {PARTS.map((part) => (
              <path
                key={part}
                data-part={part}
                d={MODEL_PART_PATHS[part]}
                fill="transparent"
                fillRule="evenodd"
                className="cursor-pointer"
                onClick={() => onPick(part)}
              />
            ))}
          </svg>
        )}
      </div>
    </div>
  )
}
