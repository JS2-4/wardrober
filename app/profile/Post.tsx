"use client"

import { useEffect, useRef, useState } from "react"
import Link from "next/link"
import type { FunctionReturnType } from "convex/server"
import { api } from "@/convex/_generated/api"
import { useDeviceMutation, useDeviceQuery } from "@/contexts/device"
import { FlatLay } from "@/components/FlatLay"
import { Sheet } from "@/components/Sheet"
import { ChevronRightIcon, MoreIcon } from "@/components/icons"
import { categoryDisplayName, PieceRow, Viewer } from "../outfits/OutfitParts"
import { smallBack, smallFront } from "../smallPhotos"
import { pageOf } from "../address"
import { EditPost } from "./EditPost"
import { closePost } from "./openPost"
import { Reactions } from "./Reactions"
import { note, Problem, quietButton, softButton, useAttempt } from "./parts"
import { ReportSheet } from "./Report"

// A post (convex/posts.ts): its tile in a profile's grid, and opened, the
// same for a piece and an outfit, there or on the feed: its picture first,
// then what it is, its caption, what people make of it, and when.

export type Post = NonNullable<FunctionReturnType<typeof api.posts.list>>["posts"][number]
type OutfitPieces = Extract<Post, { kind: "OUTFIT" }>["pieces"]

export const postTitle = (post: Post) => post.name ?? (post.kind === "PIECE" ? post.code : "Untitled outfit")

/** What it is, under its name: "OUTFIT", or a piece's brand and type. */
export const postKind = (post: Post) =>
  post.kind === "OUTFIT" ? "Outfit" : [post.brand, post.subcategory ?? categoryDisplayName(post.category)].filter(Boolean).join(" · ")

/**
 * A piece's photo or an outfit laid flat, filling a tile. Every photo has a
 * margin of its own (12% all round, app/photoProcessing.worker.ts), so it's
 * given next to none here, and a piece is drawn a little over its tile.
 */
export function TilePicture({
  photo,
  flip = false,
  pieces,
  picture,
  label,
}: {
  photo?: string | null
  flip?: boolean
  pieces?: OutfitPieces
  picture?: string | null
  label: string
}) {
  if (pieces) {
    return (
      <span className="absolute inset-[1%]">
        <FlatLay pieces={pieces} picture={picture} label={label} />
      </span>
    )
  }
  return photo ? (
    <img src={photo} alt={label} loading="lazy" className={`absolute inset-0 h-full w-full scale-108 object-contain p-[3%] ${flip ? "-scale-x-108" : ""}`} />
  ) : null
}

export const frontOf = (post: Extract<Post, { kind: "PIECE" }>) => {
  const back = post.backFirst || !post.frontImageUrl
  return { photo: (back && smallBack(post)) || smallFront(post), flip: post.needsFlip && !(back && post.backImageUrl) }
}

export const tileClass =
  "group relative block aspect-[4/5] w-full overflow-hidden bg-black/[0.035] transition-colors hover:bg-black/[0.06] dark:bg-white/[0.05] dark:hover:bg-white/[0.09]"

/** Tags, each in a small pill. */
export function TagPills({ tags }: { tags: string[] }) {
  if (tags.length === 0) return null
  return (
    <ul aria-label="Tags" className="flex flex-wrap gap-1.5">
      {tags.map((tag) => (
        <li key={tag} className="rounded-full border border-black/15 px-2.5 py-[3px] text-[9.5px] tracking-[0.1em] text-black/65 uppercase dark:border-white/20 dark:text-white/70">
          {tag}
        </li>
      ))}
    </ul>
  )
}

export function PostTile({ post, onOpen }: { post: Post; onOpen: () => void }) {
  return (
    // Its own ground, behind all of it, so dark clothes stand out in the dark
    // and light ones in the light. (ProfileView.tsx has the gaps.)
    <button
      type="button"
      onClick={onOpen}
      aria-label={`Open ${postTitle(post)}`}
      className="relative block aspect-[4/5] w-full overflow-hidden bg-[#F3F3F3] transition-colors hover:bg-[#ECECEC] dark:bg-[#191919] dark:hover:bg-[#212121]"
    >
      {post.kind === "OUTFIT" ? <TilePicture pieces={post.pieces} picture={post.pictureUrl} label="" /> : <TilePicture {...frontOf(post)} label="" />}
    </button>
  )
}

