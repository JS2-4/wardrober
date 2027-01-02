"use client"

import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react"
import Link from "next/link"
import type { FunctionReturnType } from "convex/server"
import { api } from "@/convex/_generated/api"
import { useConvex } from "convex/react"
import { useDevice, useDeviceResult } from "@/contexts/device"
import { FeedIcon, HangerDrawing, MoreIcon, PersonIcon } from "@/components/icons"
import { PullToReload } from "@/components/PullToReload"
import { useStill } from "@/components/SwipeTabs"
import { Sheet } from "@/components/Sheet"
import { Skeleton, SkeletonPage } from "@/components/Skeleton"
import { Arriving } from "../profile/Arriving"
import { NeedProfile } from "../profile/NeedProfile"
import { closePost, openPost, useOpenPost } from "../profile/openPost"
import { profileHref, UnfollowSheet } from "../profile/People"
import { Dots, sidesOf, useStrip } from "../profile/Pictures"
import { PostSheet, postKind, postTitle, TilePicture, useShownPost } from "../profile/Post"
import { ReportSheet } from "../profile/Report"
import { Avatar, doneButton, note } from "../profile/parts"
import { Reactions, ShareButton } from "../profile/Reactions"
import { SharePostSheet } from "../profile/ShareProfile"
import { agoOf } from "./ago"
import { left, PAGE, useLastShown } from "./left"
import { column, DidntLoad, Quiet, useSlow } from "./parts"
import { fromTop, lookingAt } from "./place"

// POSTS: everything the people you follow have posted (convex/feed.ts),
// newest first. More come as the end gets near, and it opens where it was
// left (./left.ts).

type FeedPost = NonNullable<FunctionReturnType<typeof api.feed.list>>["posts"][number]
type Props = { scroller: RefObject<HTMLDivElement | null>; enter: string; canReact: boolean; onNeedProfile: () => void }

export function PostsTab(props: Props) {
  // Asking again is putting it up afresh.
  const [turn, setTurn] = useState(0)
  return <Posts key={turn} {...props} onRetry={() => setTurn(turn + 1)} />
}

function Posts({ scroller, enter, canReact, onNeedProfile, onRetry }: Props & { onRetry: () => void }) {
  const still = useStill()
  const [limit, setLimit] = useState(left.posts.limit)
  const { data: fresh, error } = useDeviceResult(api.feed.list, { limit })
  // What was showing stays while more are on their way.
  const feed = useLastShown("posts", fresh)
  // The posts put back up on returning to the feed are just there; any other
  // rises into place, the first few one after another.
  const [back] = useState(() => new Set(feed?.posts.map((post) => post._id)))
  const slow = useSlow(feed === undefined && !error)
  const posts = feed?.posts
  const open = useShownPost(useOpenPost(), posts)
  const [about, setAbout] = useState<FeedPost | null>(null)
  const [reporting, setReporting] = useState<FeedPost | null>(null)
  const [leaving, setLeaving] = useState<FeedPost["by"] | null>(null)
  const [sharing, setSharing] = useState<FeedPost | null>(null)

  // Pulled down: one post's asked for by itself, which nothing else does, so
  // the server has to answer, and by then the ones here are as new as it.
  const convex = useConvex()
  const device = useDevice()
  const [now, setNow] = useState(() => Date.now())
  async function reload() {
    if (device) await convex.query(api.feed.list, { device, limit: 1 })
    setNow(Date.now())
    if (error || feed === undefined) onRetry()
  }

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
    <PullToReload
      scroller={scroller}
      onReload={reload}
      // It goes back to where it was by itself (./left.ts).
      data-own-place
      onScroll={(event) => {
        if (placed.current) left.posts.at = lookingAt(event.currentTarget, list.current)
      }}
      className="no-scrollbar flex-1 overflow-x-hidden overflow-y-auto [overflow-anchor:none]"
    >
      <div className={`${column} ${still ? "" : enter}`}>
        {error ? (
          <DidntLoad what="Your feed" onRetry={onRetry} />
        ) : feed === undefined ? (
          slow ? <DidntLoad what="Your feed" slow onRetry={onRetry} /> : <LoadingPosts />
        ) : feed === null ? (
          <div className="mx-auto flex max-w-[360px] flex-col gap-5 pt-12">
            <h2 className="text-[16px] leading-snug tracking-[0.12em] text-balance">See what your friends are wearing</h2>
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
              {feed.posts.map((post, i) => (
                <li key={post._id} data-post={post._id} className="border-b border-black/10 pt-3 pb-4 last:border-b-0 dark:border-white/10">
                  <div className={back.has(post._id) ? "" : "rise-in"} style={{ animationDelay: `${Math.min(i, 3) * 90}ms` }}>
                    <PostCard post={post} now={Math.max(now, post.createdAt)} canReact={canReact} onNeedProfile={onNeedProfile} onShare={() => setSharing(post)} onAbout={() => setAbout(post)} />
                  </div>
                </li>
              ))}
            </ul>
            <div ref={end} />
            {feed.more ? (
              <div role="status" className="flex justify-center pt-7">
                <span className="sr-only">Loading more</span>
                <HangerDrawing className="breathe w-11" />
              </div>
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
          by={"by" in open ? open.by : undefined}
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
              <button
                type="button"
                onClick={() => {
                  close()
                  setReporting(about)
                }}
                className={option}
              >
                REPORT POST
              </button>
            </div>
          )}
        </Sheet>
      )}
      {reporting && <ReportSheet of={{ post: reporting._id }} onClose={() => setReporting(null)} />}
      {leaving && <UnfollowSheet username={leaving.username} isPrivate={leaving.isPrivate} onClose={() => setLeaving(null)} />}
      {sharing && <SharePostSheet post={sharing} username={sharing.by.username} isPrivate={sharing.by.isPrivate} onClose={() => setSharing(null)} />}
    </PullToReload>
  )
}

