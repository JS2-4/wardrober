"use client"

import { useEffect, useState } from "react"
import type { FunctionReturnType } from "convex/server"
import { api } from "@/convex/_generated/api"
import { useDeviceQuery } from "@/contexts/device"
import { FlatLay } from "@/components/FlatLay"
import { Sheet } from "@/components/Sheet"
import { categoryDisplayName, PieceRow, Viewer } from "../outfits/OutfitParts"
import { SelfieCover } from "../outfits/SelfieCover"
import { smallBack, smallFront } from "../smallPhotos"
import { Arriving } from "./Arriving"
import { LikesSheet } from "./Likes"
import { closePost } from "./openPost"
import { sidesOf, useStrip } from "./Pictures"
import { PostOptions } from "./PostOptions"
import { Reactions, ShareButton } from "./Reactions"
import { quietButton } from "./parts"
import { ReportSheet } from "./Report"
import { SharePostSheet } from "./ShareProfile"

// A post (convex/posts.ts): its tile in a profile's grid, and opened from the
// feed, the same for a piece and an outfit: its picture first, then what it
// is, its caption, what people make of it, and when.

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
      // Where it comes in from as it opens, and goes back to (./PostsView.tsx).
      data-tile={post._id}
      aria-label={`Open ${postTitle(post)}`}
      className="relative block aspect-[4/5] w-full overflow-hidden bg-[#F3F3F3] transition-colors hover:bg-[#ECECEC] dark:bg-[#191919] dark:hover:bg-[#212121]"
    >
      {post.kind === "PIECE" ? (
        <TilePicture {...frontOf(post)} label="" />
      ) : post.selfieUrl ? (
        <Arriving>
          <SelfieCover url={post.selfieUrl} pieces={post.pieces} picture={post.pictureUrl} />
        </Arriving>
      ) : (
        <TilePicture pieces={post.pieces} picture={post.pictureUrl} label="" />
      )}
    </button>
  )
}

/**
 * The post that's open: from those the page has, or asked for on its own,
 * when it's older than those or opened from a notification. One that isn't
 * there any more, as when it's just been removed, is taken out of the address.
 */
export function useShownPost<P extends Post>(id: string | null, posts: P[] | undefined): P | Post | null | undefined {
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

/** A post from the feed, opened. (A profile's open one after another: ./PostsView.tsx.) */
export function PostSheet({
  post,
  by,
  canReact,
  onNeedProfile,
  onClose,
}: {
  post: Post
  /** Whose it is, to share it: not known of one that isn't in the feed. */
  by?: { username: string; isPrivate: boolean }
  canReact: boolean
  onNeedProfile: () => void
  onClose: () => void
}) {
  const title = postTitle(post)
  const [reporting, setReporting] = useState(false)
  const [sharing, setSharing] = useState(false)
  const [liked, setLiked] = useState(false)
  const [options, setOptions] = useState(false)
  // In its place, rather than over it. It's back once it's been shared.
  if (options) return <PostOptions post={post} from="/feed" onRemoved={onClose} onClose={() => setOptions(false)} />
  if (liked) return <LikesSheet post={post} onClose={() => setLiked(false)} />
  if (reporting) return <ReportSheet of={{ post: post._id }} onClose={onClose} />
  if (by && sharing) return <SharePostSheet post={post} username={by.username} isPrivate={by.isPrivate} onClose={() => setSharing(false)} />
  return (
    <Sheet title="POST" onClose={onClose} width="sm:w-[520px]">
      <div className="flex flex-col gap-5 pb-1">
        {post.kind === "PIECE" ? (
          <PiecePhotos post={post} />
        ) : (
          // Nothing in it links into a closet.
          <div className="flex justify-center">
            <Viewer outfit={{ pieces: post.pieces, pictureUrl: post.pictureUrl }} title={title} selfieUrl={post.selfieUrl} linked={false} />
          </div>
        )}
        <div className="flex flex-col gap-2.5">
          <div className="flex items-start justify-between gap-3">
            <h3 className="min-w-0 text-[18px] leading-snug tracking-[0.1em] uppercase [overflow-wrap:anywhere]">{title}</h3>
            {by && <ShareButton onShare={() => setSharing(true)} className="-my-2.5 -mr-2.5" />}
          </div>
          <p className="text-[11px] tracking-[0.15em] text-black/60 uppercase dark:text-white/60">{postKind(post)}</p>
          {post.kind === "OUTFIT" && <TagPills tags={post.tags} />}
          {post.caption && <p className="as-typed pt-1 text-[15px] leading-relaxed whitespace-pre-line [overflow-wrap:anywhere]">{post.caption}</p>}
          <Reactions post={post} canReact={canReact} onNeedProfile={onNeedProfile} onLikes={() => setLiked(true)} explain="pb-1" />
          <time dateTime={new Date(post.createdAt).toISOString()} className="text-[12px] text-black/55 dark:text-white/50">
            {new Date(post.createdAt).toLocaleDateString(undefined, { month: "long", day: "numeric", year: "numeric" })}
          </time>
          <button type="button" onClick={() => (post.source ? setOptions(true) : setReporting(true))} className={`${quietButton} -mb-2 self-start`}>
            {post.source ? "POST OPTIONS" : "REPORT POST"}
          </button>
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
      </div>
    </Sheet>
  )
}

/** Its front and back, swiped between, or picked under them. */
function PiecePhotos({ post }: { post: Extract<Post, { kind: "PIECE" }> }) {
  const sides = sidesOf(post)
  const { strip, at, go } = useStrip()
  return (
    <div className="flex flex-col items-center gap-3">
      <div className="aspect-square w-full overflow-hidden rounded-2xl bg-black/[0.03] dark:bg-white/[0.04]">
        <div {...strip}>
          {sides.map(({ side, url, flip, alt }) => (
            <div key={side} className="h-full w-full shrink-0 snap-center snap-always p-[2%]">
              <img src={url} alt={alt} draggable={false} className={`h-full w-full object-contain ${flip ? "-scale-x-100" : ""}`} />
            </div>
          ))}
        </div>
      </div>
      {sides.length > 1 && (
        <div role="radiogroup" aria-label="Photo" className="flex gap-2">
          {sides.map(({ side }, index) => (
            <button
              key={side}
              type="button"
              role="radio"
              aria-checked={index === at}
              onClick={() => go(index)}
              className={`h-11 rounded-full border px-5 text-[10px] tracking-[0.18em] transition-colors ${
                index === at
                  ? "border-black bg-black text-white dark:border-neutral-200 dark:bg-neutral-200 dark:text-black"
                  : "border-black/15 text-black/55 hover:text-black dark:border-white/15 dark:text-white/55 dark:hover:text-white"
              }`}
            >
              {side.toUpperCase()}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