/** Its owner's ••• beside the ×: EDIT POST, and REMOVE POST, asked twice. */
function PostMenu({ post, onEdit, onRemoved }: { post: Post; onEdit: () => void; onRemoved: () => void }) {
  const remove = useDeviceMutation(api.posts.remove)
  const { busy, problem, attempt } = useAttempt()
  const [open, setOpen] = useState(false)
  const [sure, setSure] = useState(false)
  const box = useRef<HTMLSpanElement>(null)
  // Closed by a tap anywhere else, or ESC, which leaves the post open.
  useEffect(() => {
    if (!open) return
    const away = (event: PointerEvent) => {
      if (!box.current?.contains(event.target as Node)) setOpen(false)
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return
      event.stopImmediatePropagation()
      setOpen(false)
    }
    document.addEventListener("pointerdown", away)
    document.addEventListener("keydown", onKey, true)
    return () => {
      document.removeEventListener("pointerdown", away)
      document.removeEventListener("keydown", onKey, true)
    }
  }, [open])
  return (
    <span ref={box} className="relative">
      <button
        type="button"
        onClick={() => {
          setSure(false)
          setOpen(!open)
        }}
        aria-label="Post options"
        aria-expanded={open}
        className="flex h-11 w-11 items-center justify-center rounded-full text-black/80 transition-colors hover:bg-black/5 hover:text-black dark:text-white/80 dark:hover:bg-white/10 dark:hover:text-white"
      >
        <MoreIcon className="h-5 w-5" />
      </button>
      {open && (
        <span className="animate-fade-in absolute top-11 right-0 z-20 flex w-60 flex-col rounded-xl border border-black/10 bg-white p-1.5 shadow-lg dark:border-white/15 dark:bg-neutral-800">
          {sure ? (
            <span className="flex flex-col gap-3 p-2.5">
              <span className={note}>Remove this post, and its likes and ratings? It stays in your closet.</span>
              <Problem>{problem}</Problem>
              <span className="flex gap-2">
                <button
                  type="button"
                  disabled={busy !== null}
                  onClick={async () => {
                    if (await attempt("remove", () => remove({ id: post._id }))) onRemoved()
                  }}
                  className="flex h-11 flex-1 items-center justify-center rounded-lg bg-red-600 text-[11px] tracking-[0.14em] text-white disabled:opacity-40"
                >
                  {busy ? "REMOVING…" : "REMOVE"}
                </button>
                <button type="button" onClick={() => setOpen(false)} className={`${softButton} h-11! flex-1 px-0!`}>
                  KEEP IT
                </button>
              </span>
            </span>
          ) : (
            <>
              <button
                type="button"
                onClick={onEdit}
                className="flex h-11 items-center rounded-lg px-3 text-left text-[11px] tracking-[0.14em] transition-colors hover:bg-black/[0.05] dark:hover:bg-white/10"
              >
                EDIT POST
              </button>
              <button
                type="button"
                onClick={() => setSure(true)}
                className="flex h-11 items-center rounded-lg px-3 text-left text-[11px] tracking-[0.14em] text-red-600 transition-colors hover:bg-red-500/10 dark:text-red-400"
              >
                REMOVE POST
              </button>
            </>
          )}
        </span>
      )}
    </span>
  )
}

/**
 * The post that's open: from those the page has, or asked for on its own,
 * when it's older than those or opened from a notification. One that isn't
 * there any more, as when it's just been removed, is taken out of the address.
 */
export function useShownPost(id: string | null, posts: Post[] | undefined): Post | null | undefined {
  const here = id === null ? undefined : posts?.find((post) => post._id === id)
  const fetched = useDeviceQuery(api.posts.one, id !== null && posts && !here ? { id } : "skip")
  const gone = id !== null && !here && fetched === null
  useEffect(() => {
    if (!gone) return
    const timer = setTimeout(closePost)
    return () => clearTimeout(timer)
  }, [gone])
  return id === null ? null : (here ?? fetched)
}