const option = "flex min-h-12 w-full items-center border-b border-black/10 text-left text-xs tracking-[0.16em] last:border-b-0 dark:border-white/10"

function PostCard({
  post,
  now,
  canReact,
  onNeedProfile,
  onShare,
  onAbout,
}: {
  post: FeedPost
  now: number
  canReact: boolean
  onNeedProfile: () => void
  onShare: () => void
  onAbout: () => void
}) {
  const { by } = post
  const title = postTitle(post)
  const show = () => openPost(post._id)
  const { strip, at } = useStrip()
  const pictures =
    post.kind === "OUTFIT"
      ? [<TilePicture key="laid" pieces={post.pieces} picture={post.pictureUrl} label="" />]
      : sidesOf(post).map(({ side, small, flip }) => <TilePicture key={side} photo={small} flip={flip} label="" />)
  return (
    <article aria-label={`${title}, from ${by.username}`} className="flex flex-col">
      <div className="flex items-center gap-2 pb-2">
        <Link href={profileHref(by.username)} className="flex min-h-11 min-w-0 items-center gap-2.5">
          <Avatar username={by.username} url={by.pictureUrl} className="h-8 w-8 text-[13px]" />
          <span className="as-typed truncate text-[15.5px]">{by.username}</span>
        </Link>
        <time
          dateTime={new Date(post.createdAt).toISOString()}
          title={new Date(post.createdAt).toLocaleString()}
          className="as-typed shrink-0 text-[12px] text-black/55 dark:text-white/50"
        >
          {agoOf(post.createdAt, now)}
        </time>
        <button type="button" onClick={onAbout} aria-label={`Options for ${by.username}'s post`} className="-mr-3 ml-auto flex h-11 w-11 shrink-0 items-center justify-center text-black/70 dark:text-white/75">
          <MoreIcon className="h-5 w-5" />
        </button>
      </div>

      {/* A piece's front and back, swiped between, each opening it. */}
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
        {pictures.length > 1 && <Dots of={pictures.length} at={at} className="pointer-events-none absolute inset-x-0 bottom-2.5" />}
      </div>

      <div className="flex flex-col">
        <div className="flex items-start gap-2">
          <h2 className="min-w-0 flex-1">
            <button type="button" onClick={show} className="block w-full pt-3 text-left">
              <span className="line-clamp-2 text-[14px] leading-snug tracking-[0.12em] uppercase [overflow-wrap:anywhere]">{title}</span>
              <span className="block pt-1 text-[10.5px] tracking-[0.14em] text-black/60 uppercase dark:text-white/60">{postKind(post)}</span>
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

const LoadingPosts = () => (
  <SkeletonPage label="Loading your feed" className="flex flex-col gap-8 pt-4">
    {[0, 1].map((i) => (
      <span key={i} className="rise-in flex flex-col gap-3" style={{ animationDelay: `${180 + i * 90}ms` }}>
        <span className="flex items-center gap-2.5">
          <Skeleton className="h-8 w-8 rounded-full" />
          <Skeleton className="h-2.5 w-24 rounded-full" />
        </span>
        <span className="relative block">
          <Skeleton className="aspect-[4/5] w-full rounded-xl" />
          <span className="absolute inset-0 flex items-center justify-center">
            <HangerDrawing className="breathe w-[22%]" />
          </span>
        </span>
        <Skeleton className="h-3 w-40 rounded-full" />
      </span>
    ))}
  </SkeletonPage>
)
