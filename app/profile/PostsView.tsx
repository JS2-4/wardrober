"use client"

import { memo, useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react"
import { ChevronLeftIcon, ChevronRightIcon, HangerDrawing, MoreIcon } from "@/components/icons"
import { Skeleton, SkeletonPage } from "@/components/Skeleton"
import { agoInWords } from "../feed/ago"
import { fromTop } from "../feed/place"
import { PieceRow } from "../outfits/OutfitParts"
import { SelfieCover } from "../outfits/SelfieCover"
import { smallFront } from "../smallPhotos"
import { Arriving } from "./Arriving"
import { LikesSheet } from "./Likes"
import { closePost, justOpened, movePost } from "./openPost"
import { postKind, postTitle, TagPills, TilePicture, type Post } from "./Post"
import { PostOptions } from "./PostOptions"
import { Dots, Photo, sidesOf, useStrip } from "./Pictures"
import { Avatar } from "./parts"
import { Reactions } from "./Reactions"
import { ReportSheet } from "./Report"
import { SharePostSheet } from "./ShareProfile"
import { useSwipeAway } from "./swipeAway"

// A profile's posts, one after another, from a tap on one of its grid: over
// the whole page, at the one that was tapped, with the newer ones over it and
// the older under. Each is whose it is, its pictures from side to side, what
// people make of it, its caption, and how long ago it was.
//
// Its picture flies here from its tile, and the one you've got to flies back
// to its own, which the grid's gone down to meanwhile; or swiped back, the
// whole page shrinks into it (./swipeAway.ts). ‹, ESC and the browser's back
// button leave it too, and which post it's at is in the address
// (./openPost.ts).

const FLY_MS = 380
const LEAVE_MS = 320
const EASE = "cubic-bezier(0.32, 0.72, 0, 1)"
// How long it's been still for, to have come to rest on one.
const REST_MS = 140
// The longest a picture that's flown here is kept over its place for the one
// that's there to load.
const HOLD_MS = 900

const quiet = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches
const tileOf = (id: string) => document.querySelector<HTMLElement>(`main:not(.page-under *) [data-tile="${CSS.escape(id)}"]`)
const cardIn = (list: HTMLElement | null, id: string) => [...(list?.children ?? [])].find((card) => (card as HTMLElement).dataset.post === id)
const isSeen = (element: Element) => {
  const { top, bottom } = element.getBoundingClientRect()
  return bottom > 60 && top < window.innerHeight - 40
}

/** Has the grid under this be where a post's tile is seen, clear of the bar along the bottom. */
function goToTile(tile: HTMLElement) {
  let box = tile.parentElement
  while (box && !/auto|scroll/.test(getComputedStyle(box).overflowY)) box = box.parentElement
  if (!box) return
  const [{ top, bottom }, edges] = [tile.getBoundingClientRect(), box.getBoundingClientRect()]
  const over = edges.top + 12 - top
  const under = bottom - (edges.bottom - 110)
  if (over > 0) box.scrollTop -= over
  else if (under > 0) box.scrollTop += under
}

/** A copy of a picture, moving from one place on the screen to another over everything. */
function fly(picture: Element, from: DOMRect, to: DOMRect, { ms, fades = false }: { ms: number; fades?: boolean }) {
  const copy = picture.cloneNode(true) as HTMLElement
  copy.removeAttribute("id")
  copy.setAttribute("aria-hidden", "true")
  copy.inert = true
  // Laid out as big as it gets, so it's sharp when it's there.
  const big = from.width > to.width ? from : to
  Object.assign(copy.style, {
    position: "fixed",
    zIndex: "33",
    left: `${to.left}px`,
    top: `${to.top}px`,
    width: `${big.width}px`,
    height: `${big.height}px`,
    margin: "0",
    transformOrigin: "0 0",
    pointerEvents: "none",
  })
  document.body.append(copy)
  const at = (place: DOMRect) => `translate3d(${place.left - to.left}px, ${place.top - to.top}px, 0) scale(${place.width / big.width}, ${place.height / big.height})`
  const moving = copy.animate([{ transform: at(from) }, { transform: at(to) }], { duration: ms, easing: EASE, fill: "forwards" })
  if (fades) copy.animate([{ opacity: 1, offset: 0.55 }, { opacity: 0 }], { duration: ms, fill: "forwards" })
  return { copy, done: moving.finished.catch(() => {}) }
}

/** Whether the picture of a post that's showing is the one its tile in the grid is of. */
const asItsTile = (pictures: HTMLElement) => pictures.dataset.asTile !== undefined

/**
 * The view coming in: its picture from its tile, where that's seen. One that
 * starts with another than its tile's, a selfie, turns into that on the way.
 */
function enter(mine: HTMLElement, tile: HTMLElement | null, there: HTMLElement | null) {
  if (quiet() || !tile || !there || !isSeen(tile)) {
    mine.animate(quiet() ? [{ opacity: 0 }, { opacity: 1 }] : [{ opacity: 0, transform: "translateY(16px)" }, { opacity: 1, transform: "none" }], { duration: 300, easing: EASE })
    return
  }
  const [from, to] = [tile.getBoundingClientRect(), there.getBoundingClientRect()]
  const { copy, done } = fly(tile, from, to, { ms: FLY_MS })
  const shown = asItsTile(there) ? null : there.querySelector("[data-shown]")
  const turned = shown && fly(shown, from, to, { ms: FLY_MS }).copy
  turned?.classList.add("overflow-hidden")
  turned?.animate([{ opacity: 0 }, { opacity: 0, offset: 0.15 }, { opacity: 1, offset: 0.8 }, { opacity: 1 }], { duration: FLY_MS, fill: "both" })
  mine.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 240, easing: "ease-out" })
  tile.style.visibility = there.style.visibility = "hidden"
  void done.then(async () => {
    tile.style.visibility = there.style.visibility = ""
    // What's flown here stays till what it's a copy of is all there.
    const since = performance.now()
    const drawn = () => [...there.querySelectorAll("img")].slice(0, 1).every((image) => image.complete)
    while (copy.isConnected && !drawn() && performance.now() - since < HOLD_MS) await new Promise(requestAnimationFrame)
    await new Promise(requestAnimationFrame)
    turned?.remove()
    // It wasn't there to turn into yet, so it does now.
    if (turned && performance.now() - since > 60) await copy.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 220, easing: "ease-out", fill: "forwards" }).finished.catch(() => {})
    copy.remove()
  })
}