export function PostSheet({
  post,
  canReact,
  onNeedProfile,
  onClose,
}: {
  post: Post
  canReact: boolean
  onNeedProfile: () => void
  onClose: () => void
}) {
  const title = postTitle(post)
  const [reporting, setReporting] = useState(false)
  const [editing, setEditing] = useState(false)
  // In its place, rather than over it.
  if (reporting) return <ReportSheet of={{ post: post._id }} onClose={onClose} />
  return (
    <Sheet
      title={editing ? "EDIT POST" : "POST"}
      onClose={onClose}
      width="sm:w-[520px]"
      action={post.source && !editing ? (close) => <PostMenu post={post} onEdit={() => setEditing(true)} onRemoved={close} /> : undefined}
    >
      {editing && <EditPost post={post} onDone={() => setEditing(false)} />}
      <div className={editing ? "hidden" : "flex flex-col gap-5 pb-1"}>
        {post.kind === "PIECE" ? (
          <PiecePhotos post={post} />
        ) : (
          // Nothing in it links into a closet.
          <div className="flex justify-center">
            <Viewer outfit={{ pieces: post.pieces, pictureUrl: post.pictureUrl }} title={title} selfieUrl={post.selfieUrl} linked={false} />
          </div>
        )}
        <div className="flex flex-col gap-2.5">
          <h3 className="text-[18px] leading-snug tracking-[0.1em] uppercase [overflow-wrap:anywhere]">{title}</h3>
          <p className="text-[11px] tracking-[0.15em] text-black/60 uppercase dark:text-white/60">{postKind(post)}</p>
          {post.kind === "OUTFIT" && <TagPills tags={post.tags} />}
          {post.caption && <p className="as-typed pt-1 text-[15px] leading-relaxed whitespace-pre-line [overflow-wrap:anywhere]">{post.caption}</p>}
          <Reactions post={post} canReact={canReact} onNeedProfile={onNeedProfile} explain />
          <time dateTime={new Date(post.createdAt).toISOString()} className="text-[12px] text-black/55 dark:text-white/50">
            {new Date(post.createdAt).toLocaleDateString(undefined, { month: "long", day: "numeric", year: "numeric" })}
          </time>
          {/* Someone else's. */}
          {!post.source && (
            <button type="button" onClick={() => setReporting(true)} className={`${quietButton} -mb-2 self-start`}>
              REPORT POST
            </button>
          )}
        </div>
        {post.kind === "OUTFIT" && post.pieces.length > 0 && (
          <div className="flex flex-col border-t border-black/10 pt-4 dark:border-white/10">
            <h4 className="pb-1 text-[11px] tracking-[0.18em] text-black/60 dark:text-white/60">PIECES</h4>
            <ul className="w-full">
              {post.pieces.map((piece) => (
                <PieceRow key={piece._id} piece={piece} linked={false} />
              ))}
            </ul>
          </div>
        )}
        {/* Only the closet it's from is told where it is there. */}
        {post.source && (
          <Link
            href={pageOf(post.kind === "PIECE" ? "item" : "outfit", post.source)}
            className="flex min-h-12 items-center justify-between rounded-lg border border-black/15 px-4 text-[12px] tracking-[0.12em] transition-colors hover:border-black/40 dark:border-white/20 dark:hover:border-white/45"
          >
            OPEN IN YOUR CLOSET
            <ChevronRightIcon className="h-4 w-4 text-black/60 dark:text-white/60" />
          </Link>
        )}
      </div>
    </Sheet>
  )
}

function PiecePhotos({ post }: { post: Extract<Post, { kind: "PIECE" }> }) {
  const both = !!post.frontImageUrl && !!post.backImageUrl
  const [side, setSide] = useState<"front" | "back">(post.backFirst || !post.frontImageUrl ? "back" : "front")
  const photo = side === "back" ? post.backImageUrl : post.frontImageUrl
  return (
    <div className="flex flex-col items-center gap-3">
      <div className="flex aspect-square w-full items-center justify-center overflow-hidden rounded-2xl bg-black/[0.03] p-[2%] dark:bg-white/[0.04]">
        {photo && (
          <img
            key={side}
            src={photo}
            alt={`${postTitle(post)}${side === "back" ? " (back)" : ""}`}
            className={`h-full w-full object-contain ${post.needsFlip && side === "front" ? "-scale-x-100" : ""}`}
          />
        )}
      </div>
      {both && (
        <div role="radiogroup" aria-label="Photo" className="flex gap-2">
          {(["front", "back"] as const).map((which) => (
            <button
              key={which}
              type="button"
              role="radio"
              aria-checked={side === which}
              onClick={() => setSide(which)}
              className={`h-11 rounded-full border px-5 text-[10px] tracking-[0.18em] transition-colors ${
                side === which
                  ? "border-black bg-black text-white dark:border-neutral-200 dark:bg-neutral-200 dark:text-black"
                  : "border-black/15 text-black/55 hover:text-black dark:border-white/15 dark:text-white/55 dark:hover:text-white"
              }`}
            >
              {which.toUpperCase()}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
