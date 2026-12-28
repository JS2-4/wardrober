"use client"

import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react"
import Link from "next/link"
import type { FunctionReturnType } from "convex/server"
import { api } from "@/convex/_generated/api"
import { useDeviceResult } from "@/contexts/device"
import { FeedIcon, MoreIcon, PersonIcon } from "@/components/icons"
import { Sheet } from "@/components/Sheet"
import { Skeleton, SkeletonPage } from "@/components/Skeleton"
import { NeedProfile } from "../profile/NeedProfile"
import { closePost, openPost, useOpenPost } from "../profile/openPost"
import { profileHref, UnfollowSheet } from "../profile/People"
import { frontOf, PostSheet, postKind, postTitle, TilePicture, useShownPost } from "../profile/Post"
import { Avatar, doneButton, note } from "../profile/parts"
import { Reactions } from "../profile/Reactions"
import { agoOf } from "./ago"
import { left, PAGE } from "./left"
import { column, DidntLoad, Quiet, useSlow } from "./parts"

// POSTS: everything the people you follow have posted (convex/feed.ts),
// newest first. More come as the end gets near, and it opens where it was
// left (./left.ts).

type FeedPost = NonNullable<FunctionReturnType<typeof api.feed.list>>["posts"][number]
type Props = { scroller: RefObject<HTMLDivElement | null>; canReact: boolean; onNeedProfile: () => void }

export function PostsTab(props: Props) {
  // Asking again is putting it up afresh.
  const [turn, setTurn] = useState(0)
  return <Posts key={turn} {...props} onRetry={() => setTurn(turn + 1)} />
}

function Posts({ scroller, canReact, onNeedProfile, onRetry }: Props & { onRetry: () => void }) {
  const [limit, setLimit] = useState(left.posts.limit)
  const { data: fresh, error } = useDeviceResult(api.feed.list, { limit })
  // What was showing stays while more are on their way.
  const [last, setLast] = useState(fresh)
  if (fresh !== undefined && fresh !== last) setLast(fresh)
  const feed = fresh ?? last
  const slow = useSlow(feed === undefined && !error)
  const posts = feed?.posts
  const open = useShownPost(useOpenPost(), posts)
  const [about, setAbout] = useState<FeedPost | null>(null)
  const [leaving, setLeaving] = useState<FeedPost["by"] | null>(null)

  // Whenever the posts are drawn, the one you were looking at goes back to
  // where it was: on coming back to the feed, and when someone posts while
  // you're part-way down it, which mustn't push it away. Safari won't see to
  // that itself, so it's done here for every browser alike (overflow-anchor,
  // below).
  const list = useRef<HTMLUListElement>(null)
  const placed = useRef(false)
  useLayoutEffect(() => {
    const box = scroller.current
    if (!box || !posts) return
    placed.current = true
    const { at } = left.posts
    const same = at && [...(list.current?.children ?? [])].find((card) => (card as HTMLElement).dataset.post === at.id)
    if (same) box.scrollBy({ top: fromTop(same, box) - at.from })
  }, [posts, scroller])

  // More, a screen or two before the end.
  const end = useRef<HTMLDivElement>(null)
  const more = fresh?.more === true
  useEffect(() => {
    if (!more || !end.current) return
    const watch = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return
        left.posts.limit = limit + PAGE
        setLimit(limit + PAGE)
      },
      { root: scroller.current, rootMargin: "0px 0px 900px 0px" }
    )
    watch.observe(end.current)
    return () => watch.disconnect()
  }, [more, limit, scroller])

  return (
    <div
      ref={scroller}
      onScroll={(event) => {
        if (placed.current) left.posts.at = lookingAt(event.currentTarget, list.current)
      }}
      className="no-scrollbar flex-1 overflow-y-auto [overflow-anchor:none]"
    >
      <div className={column}>
        {error ? (
          <DidntLoad what="Your feed" onRetry={onRetry} />
        ) : feed === undefined ? (
          slow ? <DidntLoad what="Your feed" slow onRetry={onRetry} /> : <LoadingPosts />
        ) : feed === null ? (
          <div className="mx-auto flex max-w-[360px] flex-col gap-5 pt-12">
            <h2 className="text-[20px] leading-tight tracking-wide">See what your friends are wearing</h2>
            <NeedProfile reason="feed" />
          </div>
        ) : feed.posts.length === 0 ? (
          feed.following === 0 ? (
            <Quiet
              icon={<PersonIcon className="h-6 w-6" />}
              title="FOLLOW SOMEONE TO START"
              action={
                <Link href="/feed?tab=people" replace scroll={false} className={doneButton}>
                  FIND PEOPLE
                </Link>
              }
            >
              Posts from the people you follow show up here, newest first.
            </Quiet>
          ) : (
            <Quiet icon={<FeedIcon className="h-6 w-6" />} title="NOTHING SHARED YET">
              When someone you follow shares an outfit or a piece, it shows up here.
            </Quiet>
          )
        ) : (
          <>
            <ul ref={list}>
              {feed.posts.map((post) => (
                <li key={post._id} data-post={post._id} className="border-b border-black/10 pt-3 pb-4 last:border-b-0 dark:border-white/10">
                  <PostCard post={post} canReact={canReact} onNeedProfile={onNeedProfile} onAbout={() => setAbout(post)} />
                </li>
              ))}
            </ul>
            <div ref={end} />
            {feed.more ? (
              <p role="status" className={`${note} pt-6 text-center`}>
                Loading more…
              </p>
            ) : (
              <p className={`${note} pt-6 text-center`}>You&apos;re all caught up.</p>
            )}
          </>
        )}
      </div>

      {open && (
        <PostSheet
          key={open._id}
          post={open}
          canReact={canReact}
          onNeedProfile={() => {
            closePost()
            onNeedProfile()
          }}
          onClose={closePost}
        />
      )}
      {about && (
        <Sheet title={`@${about.by.username}`} onClose={() => setAbout(null)}>
          {(close) => (
            <div className="flex flex-col pb-1">
              <Link href={profileHref(about.by.username)} className={option}>
                VIEW PROFILE
              </Link>
              <button
                type="button"
                onClick={() => {
                  close()
                  setLeaving(about.by)
                }}
                className={option}
              >
                UNFOLLOW
              </button>
            </div>
          )}
        </Sheet>
      )}
      {leaving && <UnfollowSheet username={leaving.username} isPrivate={leaving.isPrivate} onClose={() => setLeaving(null)} />}
    </div>
  )
}

