"use client"

import { useRef, useState } from "react"
import { CameraIcon } from "@/components/icons"
import { BANNER_SHAPE } from "../photoPipeline"
import { quietButton, softButton } from "./parts"

// A profile's banner: the wide photo across the top of it, with its name and
// picture along its foot, and the photo fading into the page behind them
// (./ProfileView.tsx). Here's the photo, and choosing one in EDIT PROFILE
// (./ProfileForm.tsx).

/** The banner's photo, coming in once it's loaded, and the fade over it that its name's read on. */
export function BannerPhoto({ url }: { url: string }) {
  const [loaded, setLoaded] = useState(false)
  return (
    <>
      <img
        // One that was loaded already may never say so again.
        ref={(image) => {
          if (image?.complete && !loaded) setLoaded(true)
        }}
        src={url}
        alt=""
        draggable={false}
        onLoad={() => setLoaded(true)}
        className={`absolute inset-0 h-full w-full rounded-[inherit] object-cover transition-opacity duration-300 ${loaded ? "" : "opacity-0"}`}
      />
      <span
        aria-hidden
        className="pointer-events-none absolute inset-0 bg-linear-to-t from-white from-3% via-white/75 via-30% to-white/0 to-66% dark:from-neutral-950 dark:via-neutral-950/75 dark:to-neutral-950/0"
      />
    </>
  )
}

/** A photo just chosen for it, and which part of it is to show (bannerJpeg, ../photoPipeline.ts). */
export type NewBanner = { file: Blob; at: number }

/**
 * The banner in EDIT PROFILE: the one there is (`url`), or one that's just been
 * chosen (`chosen`), which is dragged in its frame to pick the part that shows.
 */
export function BannerField({
  url,
  chosen,
  onChoose,
  onMove,
  onRemove,
}: {
  url: string | null
  chosen: NewBanner | null
  onChoose: (file: File) => void
  onMove: (at: number) => void
  onRemove: () => void
}) {
  const input = useRef<HTMLInputElement>(null)
  return (
    <div className="flex flex-col gap-3">
      <div className="relative aspect-[2/1] w-full overflow-hidden rounded-lg bg-black/[0.035] dark:bg-white/[0.06]">
        {url ? (
          chosen ? (
            <Placed key={url} url={url} at={chosen.at} onMove={onMove} />
          ) : (
            <img src={url} alt="Your banner" draggable={false} className="h-full w-full object-cover" />
          )
        ) : (
          <button
            type="button"
            onClick={() => input.current?.click()}
            className="flex h-full w-full items-center justify-center gap-2 rounded-lg border border-dashed border-black/25 text-[11px] tracking-[0.14em] text-black/65 transition-colors hover:border-black/50 hover:text-black dark:border-white/25 dark:text-white/65 dark:hover:border-white/50 dark:hover:text-white"
          >
            <CameraIcon className="h-4 w-4" />
            ADD A BANNER
          </button>
        )}
      </div>
      {url && (
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => input.current?.click()} className={`${softButton} gap-2`}>
            <CameraIcon className="h-4 w-4" />
            CHANGE BANNER
          </button>
          <button type="button" onClick={onRemove} className={`${quietButton} px-2`}>
            REMOVE
          </button>
        </div>
      )}
      {/* Emptied after each pick, so the same photo counts again. */}
      <input
        ref={input}
        type="file"
        accept="image/*"
        className="hidden"
        aria-label="Profile banner"
        onChange={(event) => {
          const file = event.target.files?.[0]
          event.target.value = ""
          if (file) onChoose(file)
        }}
      />
    </div>
  )
}

const clamped = (at: number) => Math.min(1, Math.max(0, at))

/** The photo in its frame, moved along whichever way there's more of it than shows. */
function Placed({ url, at, onMove }: { url: string; at: number; onMove: (at: number) => void }) {
  // Its width over its height, once it's loaded.
  const [shape, setShape] = useState<number | null>(null)
  const from = useRef<{ x: number; y: number; at: number } | null>(null)
  const sideways = shape !== null && shape > BANNER_SHAPE
  // How much of it there is past the frame, as a share of the frame.
  const past = shape === null ? 0 : sideways ? shape / BANNER_SHAPE - 1 : BANNER_SHAPE / shape - 1
  const moves = past > 0.01
  return (
    <>
      <div
        role={moves ? "slider" : undefined}
        tabIndex={moves ? 0 : undefined}
        aria-label={moves ? "Which part of the photo shows" : undefined}
        aria-valuemin={moves ? 0 : undefined}
        aria-valuemax={moves ? 100 : undefined}
        aria-valuenow={moves ? Math.round(at * 100) : undefined}
        aria-orientation={moves ? (sideways ? "horizontal" : "vertical") : undefined}
        onKeyDown={(event) => {
          const by = { ArrowUp: -0.05, ArrowLeft: -0.05, ArrowDown: 0.05, ArrowRight: 0.05 }[event.key]
          if (!moves || by === undefined) return
          event.preventDefault()
          onMove(clamped(at + by))
        }}
        onPointerDown={(event) => {
          if (!moves) return
          event.currentTarget.setPointerCapture(event.pointerId)
          from.current = { x: event.clientX, y: event.clientY, at }
        }}
        onPointerMove={(event) => {
          if (!from.current) return
          const frame = event.currentTarget.getBoundingClientRect()
          const dragged = sideways ? (event.clientX - from.current.x) / frame.width : (event.clientY - from.current.y) / frame.height
          onMove(clamped(from.current.at - dragged / past))
        }}
        onPointerUp={() => void (from.current = null)}
        onPointerCancel={() => void (from.current = null)}
        className={`h-full w-full ${moves ? "cursor-grab touch-none -outline-offset-2 active:cursor-grabbing" : ""}`}
      >
        <img
          src={url}
          alt="Your new banner"
          draggable={false}
          onLoad={({ currentTarget: { naturalWidth, naturalHeight } }) => setShape(naturalWidth / naturalHeight || null)}
          className="pointer-events-none h-full w-full object-cover select-none"
          style={{ objectPosition: `${at * 100}% ${at * 100}%` }}
        />
      </div>
      {moves && (
        <span aria-hidden className="pointer-events-none absolute inset-x-0 bottom-2.5 flex justify-center">
          <span className="rounded-full bg-black/55 px-3 py-1.5 text-[9px] tracking-[0.16em] text-white">DRAG TO CHOOSE WHAT SHOWS</span>
        </span>
      )}
    </>
  )
}
