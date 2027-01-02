"use client"

import { useId, type MouseEvent, type ReactNode } from "react"
import Link from "next/link"
import type { FunctionReturnType } from "convex/server"
import type { api } from "@/convex/_generated/api"
import { ChevronRightIcon, MoreIcon } from "@/components/icons"
import { Arriving } from "../profile/Arriving"
import { openPost } from "../profile/openPost"
import { profileHref } from "../profile/People"
import { Dots, sidesOf, useStrip } from "../profile/Pictures"
import { postKind, postTitle, TilePicture } from "../profile/Post"
import { Avatar } from "../profile/parts"
import { Reactions, ShareButton } from "../profile/Reactions"
import { agoOf } from "./ago"

// A post on the feed: who it's from, its pictures, and what it is. Down the
// page, that's all there (PostCard); side by side, what it is comes out from
// under its picture once that's pressed (SideCard, ./Across.tsx).
//
// An outfit that was posted with a selfie has that first, with the outfit laid
// out small in its corner, and in full after it.

export type FeedPost = NonNullable<FunctionReturnType<typeof api.feed.list>>["posts"][number]

type About = {
  post: FeedPost
  now: number
  canReact: boolean
  onNeedProfile: () => void
  onShare: () => void
  onAbout: () => void
}

/** What it is, under its name: how many pieces an outfit has, or a piece's brand and type. */
const kindOf = (post: FeedPost) => (post.kind === "OUTFIT" ? `${post.pieces.length} ${post.pieces.length === 1 ? "piece" : "pieces"}` : postKind(post))

/** A selfie that fills its tile, and the outfit it's in, in the corner, out of the way while `away`. */
function Selfie({ post, away = false }: { post: Extract<FeedPost, { kind: "OUTFIT" }>; away?: boolean }) {
  return (
    <>
      <img src={post.selfieUrl!} alt="" loading="lazy" draggable={false} className="absolute inset-0 h-full w-full object-cover" />
      <span
        className={`absolute right-2 bottom-2 block aspect-[4/5] w-[28%] overflow-hidden rounded-lg border border-black/10 bg-white transition-[opacity,scale] duration-300 ease-out dark:border-white/15 dark:bg-[#0E0E0E] ${
          away ? "scale-90 opacity-0" : ""
        }`}
      >
        <TilePicture pieces={post.pieces} picture={post.pictureUrl} label="" />
      </span>
    </>
  )
}

/** Its pictures, the first of them the one it's known by. */
function picturesOf(post: FeedPost, away?: boolean): ReactNode[] {
  if (post.kind === "PIECE") return sidesOf(post).map(({ side, small, flip }) => <TilePicture key={side} photo={small} flip={flip} label="" />)
  const laid = <TilePicture key="laid" pieces={post.pieces} picture={post.pictureUrl} label="" />
  return post.selfieUrl ? [<Selfie key="selfie" post={post} away={away} />, laid] : [laid]
}

function ByLine({ post: { by, createdAt }, now, onAbout }: Pick<About, "post" | "now" | "onAbout">) {
  return (
    <div className="flex items-center gap-2 pb-2">
      <Link href={profileHref(by.username)} className="flex min-h-11 min-w-0 items-center gap-2.5">
        <Avatar username={by.username} url={by.pictureUrl} className="h-8 w-8 text-[13px]" />
        <span className="as-typed truncate text-[15.5px]">{by.username}</span>
      </Link>
      <time
        dateTime={new Date(createdAt).toISOString()}
        title={new Date(createdAt).toLocaleString()}
        className="as-typed shrink-0 text-[12px] text-black/55 dark:text-white/50"
      >
        {agoOf(createdAt, now)}
      </time>
      <button type="button" onClick={onAbout} aria-label={`Options for ${by.username}'s post`} className="-mr-3 ml-auto flex h-11 w-11 shrink-0 items-center justify-center text-black/70 dark:text-white/75">
        <MoreIcon className="h-5 w-5" />
      </button>
    </div>
  )
}