const fromTop = (card: Element, box: Element) => card.getBoundingClientRect().top - box.getBoundingClientRect().top

// The first post that's still in sight, unless it's as good as at the top.
function lookingAt(box: HTMLElement, list: HTMLElement | null) {
  if (!list || box.scrollTop <= 40) return null
  for (const card of list.children) {
    const from = fromTop(card, box)
    if (from + card.clientHeight > 0) return { id: (card as HTMLElement).dataset.post!, from }
  }
  return null
}

const option = "flex min-h-12 w-full items-center border-b border-black/10 text-left text-xs tracking-[0.16em] last:border-b-0 dark:border-white/10"

function PostCard({ post, canReact, onNeedProfile, onAbout }: { post: FeedPost; canReact: boolean; onNeedProfile: () => void; onAbout: () => void }) {
  const { by } = post
  const title = postTitle(post)
  const show = () => openPost(post._id)
  return (
    <article aria-label={`${title}, from ${by.username}`} className="flex flex-col">
      <div className="flex items-center gap-2 pb-2">
        <Link href={profileHref(by.username)} className="flex min-h-11 min-w-0 items-center gap-2.5">
          <Avatar username={by.username} url={by.pictureUrl} className="h-8 w-8 text-[13px]" />
          <span className="truncate text-[13.5px]">{by.username}</span>
        </Link>
        <time
          dateTime={new Date(post.createdAt).toISOString()}
          title={new Date(post.createdAt).toLocaleString()}
          className="shrink-0 text-[12px] text-black/55 dark:text-white/50"
        >
          {agoOf(post.createdAt)}
        </time>
        <button type="button" onClick={onAbout} aria-label={`Options for ${by.username}'s post`} className="-mr-3 ml-auto flex h-11 w-11 shrink-0 items-center justify-center text-black/70 dark:text-white/75">
          <MoreIcon className="h-5 w-5" />
        </button>
      </div>

      <button
        type="button"
        onClick={show}
        aria-label={`Open ${title}`}
        className={`tile-spotlight relative block w-full overflow-hidden rounded-xl border border-black/10 bg-black/[0.02] dark:border-white/10 dark:bg-white/[0.02] ${
          post.kind === "OUTFIT" ? "aspect-[4/5]" : "aspect-square"
        }`}
      >
        {post.kind === "OUTFIT" ? <TilePicture pieces={post.pieces} picture={post.pictureUrl} label="" /> : <TilePicture {...frontOf(post)} label="" />}
      </button>

      <div className="flex flex-col">
        <h2>
          <button type="button" onClick={show} className="block w-full pt-3 text-left">
            <span className="line-clamp-2 text-[16px] leading-snug tracking-wide [overflow-wrap:anywhere]">{title}</span>
            <span className="block pt-1 text-[10.5px] tracking-[0.14em] text-black/60 uppercase dark:text-white/60">{postKind(post)}</span>
          </button>
        </h2>
        {post.caption && <p className="line-clamp-3 pt-2 text-[14px] leading-relaxed whitespace-pre-line [overflow-wrap:anywhere]">{post.caption}</p>}
        <div className="pt-1.5">
          <Reactions post={post} canReact={canReact} onNeedProfile={onNeedProfile} />
        </div>
      </div>
    </article>
  )
}

const LoadingPosts = () => (
  <SkeletonPage label="Loading your feed" className="flex flex-col gap-8 pt-4">
    {[0, 1].map((i) => (
      <span key={i} className="flex flex-col gap-3">
        <span className="flex items-center gap-2.5">
          <Skeleton className="h-8 w-8 rounded-full" />
          <Skeleton className="h-2.5 w-24 rounded-full" />
        </span>
        <Skeleton className="aspect-[4/5] w-full rounded-xl" />
        <Skeleton className="h-3 w-40 rounded-full" />
      </span>
    ))}
  </SkeletonPage>
)