type Whose = { username: string; pictureUrl: string | null; isPrivate: boolean }

export function PostsView({
  whose,
  opensAt,
  posts,
  more,
  onMore,
  canReact,
  onNeedProfile,
  covered,
}: {
  whose: Whose
  /** The one it opens at. (It says which it's got to after that: movePost.) */
  opensAt: string
  posts: Post[] | undefined
  /** Whether there are older ones than these, and how to have them. */
  more: boolean
  onMore: () => void
  canReact: boolean
  onNeedProfile: () => void
  /** A sheet of the profile's is over it, whose ESC is its own. */
  covered: boolean
}) {
  const [first] = useState(opensAt)
  const view = useRef<HTMLDivElement>(null)
  const shade = useRef<HTMLDivElement>(null)
  const scroller = useRef<HTMLDivElement>(null)
  const list = useRef<HTMLUListElement>(null)
  const end = useRef<HTMLDivElement>(null)
  // The one it's come to rest on, whose photos are loaded in full.
  const [here, setHere] = useState(first)
  // Where that is, for keeping it there when there's more over it.
  const at = useRef<{ id: string; from: number } | null>(null)
  const leaving = useRef(false)
  const [options, setOptions] = useState<Post | null>(null)
  const [reporting, setReporting] = useState<Post | null>(null)
  const [liked, setLiked] = useState<Post | null>(null)
  const [sharing, setSharing] = useState<Post | null>(null)
  const ready = posts?.some((post) => post._id === first) === true

  // It opens at its post, and stays at whichever it's got to when newer ones
  // come in over it. Safari won't see to that itself.
  const entered = useRef(false)
  useLayoutEffect(() => {
    const box = scroller.current
    if (!box || !ready) return
    const { id, from } = at.current ?? { id: first, from: 0 }
    const card = cardIn(list.current, id)
    if (card) box.scrollTop += fromTop(card, box) - from
    if (entered.current) return
    entered.current = true
    at.current = { id: first, from: 0 }
    if (justOpened()) enter(view.current!, tileOf(first), card?.querySelector<HTMLElement>("[data-pictures]") ?? null)
  }, [posts, ready, first])

  const leave = useCallback(() => {
    const mine = view.current
    // Gone already, with the post it was of.
    if (!mine || leaving.current) return
    leaving.current = true
    const id = at.current?.id ?? first
    const [tile, picture] = [tileOf(id), cardIn(list.current, id)?.querySelector<HTMLElement>("[data-pictures]")]
    mine.style.pointerEvents = "none"
    mine.animate([{ opacity: 1 }, { opacity: 0 }], { duration: quiet() ? 160 : 240, easing: "ease-out", fill: "forwards" })
    if (quiet() || !tile || !picture || !isSeen(picture)) return void window.setTimeout(closePost, 220)
    goToTile(tile)
    // Whichever of its pictures is showing; any but the one its tile's of fades
    // into that.
    const [shown, same] = [picture.querySelector("[data-shown]") ?? picture, asItsTile(picture)]
    const { copy, done } = fly(shown, picture.getBoundingClientRect(), tile.getBoundingClientRect(), { ms: LEAVE_MS, fades: !same })
    copy.classList.add("bg-[#F3F3F3]", "dark:bg-[#191919]", "overflow-hidden")
    if (same) tile.style.visibility = "hidden"
    void done.then(() => {
      tile.style.visibility = ""
      copy.remove()
      closePost()
    })
  }, [first])

  useSwipeAway(view, shade, {
    home: () => {
      const id = at.current?.id ?? first
      const [tile, picture] = [tileOf(id), cardIn(list.current, id)?.querySelector<HTMLElement>("[data-pictures]") ?? null]
      if (tile) goToTile(tile)
      return { tile, picture, same: !picture || asItsTile(picture) }
    },
    leaving: () => {
      leaving.current = true
    },
    gone: closePost,
  })

  // Nothing under it is for a keyboard or a screen reader, till it's gone.
  useEffect(() => {
    const mine = view.current!
    const before = document.activeElement
    const others = [...(mine.parentElement?.children ?? [])].filter((other): other is HTMLElement => other !== mine && other instanceof HTMLElement && !other.inert)
    for (const other of others) other.inert = true
    mine.focus({ preventScroll: true })
    return () => {
      for (const other of others) other.inert = false
      if (before instanceof HTMLElement) before.focus({ preventScroll: true })
    }
  }, [])

  const busy = covered || options !== null || reporting !== null || liked !== null || sharing !== null
  useEffect(() => {
    if (busy) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") leave()
    }
    document.addEventListener("keydown", onKey)
    return () => document.removeEventListener("keydown", onKey)
  }, [busy, leave])

  // Which one it's at: the last whose top is over a third of the way down.
  const resting = useRef<number | undefined>(undefined)
  useEffect(() => () => window.clearTimeout(resting.current), [])
  function onScroll() {
    const box = scroller.current
    if (!box || !list.current || !entered.current || leaving.current) return
    let on: { id: string; from: number } | null = null
    for (const card of list.current.children) {
      const from = fromTop(card, box)
      if (on && from > box.clientHeight / 3) break
      on = { id: (card as HTMLElement).dataset.post!, from }
    }
    if (!on) return
    at.current = on
    const { id } = on
    window.clearTimeout(resting.current)
    resting.current = window.setTimeout(() => {
      setHere(id)
      movePost(id)
      const tile = tileOf(id)
      if (tile) goToTile(tile)
    }, REST_MS)
  }

  // More, a screen or two before the end.
  const latest = useRef(onMore)
  useEffect(() => {
    latest.current = onMore
  })
  useEffect(() => {
    if (!more || !ready || !end.current) return
    const watch = new IntersectionObserver(([entry]) => entry.isIntersecting && latest.current(), { root: scroller.current, rootMargin: "0px 0px 900px 0px" })
    watch.observe(end.current)
    return () => watch.disconnect()
  }, [more, ready, posts?.length])

  return (
    <>
    {/* Over the profile while it's swiped away, and under the bar along the
        bottom. */}
    <div ref={shade} aria-hidden className="pointer-events-none fixed inset-0 z-[29] bg-black/25 opacity-0 dark:bg-black/40" />
    <div
      ref={view}
      data-swipe="own"
      role="region"
      aria-label={`Posts from ${whose.username}`}
      tabIndex={-1}
      // Over the bar along the bottom, and what's behind the time and battery.
      className="fixed inset-0 z-[31] flex flex-col bg-white pt-[env(safe-area-inset-top,0px)] text-black outline-none dark:bg-neutral-950 dark:text-white"
    >
      <header className="grid h-[60px] shrink-0 grid-cols-[1fr_auto_1fr] items-center px-3 sm:h-[72px] sm:px-6">
        <button type="button" data-back onClick={leave} aria-label="Back to the profile" className="flex h-11 w-11 items-center justify-center">
          <ChevronLeftIcon className="h-6 w-6" />
        </button>
        <h2 className="flex flex-col items-center gap-0.5">
          <span className="text-sm tracking-[0.2em] sm:text-xs">POSTS</span>
          <span className="as-typed max-w-[52vw] truncate text-[13px] leading-tight text-black/60 dark:text-white/60">{whose.username}</span>
        </h2>
      </header>
      <div
        ref={scroller}
        // It goes to its post by itself.
        data-own-place
        onScroll={onScroll}
        className="no-scrollbar relative flex-1 overflow-x-hidden overflow-y-auto overscroll-contain [overflow-anchor:none]"
      >
        <div className="mx-auto w-full max-w-[520px] pb-[calc(2.5rem+env(safe-area-inset-bottom,0px))]">
          {!ready || !posts ? (
            <LoadingPost />
          ) : (
            <>
              <ul ref={list}>
                {posts.map((post) => (
                  <li key={post._id} data-post={post._id} className="pb-7">
                    <PostCard post={post} whose={whose} here={here === post._id} explain={first === post._id} canReact={canReact} onNeedProfile={onNeedProfile} onLikes={setLiked} onShare={setSharing} onOptions={post.source ? setOptions : setReporting} />
                  </li>
                ))}
              </ul>
              <div ref={end} />
              {more ? (
                <div role="status" className="flex justify-center pt-4">
                  <span className="sr-only">Loading more</span>
                  <HangerDrawing className="breathe w-11" />
                </div>
              ) : (
                // Room under the last for it to be come to.
                <div aria-hidden className="h-[18dvh]" />
              )}
            </>
          )}
        </div>
      </div>

      {options && (
        <PostOptions
          post={posts?.find((post) => post._id === options._id) ?? options}
          onRemoved={() => {
            setOptions(null)
            leave()
          }}
          onClose={() => setOptions(null)}
        />
      )}
      {reporting && <ReportSheet of={{ post: reporting._id }} onClose={() => setReporting(null)} />}
      {liked && <LikesSheet post={posts?.find((post) => post._id === liked._id) ?? liked} onClose={() => setLiked(null)} />}
      {sharing && <SharePostSheet post={sharing} username={whose.username} isPrivate={whose.isPrivate} onClose={() => setSharing(null)} />}
    </div>
    </>
  )
}