export function PostCard({ post, now, canReact, onNeedProfile, onShare, onAbout }: About) {
  const title = postTitle(post)
  const show = () => openPost(post._id)
  const { strip, at } = useStrip()
  const pictures = picturesOf(post)
  const selfie = post.kind === "OUTFIT" && !!post.selfieUrl
  return (
    <article aria-label={`${title}, from ${post.by.username}`} className="flex flex-col">
      <ByLine post={post} now={now} onAbout={onAbout} />

      {/* A selfie and the outfit, or a piece's front and back, swiped between, each opening it. */}
      <div
        className={`tile-spotlight relative w-full overflow-hidden rounded-xl border border-black/10 bg-black/[0.02] dark:border-white/10 dark:bg-white/[0.02] ${
          post.kind === "OUTFIT" ? "aspect-[4/5]" : "aspect-square"
        }`}
      >
        <div {...strip}>
          {pictures.map((picture, index) => (
            <button
              key={index}
              type="button"
              onClick={show}
              tabIndex={index === at ? undefined : -1}
              aria-hidden={index !== at}
              aria-label={`Open ${title}`}
              className="relative block h-full w-full shrink-0 snap-center snap-always overflow-hidden"
            >
              <Arriving>{picture}</Arriving>
            </button>
          ))}
        </div>
        {pictures.length > 1 && <Dots of={pictures.length} at={at} onPhoto={selfie && at === 0} className="pointer-events-none absolute inset-x-0 bottom-2.5" />}
      </div>

      <div className="flex flex-col">
        <div className="flex items-start gap-2">
          <h2 className="min-w-0 flex-1">
            <button type="button" onClick={show} className="block w-full pt-3 text-left">
              <span className="line-clamp-2 text-[14px] leading-snug tracking-[0.12em] uppercase [overflow-wrap:anywhere]">{title}</span>
              <span className="block pt-1 text-[10.5px] tracking-[0.14em] text-black/60 uppercase dark:text-white/60">{kindOf(post)}</span>
            </button>
          </h2>
          {/* As tall as it is, it's level with the name's first line. */}
          <ShareButton onShare={onShare} className="-mr-2.5" />
        </div>
        {post.caption && <p className="as-typed line-clamp-3 pt-2 text-[14px] leading-relaxed whitespace-pre-line [overflow-wrap:anywhere]">{post.caption}</p>}
        <div className="pt-1.5">
          <Reactions post={post} canReact={canReact} onNeedProfile={onNeedProfile} />
        </div>
      </div>
    </article>
  )
}

/** One beside another: only who it's from and its picture, till it's pressed (`open`). */
export function SideCard({ post, now, canReact, onNeedProfile, onShare, onAbout, open, onPress }: About & { open: boolean; onPress: (event: MouseEvent) => void }) {
  const title = postTitle(post)
  const details = useId()
  const [picture] = picturesOf(post, open)
  const selfie = post.kind === "OUTFIT" && !!post.selfieUrl
  // Its lines come out one after another, and go together.
  const line = (nth: number) => ({
    className: `transition-[opacity,transform] duration-300 ease-out motion-reduce:transform-none ${open ? "" : "translate-y-3 opacity-0"}`,
    style: { transitionDelay: open ? `${90 + nth * 45}ms` : "0ms" },
  })
  return (
    <article aria-label={`${title}, from ${post.by.username}`} className="flex w-[var(--card)] flex-col">
      <ByLine post={post} now={now} onAbout={onAbout} />
      <div className="tile-spotlight relative aspect-[2/3] w-full overflow-hidden rounded-2xl border border-black/10 bg-black/[0.02] dark:border-white/10 dark:bg-white/[0.03]">
        <button
          type="button"
          onClick={onPress}
          aria-expanded={open}
          aria-controls={details}
          aria-label={`${title}. ${open ? "Hide" : "Show"} its details`}
          className="absolute inset-0 overflow-hidden"
        >
          {/* It goes up a little to make room. */}
          <span className={`absolute inset-0 transition-transform duration-[420ms] ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transform-none ${open ? "-translate-y-[9%]" : ""}`}>
            <Arriving>{selfie ? picture : <span className={`absolute inset-x-0 top-1/2 block -translate-y-1/2 ${post.kind === "OUTFIT" ? "aspect-[4/5]" : "aspect-square"}`}>{picture}</span>}</Arriving>
          </span>
        </button>
        <div
          id={details}
          inert={!open}
          className={`no-scrollbar absolute inset-x-0 bottom-0 flex max-h-full flex-col overflow-y-auto border-t border-black/10 bg-white/92 px-3.5 pb-1.5 backdrop-blur-xl transition-[translate,opacity] duration-[420ms] ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:translate-y-0 dark:border-white/12 dark:bg-neutral-950/88 ${
            open ? "" : "translate-y-full opacity-0"
          }`}
        >
          <div {...line(0)}>
            <div className="flex items-start gap-1">
              <h2 className="min-w-0 flex-1">
                <button type="button" onClick={() => openPost(post._id)} aria-label={`Open ${title}`} className="block w-full pt-3 text-left">
                  <span className="line-clamp-2 text-[13.5px] leading-snug tracking-[0.12em] uppercase [overflow-wrap:anywhere]">{title}</span>
                  <span className="flex items-center gap-1 pt-1 text-[10.5px] tracking-[0.14em] text-black/60 uppercase dark:text-white/65">
                    <span className="truncate">{kindOf(post)}</span>
                    <ChevronRightIcon className="h-3 w-3 shrink-0" />
                  </span>
                </button>
              </h2>
              <ShareButton onShare={onShare} className="-mr-2.5" />
            </div>
          </div>
          {post.caption && (
            <div {...line(1)}>
              <p className="as-typed line-clamp-3 pt-2 text-[13.5px] leading-relaxed whitespace-pre-line [overflow-wrap:anywhere]">{post.caption}</p>
            </div>
          )}
          {/* Five stars, as wide as there's room for. */}
          <div {...line(2)}>
            <div className="min-h-2 pt-0.5 [--star:min(34px,calc((var(--card)-92px)/5))]">
              <Reactions post={post} canReact={canReact} onNeedProfile={onNeedProfile} />
            </div>
          </div>
        </div>
      </div>
    </article>
  )
}
