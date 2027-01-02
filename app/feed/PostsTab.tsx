"use client"

import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react"
import Link from "next/link"
import { api } from "@/convex/_generated/api"
import { useConvex } from "convex/react"
import { useDevice, useDeviceResult } from "@/contexts/device"
import { useFeedLayout } from "@/contexts/feedLayout"
import { FeedIcon, HangerDrawing, PersonIcon } from "@/components/icons"
import { PullToReload } from "@/components/PullToReload"
import { useStill } from "@/components/SwipeTabs"
import { Sheet } from "@/components/Sheet"
import { clearsPhoneNav } from "@/components/PhoneNav"
import { Skeleton, SkeletonPage } from "@/components/Skeleton"
import { NeedProfile } from "../profile/NeedProfile"
import { closePost, useOpenPost } from "../profile/openPost"
import { LikesSheet } from "../profile/Likes"
import { profileHref, UnfollowSheet } from "../profile/People"
import { PostSheet, useShownPost } from "../profile/Post"
import type { Posting } from "../profile/postAsked"
import { PostOptions } from "../profile/PostOptions"
import { ReportSheet } from "../profile/Report"
import { caughtUp, doneButton } from "../profile/parts"
import { SharePostSheet } from "../profile/ShareProfile"
import { Across, LoadingAcross } from "./Across"
import { left, PAGE, useLastShown } from "./left"
import { DidntLoad, Quiet, useSlow, width } from "./parts"
import { fromTop, lookingAt } from "./place"
import { PostCard, SideCard, type FeedPost } from "./PostCard"
import { YourWeek, type WeekOn } from "./YourWeek"

// POSTS: everything you and the people you follow have posted (convex/feed.ts),
// newest first, down the page or side by side (FEED LAYOUT, in SETTINGS). More
// come as the end gets near, and it opens where it was left (./left.ts). Over
// them, for whoever has a profile, is their own week (./YourWeek.tsx).

type Props = {
  scroller: RefObject<HTMLDivElement | null>
  enter: string
  canReact: boolean
  onNeedProfile: () => void
  /** null without a profile. */
  week: WeekOn | null
  onPost: (posting: Posting) => void
}

export function PostsTab(props: Props) {
  // Asking again is putting it up afresh.
  const [turn, setTurn] = useState(0)
  return <Posts key={turn} {...props} onRetry={() => setTurn(turn + 1)} />
}

function Posts({ scroller, enter, canReact, onNeedProfile, week, onPost, onRetry }: Props & { onRetry: () => void }) {
  const still = useStill()
  const sideways = useFeedLayout()[0] === "HORIZONTAL"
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
  // And of your own: its options, and who likes it.
  const [options, setOptions] = useState<FeedPost | null>(null)
  const [liked, setLiked] = useState<FeedPost | null>(null)
  const asItIs = (post: FeedPost) => posts?.find(({ _id }) => _id === post._id) ?? post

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
      sideways ? { root: end.current.closest("[data-across]"), rootMargin: "0px 900px 0px 0px" } : { root: scroller.current, rootMargin: "0px 0px 900px 0px" }
    )
    watch.observe(end.current)
    return () => watch.disconnect()
  }, [more, limit, scroller, sideways])

  const cardOf = (post: FeedPost) => ({
    post,
    now: Math.max(now, post.createdAt),
    canReact,
    onNeedProfile,
    onShare: () => setSharing(post),
    onAbout: () => (post.source ? setOptions(post) : setAbout(post)),
    onLikes: () => setLiked(post),
  })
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
      <div className={`${clearsPhoneNav} ${still ? "" : enter}`}>
        {week && feed !== null && (
          <div className={width}>
            <YourWeek week={week} onPost={onPost} />
          </div>
        )}
        {sideways && !error && posts && posts.length > 0 ? (
          <Across posts={posts} back={back} more={feed?.more === true} end={end}>
            {(post, isOpen, press) => <SideCard {...cardOf(post)} open={isOpen} onPress={press} />}
          </Across>
        ) : sideways && !error && feed === undefined && !slow ? (
          <LoadingAcross />
        ) : (
          <div className={width}>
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
                <FollowSomeone />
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
                        <PostCard {...cardOf(post)} />
                      </div>
                    </li>
                  ))}
                </ul>
                <div ref={end} />
                {!feed.more && feed.following === 0 ? (
                  // Only your own, so far.
                  <FollowSomeone />
                ) : feed.more ? (
                  <div role="status" className="flex justify-center pt-7">
                    <span className="sr-only">Loading more</span>
                    <HangerDrawing className="breathe w-11" />
                  </div>
                ) : (
                  <p className={`${caughtUp} pt-6`}>YOU&apos;RE ALL CAUGHT UP.</p>
                )}
              </>
            )}
          </div>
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
      {options && <PostOptions post={asItIs(options)} from="/feed" onRemoved={() => setOptions(null)} onClose={() => setOptions(null)} />}
      {liked && <LikesSheet post={asItIs(liked)} onClose={() => setLiked(null)} />}
      {reporting && <ReportSheet of={{ post: reporting._id }} onClose={() => setReporting(null)} />}
      {leaving && <UnfollowSheet username={leaving.username} isPrivate={leaving.isPrivate} onClose={() => setLeaving(null)} />}
      {sharing && <SharePostSheet post={sharing} username={sharing.by.username} isPrivate={sharing.by.isPrivate} onClose={() => setSharing(null)} />}
    </PullToReload>
  )
}

const FollowSomeone = () => (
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
)

const option = "flex min-h-12 w-full items-center border-b border-black/10 text-left text-xs tracking-[0.16em] last:border-b-0 dark:border-white/10"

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