const PostCard = memo(function PostCard({
  post,
  whose,
  here,
  explain,
  canReact,
  onNeedProfile,
  onLikes,
  onShare,
  onOptions,
}: {
  post: Post
  whose: Whose
  here: boolean
  /** Who sees a rating, on the one it opened at. */
  explain: boolean
  canReact: boolean
  onNeedProfile: () => void
  onLikes: (post: Post) => void
  onShare: (post: Post) => void
  onOptions: (post: Post) => void
}) {
  const title = post.name ?? (post.kind === "PIECE" ? post.code : null)
  const made = post.kind === "OUTFIT" && post.pieces.length > 0 ? post : null
  return (
    <article aria-label={`${postTitle(post)}, from ${whose.username}`}>
      <div className="flex items-center gap-3 px-4 pt-1 pb-2.5 sm:px-0">
        <Avatar username={whose.username} url={whose.pictureUrl} className="h-10 w-10 text-[16px]" />
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="as-typed truncate text-[15px] leading-5 font-semibold">{whose.username}</span>
          <span className="truncate text-[10.5px] leading-4 tracking-[0.12em] text-black/65 uppercase dark:text-white/70">{postKind(post)}</span>
        </span>
        <button
          type="button"
          onClick={() => onOptions(post)}
          aria-label={post.source ? "Post options" : "Report this post"}
          aria-haspopup="dialog"
          className="-mr-3 flex h-11 w-11 shrink-0 items-center justify-center"
        >
          <MoreIcon className="h-5 w-5" />
        </button>
      </div>

      <Pictures post={post} full={here} />

      {/* Each line 25 pixels under the one before it, and the first 30 under
          the likes. What's pressed is taller than its line, and goes over
          the lines round it. */}
      <div className="flex flex-col px-4 sm:px-0">
        <Reactions post={post} canReact={canReact} onNeedProfile={onNeedProfile} onLikes={onLikes} onShare={onShare} explain={explain ? "pb-2.5" : undefined} />
        {title && <h3 className="text-[13.5px] leading-snug tracking-[0.12em] uppercase [overflow-wrap:anywhere]">{title}</h3>}
        {post.caption && (
          <p className={`as-typed ${title ? "pt-1.5" : ""} text-[14.5px] leading-[1.4] whitespace-pre-line [overflow-wrap:anywhere]`}>
            <span className="font-semibold">{whose.username}</span> {post.caption}
          </p>
        )}
        {made && <Pieces post={made} />}
        <time dateTime={new Date(post.createdAt).toISOString()} title={new Date(post.createdAt).toLocaleString()} className={`sentence ${made ? "-mt-px" : "pt-1.5"} text-[12.5px] text-black/55 dark:text-white/55`}>
          {agoInWords(post.createdAt)}
        </time>
      </div>
    </article>
  )
})

