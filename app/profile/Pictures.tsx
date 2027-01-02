"use client"

import { useRef, useState, type UIEvent } from "react"
import { smallBack, smallFront } from "../smallPhotos"
import { postTitle, type Post } from "./Post"

// What a post's pictures share wherever they're swiped through: a profile's
// posts (./PostsView.tsx), and a piece's front and back on the feed, in its
// card and once it's opened.

/** Pictures side by side, swiped through: what goes on the box they're in, which one's showing, and going to another. */
export function useStrip() {
  const ref = useRef<HTMLDivElement>(null)
  const [at, setAt] = useState(0)
  return {
    strip: {
      ref,
      onScroll: ({ currentTarget: { scrollLeft, clientWidth } }: UIEvent<HTMLDivElement>) => setAt(Math.round(scrollLeft / Math.max(1, clientWidth))),
      className: "no-scrollbar flex h-full w-full snap-x snap-mandatory overflow-x-auto overflow-y-hidden",
    },
    at,
    go: (to: number) => ref.current?.scrollTo({ left: to * ref.current.clientWidth, behavior: "smooth" }),
  }
}

/** A piece's photos, front and back, the one its tile shows first. */
export function sidesOf(post: Extract<Post, { kind: "PIECE" }>) {
  const order = post.backFirst || !post.frontImageUrl ? (["back", "front"] as const) : (["front", "back"] as const)
  return order.flatMap((side) => {
    const url = side === "back" ? post.backImageUrl : post.frontImageUrl
    return url
      ? [{ side, url, small: side === "back" ? smallBack(post) : smallFront(post), flip: post.needsFlip && side === "front", alt: `${postTitle(post)}${side === "back" ? " (back)" : ""}` }]
      : []
  })
}

/** A photo as its tile has it, and in full over that once it's asked for and here. */
export function Photo({ small, full, flip, alt }: { small: string | null; full: string | null; flip?: boolean; alt: string }) {
  // Once asked for, it stays.
  const [asked, setAsked] = useState(full)
  if (full && full !== asked) setAsked(full)
  const [here, setHere] = useState<string | null>(null)
  const place = `absolute inset-0 h-full w-full scale-108 object-contain p-[3%] ${flip ? "-scale-x-108" : ""}`
  return (
    <>
      {small && <img src={small} alt={alt} loading="lazy" draggable={false} className={place} />}
      {asked && asked !== small && (
        <img src={asked} alt="" draggable={false} onLoad={() => setHere(asked)} className={`${place} transition-opacity duration-200 ${here === asked ? "" : "opacity-0"}`} />
      )}
    </>
  )
}

// The most dots there are, before those furthest off are smaller, and then not there.
const DOTS = 5

/** Which of them is showing. `onPhoto`: over one that fills its tile, which can be any colour. */
export function Dots({ of, at, onPhoto = false, className = "h-7" }: { of: number; at: number; onPhoto?: boolean; className?: string }) {
  const start = Math.max(0, Math.min(at - Math.floor(DOTS / 2), of - DOTS))
  const last = start + DOTS - 1
  return (
    <div aria-hidden className={`flex items-center justify-center ${className}`}>
      {Array.from({ length: of }, (_, i) => {
        const off = Math.max(start - i, i - last)
        const size = off > 0 ? "w-0 opacity-0" : (i === start && start > 0) || (i === last && last < of - 1) ? "w-3 *:scale-60" : "w-3"
        return (
          <span key={i} className={`flex justify-center transition-[width,opacity] duration-300 ${size}`}>
            <span className={`h-1.5 w-1.5 shrink-0 rounded-full transition-[scale,background-color] duration-300 ${
                onPhoto ? (i === at ? "bg-white" : "bg-white/50") : i === at ? "bg-black dark:bg-white" : "bg-black/25 dark:bg-white/30"
              }`} />
          </span>
        )
      })}
    </div>
  )
}
