"use client"

import { useLayoutEffect, useRef, useState, type ReactNode } from "react"
import Link from "next/link"
import { api } from "@/convex/_generated/api"
import { useDeviceMutation } from "@/contexts/device"
import { Sheet } from "@/components/Sheet"
import { ChevronLeftIcon, GridIcon, PencilIcon, TrashIcon } from "@/components/icons"
import { pageOf } from "../address"
import { EditPost } from "./EditPost"
import type { Post } from "./Post"
import { note, Problem, softButton, useAttempt } from "./parts"

// POST OPTIONS: your own post's •••, as a sheet like OUTFIT OPTIONS. EDIT POST
// and REMOVE POST, which asks first, are in it too, each coming in from the
// right and going back to the left, as the feed's tabs do, while the sheet
// grows or shrinks to them.
type Page = "options" | "edit" | "remove"
const TITLES = { options: "POST OPTIONS", edit: "EDIT POST", remove: "REMOVE POST" }

export function PostOptions({
  post,
  from = `/profile#post-${post._id}`,
  onRemoved,
  onClose,
}: {
  post: Post
  /** Where its piece goes back to. */
  from?: string
  onRemoved: () => void
  onClose: () => void
}) {
  const remove = useDeviceMutation(api.posts.remove)
  const { busy, problem, attempt } = useAttempt()
  const [page, setPage] = useState<Page>("options")
  const row = "flex min-h-[56px] w-full items-center gap-5 text-left text-[12.5px] tracking-[0.16em] transition-colors"
  const plain = `${row} text-black/85 hover:text-black dark:text-white/85 dark:hover:text-white`
  const back = () => setPage("options")
  return (
    <Sheet title={TITLES[page]} onClose={onClose}>
      {(close) => (
        <Pages page={page} first="options">
          {page === "edit" ? (
            <EditPost post={post} onBack={back} onSaved={close} />
          ) : page === "remove" ? (
            <div data-swipe className="flex flex-col gap-5 pb-1">
              <BackButton onClick={back}>POST OPTIONS</BackButton>
              <p className={note}>Remove this post, and its likes and ratings? It stays in your closet.</p>
              <Problem>{problem}</Problem>
              <span className="flex gap-2">
                <button
                  type="button"
                  disabled={busy !== null}
                  onClick={async () => {
                    if (await attempt("remove", () => remove({ id: post._id }))) onRemoved()
                  }}
                  className="flex h-12 flex-1 items-center justify-center rounded-lg bg-red-600 text-[11px] tracking-[0.14em] text-white disabled:opacity-40"
                >
                  {busy ? "REMOVING…" : "REMOVE"}
                </button>
                <button type="button" onClick={close} className={`${softButton} h-12! flex-1 px-0!`}>
                  KEEP IT
                </button>
              </span>
            </div>
          ) : (
            <div className="flex flex-col pb-1">
              <button type="button" onClick={() => setPage("edit")} className={plain}>
                <PencilIcon className="h-[22px] w-[22px] shrink-0" />
                EDIT POST
              </button>
              {post.source && (
                <Link href={post.kind === "PIECE" ? pageOf("item", post.source, { from }) : pageOf("outfit", post.source)} className={plain}>
                  <GridIcon className="h-[22px] w-[22px] shrink-0" />
                  OPEN IN YOUR CLOSET
                </Link>
              )}
              <button type="button" onClick={() => setPage("remove")} className={`${row} text-red-600 hover:text-red-700 dark:text-red-400 dark:hover:text-red-300`}>
                <TrashIcon className="h-[22px] w-[22px] shrink-0" />
                REMOVE POST
              </button>
            </div>
          )}
        </Pages>
      )}
    </Sheet>
  )
}

export function BackButton({ onClick, children }: { onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      data-back
      onClick={onClick}
      className="-ml-1.5 flex min-h-9 items-center gap-1 self-start text-[10px] tracking-[0.2em] text-black/55 hover:text-black dark:text-white/55 dark:hover:text-white"
    >
      <ChevronLeftIcon className="h-4 w-4" />
      {children}
    </button>
  )
}

/** A sheet's pages, one at a time: `first`, and the ones it goes to from there. */
function Pages({ page, first, children }: { page: string; first: string; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null)
  // Whether it's gone anywhere yet: the first is just there as the sheet rises.
  const [was, setWas] = useState(page)
  const [moved, setMoved] = useState(false)
  if (page !== was) {
    setWas(page)
    setMoved(true)
  }
  const last = useRef({ page, height: 0 })
  useLayoutEffect(() => {
    const now = box.current
    if (!now) return
    const { height } = last.current
    const next = now.offsetHeight
    if (last.current.page !== page && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      now.animate([{ height: `${height}px` }, { height: `${next}px` }], { duration: 340, easing: "cubic-bezier(0.32, 0.72, 0, 1)" })
    }
    last.current = { page, height: next }
  }, [page])
  return (
    // Cut off at the sheet's sides, not at its own, where a box's outline is.
    <div ref={box} className="-mx-5 shrink-0 overflow-clip px-5 sm:-mx-7 sm:px-7">
      <div key={page} className={!moved ? "" : page === first ? "tab-from-left" : "tab-from-right"}>
        {children}
      </div>
    </div>
  )
}