/** What an outfit's made of, and its tags, folded away till they're asked for. */
function Pieces({ post }: { post: Extract<Post, { kind: "OUTFIT" }> }) {
  const [open, setOpen] = useState(false)
  const said = post.pieces.length === 1 ? "PIECE" : `${post.pieces.length} PIECES`
  return (
    <div>
      <button
        type="button"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        className="-my-1 flex min-h-10 items-center gap-1.5 text-[11px] tracking-[0.14em] text-black/60 transition-colors hover:text-black dark:text-white/60 dark:hover:text-white"
      >
        {open ? "HIDE" : "SEE"} {said}
        <ChevronRightIcon className={`h-3.5 w-3.5 transition-transform duration-300 ${open ? "-rotate-90" : "rotate-90"}`} />
      </button>
      <div inert={!open} className={`grid transition-[grid-template-rows] duration-300 ease-out motion-reduce:transition-none ${open ? "grid-rows-[1fr]" : "grid-rows-[0fr]"}`}>
        <div className="overflow-hidden">
          {post.tags.length > 0 && (
            <div className="pt-2 pb-1">
              <TagPills tags={post.tags} />
            </div>
          )}
          <ul className="pb-5">
            {post.pieces.map((piece) => (
              <PieceRow key={piece._id} piece={piece} linked={false} />
            ))}
          </ul>
        </div>
      </div>
    </div>
  )
}

