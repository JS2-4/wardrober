"use client"

import { useLayoutEffect, useRef, useState, type MouseEvent, type ReactNode, type RefObject } from "react"
import { ChevronLeftIcon, ChevronRightIcon, HangerDrawing } from "@/components/icons"
import { Skeleton, SkeletonPage } from "@/components/Skeleton"
import { quiet } from "@/components/swiping"
import { note } from "../profile/parts"
import { left } from "./left"

// The feed's posts side by side, newest first, with FEED LAYOUT on HORIZONTAL
// (contexts/feedLayout.ts): each is who it's from and its picture, and the next
// one shows past it. It opens where it was left (./left.ts).

// As tall as there's room for under the week and over the bar along the
// bottom, a third taller than it's wide and more, but never the whole width of
// the page, so there's always some of the next one. On a screen that's too
// short for that, the page scrolls down to the rest of it.
const room = "[--card:clamp(216px,min(66vw,calc((100dvh-env(safe-area-inset-top,0px)-max(10px,calc(env(safe-area-inset-bottom,0px)-14px))-408px)*0.6667)),360px)]"
// The first is level with the week over it.
const strip = `${room} no-scrollbar flex snap-x snap-mandatory gap-3.5 overflow-x-auto overflow-y-hidden px-[max(1.25rem,calc(50%-260px))] scroll-px-[max(1.25rem,calc(50%-260px))] pt-3`

const startOf = (box: HTMLElement) => parseFloat(getComputedStyle(box).paddingLeft)
/** How far across a post is from where the first one starts. */
const fromStart = (card: Element, box: HTMLElement) => card.getBoundingClientRect().left - box.getBoundingClientRect().left - startOf(box)

export function Across<T extends { _id: string }>({
  posts,
  back,
  more,
  end,
  children,
}: {
  posts: T[]
  /** Those that are just there, rather than coming in. */
  back: Set<string>
  more: boolean
  end: RefObject<HTMLDivElement | null>
  children: (post: T, open: boolean, press: (event: MouseEvent) => void) => ReactNode
}) {
  const box = useRef<HTMLUListElement>(null)
  // The one whose details are out.
  const [open, setOpen] = useState<string | null>(null)
  const [ends, setEnds] = useState({ first: true, last: false })

  // Whenever they're drawn, the one you were looking at goes back to where it
  // was, as down the page (./PostsTab.tsx).
  useLayoutEffect(() => {
    const at = left.posts.across
    const same = at && box.current?.querySelector(`[data-post="${at.id}"]`)
    if (same) box.current!.scrollLeft += fromStart(same, box.current!) - at.from
  }, [posts])

  function onScroll() {
    const strip = box.current!
    const first = strip.scrollLeft <= 20
    setEnds({ first, last: strip.scrollLeft + strip.clientWidth >= strip.scrollWidth - 20 })
    left.posts.across = null
    if (first) return
    for (const card of strip.querySelectorAll<HTMLElement>("[data-post]")) {
      const from = fromStart(card, strip)
      if (from + card.clientWidth > 0) return void (left.posts.across = { id: card.dataset.post!, from })
    }
  }

  const go = (by: 1 | -1) => {
    const strip = box.current!
    const card = strip.querySelector<HTMLElement>("[data-post]")
    if (card) strip.scrollBy({ left: by * (card.offsetWidth + 14), behavior: quiet() ? "instant" : "smooth" })
  }
  function press(post: T, { currentTarget }: MouseEvent) {
    setOpen(open === post._id ? null : post._id)
    // One that's only part-way in, or under the bar along the bottom, comes in
    // the rest of the way.
    if (open !== post._id) currentTarget.closest("[data-post]")?.scrollIntoView({ behavior: quiet() ? "instant" : "smooth", block: "nearest", inline: "start" })
  }

  const arrow =
    "absolute top-1/2 hidden h-10 w-10 items-center justify-center rounded-full bg-white/85 text-black shadow-sm backdrop-blur transition-opacity duration-200 disabled:opacity-0 [@media(hover:hover)]:flex dark:bg-neutral-800/85 dark:text-white"
  return (
    <div className="relative">
      <ul ref={box} data-across onScroll={onScroll} className={strip}>
        {posts.map((post, i) => (
          <li key={post._id} data-post={post._id} className="shrink-0 scroll-mb-28 snap-start snap-always">
            <div className={back.has(post._id) ? "" : "rise-in"} style={{ animationDelay: `${Math.min(i, 3) * 90}ms` }}>
              {children(post, open === post._id, (event) => press(post, event))}
            </div>
          </li>
        ))}
        <li className="flex w-[calc(var(--card)*0.7)] shrink-0 snap-start items-center justify-center pt-[46px]">
          <div ref={end} />
          {more ? (
            <span role="status">
              <span className="sr-only">Loading more</span>
              <HangerDrawing className="breathe w-11" />
            </span>
          ) : (
            <p className={`${note} text-center`}>You&apos;re all caught up.</p>
          )}
        </li>
      </ul>
      <button type="button" onClick={() => go(-1)} disabled={ends.first} aria-label="The posts before" className={`${arrow} left-3`}>
        <ChevronLeftIcon className="h-5 w-5" />
      </button>
      <button type="button" onClick={() => go(1)} disabled={ends.last} aria-label="The posts after" className={`${arrow} right-3`}>
        <ChevronRightIcon className="h-5 w-5" />
      </button>
    </div>
  )
}

export const LoadingAcross = () => (
  <SkeletonPage label="Loading your feed" className={`${strip} overflow-hidden`}>
    {[0, 1, 2].map((i) => (
      <span key={i} className="rise-in flex w-[var(--card)] shrink-0 flex-col gap-1" style={{ animationDelay: `${180 + i * 90}ms` }}>
        <span className="flex h-[42px] items-center gap-2.5">
          <Skeleton className="h-8 w-8 rounded-full" />
          <Skeleton className="h-2.5 w-24 rounded-full" />
        </span>
        <span className="relative block">
          <Skeleton className="aspect-[2/3] w-full rounded-2xl" />
          <span className="absolute inset-0 flex items-center justify-center">
            <HangerDrawing className="breathe w-[22%]" />
          </span>
        </span>
      </span>
    ))}
  </SkeletonPage>
)