type Slide = { key: string; says: string; picture: ReactNode }

/**
 * A post's pictures, swiped through: a selfie in an outfit, if there is one,
 * the outfit laid flat, and each of its pieces; or a piece's front and back.
 * `full`: photos in full, not their small copies.
 */
function Pictures({ post, full }: { post: Post; full: boolean }) {
  const { strip, at, go } = useStrip()
  // The one it's come to rest on: the photos it slides past aren't loaded in full.
  const [on, setOn] = useState(0)
  useEffect(() => {
    const timer = setTimeout(() => setOn(at), 200)
    return () => clearTimeout(timer)
  }, [at])

  const slides: Slide[] = []
  const sharp = (index: number) => full && on === index
  // The one its tile in the grid is of.
  let tiled = 0
  if (post.kind === "OUTFIT") {
    if (post.selfieUrl) {
      tiled = 1
      slides.push({ key: "selfie", says: "A selfie", picture: <SelfieCover url={post.selfieUrl} pieces={post.pieces} picture={post.pictureUrl} alt={`A selfie in ${postTitle(post)}`} /> })
    }
    slides.push({
      key: "laid",
      says: "All the pieces",
      picture: (
        <Arriving>
          <TilePicture pieces={post.pieces} picture={post.pictureUrl} label={`The pieces of ${postTitle(post)}, laid out`} />
        </Arriving>
      ),
    })
    for (const piece of post.pieces) {
      if (!piece.frontImageUrl) continue
      const name = piece.name ?? piece.code
      slides.push({
        key: piece._id,
        says: name,
        picture: (
          <>
            <Photo small={smallFront(piece)} full={sharp(slides.length) ? piece.frontImageUrl : null} flip={piece.needsFlip} alt={name} />
            <span className="absolute inset-x-6 bottom-3.5 truncate text-center text-[10px] tracking-[0.2em] text-black/60 uppercase dark:text-white/65">{name}</span>
          </>
        ),
      })
    }
  } else {
    for (const { side, small, url, flip, alt } of sidesOf(post)) {
      slides.push({ key: side, says: side === "back" ? "The back" : "The front", picture: <Photo small={small} full={sharp(slides.length) ? url : null} flip={flip} alt={alt} /> })
    }
  }

  const arrow = "absolute top-1/2 hidden h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full bg-white/80 text-black shadow-sm transition-opacity disabled:opacity-0 [@media(hover:hover)]:flex dark:bg-neutral-800/80 dark:text-white"
  return (
    <div role="group" aria-roledescription="carousel" aria-label={slides.length > 1 ? `Picture ${at + 1} of ${slides.length}` : undefined}>
      {/* On the same ground as its tile, and the same shape. */}
      <div data-pictures data-as-tile={at === tiled ? "" : undefined} className="relative aspect-[4/5] w-full overflow-hidden bg-[#F3F3F3] sm:rounded-xl dark:bg-[#191919]">
        <div
          {...strip}
          // At the first, a swipe the other way is back to the profile.
          data-swipes={at === 0 ? "left" : undefined}
        >
          {slides.map(({ key, says, picture }, index) => (
            <div key={key} data-shown={index === at ? "" : undefined} aria-hidden={index !== at} aria-label={says} className="relative h-full w-full shrink-0 snap-center snap-always overflow-hidden">
              {picture}
            </div>
          ))}
        </div>
        {slides.length > 1 && (
          <>
            <span aria-hidden className="absolute top-3.5 right-3.5 flex h-7 items-center rounded-full bg-black/45 px-3 text-[12px] text-white tabular-nums dark:bg-white/20">
              {at + 1}/{slides.length}
            </span>
            <button type="button" onClick={() => go(at - 1)} disabled={at === 0} aria-label="The picture before" className={`${arrow} left-3`}>
              <ChevronLeftIcon className="h-5 w-5" />
            </button>
            <button type="button" onClick={() => go(at + 1)} disabled={at === slides.length - 1} aria-label="The next picture" className={`${arrow} right-3`}>
              <ChevronRightIcon className="h-5 w-5" />
            </button>
          </>
        )}
      </div>
      {slides.length > 1 ? <Dots of={slides.length} at={at} /> : <div className="h-2.5" />}
    </div>
  )
}

const LoadingPost = () => (
  <SkeletonPage label="Loading posts" className="flex flex-col">
    <span className="flex items-center gap-3 px-4 pt-1 pb-2.5 sm:px-0">
      <Skeleton className="h-10 w-10 rounded-full" />
      <Skeleton className="h-3 w-28 rounded-full" />
    </span>
    <Skeleton className="aspect-[4/5] w-full" />
    <Skeleton className="mx-4 mt-5 h-3 w-44 rounded-full sm:mx-0" />
  </SkeletonPage>
)
