"use client"

import { useState } from "react"
import { api } from "@/convex/_generated/api"
import { useDeviceMutation } from "@/contexts/device"
import { HelpNote } from "@/components/HelpNote"
import { HeartIcon, ShareIcon, StarIcon } from "@/components/icons"
import type { Post } from "./Post"
import { Problem, useAttempt } from "./parts"

// Under a post (convex/posts.ts), here and on the feed: the like on the left
// and five stars on the right, whichever its closet chose. What you tap shows
// at once, and goes back if it doesn't go through; tapping the star you gave
// takes it back. The closet itself sees what the post's been given instead,
// if that's nothing yet too, and its likes say who they're from (./Likes.tsx).
// Furthest right, on a profile, sharing it (./ShareProfile.tsx). On the feed
// that's beside its name.
export function Reactions({
  post,
  canReact,
  onNeedProfile,
  onLikes,
  onShare,
  explain,
  short = false,
}: {
  post: Post
  /** Whether whoever's looking has a profile to do it with. */
  canReact: boolean
  onNeedProfile: () => void
  /** On a post of your own: to see who likes it. */
  onLikes?: (post: Post) => void
  onShare?: (post: Post) => void
  /** Says who sees a rating, where there's room to, and the room under that. */
  explain?: "pb-1" | "pb-2.5"
  /** Where there isn't room to say how many ratings there are in words. */
  short?: boolean
}) {
  const like = useDeviceMutation(api.posts.like)
  const rate = useDeviceMutation(api.posts.rate)
  const { problem, attempt } = useAttempt()
  // Tapped, and not yet what the server says.
  const [liking, setLiking] = useState<boolean | null>(null)
  const [rating, setRating] = useState<{ stars: number | null } | null>(null)
  const { likes, stars } = post

  if (!likes && !stars && !onShare) return null

  if (post.source) {
    const rated = stars !== null && stars.average !== null
    return (
      <div className="flex min-h-11 items-center justify-between gap-5 text-[11.5px] tracking-[0.08em] whitespace-nowrap tabular-nums">
        {likes ? (
          <button
            type="button"
            onClick={() => onLikes?.(post)}
            aria-haspopup="dialog"
            aria-label={`${likes.count === 1 ? "1 like" : `${likes.count} likes`}. See who`}
            className="-ml-2.5 flex h-11 items-center gap-2 px-2.5 transition-transform active:scale-95"
          >
            <HeartIcon className="h-5 w-5" />
            {likes.count === 1 ? "1 like" : `${likes.count} likes`}
          </button>
        ) : (
          <span />
        )}
        <span className="flex items-center gap-3">
          {stars && (
            <span className="flex items-center gap-2">
              <StarIcon filled={rated} className="h-5 w-5" />
              {!rated ? (
                "0 ratings"
              ) : short ? (
                <span aria-label={`${stars.average!.toFixed(1)} from ${stars.raters === 1 ? "1 rating" : `${stars.raters} ratings`}`} role="img">
                  {stars.average!.toFixed(1)} ({stars.raters})
                </span>
              ) : (
                `${stars.average!.toFixed(1)} from ${stars.raters === 1 ? "1 rating" : `${stars.raters} ratings`}`
              )}
            </span>
          )}
          {onShare && <ShareButton onShare={() => onShare(post)} className="-mr-3" size="h-5 w-5" />}
        </span>
      </div>
    )
  }

  const liked = liking ?? likes?.yours ?? false
  const given = rating ? rating.stars : (stars?.yours ?? null)
  const count = likes ? likes.count + Number(liked) - Number(likes.yours) : 0

  async function tapHeart() {
    if (!canReact) return onNeedProfile()
    setLiking(!liked)
    await attempt("like", () => like({ id: post._id, liked: !liked }))
    setLiking(null)
  }
  async function tapStar(n: number) {
    if (!canReact) return onNeedProfile()
    const next = given === n ? null : n
    setRating({ stars: next })
    await attempt("rate", () => rate({ id: post._id, stars: next }))
    setRating(null)
  }

  return (
    <div className="flex flex-col">
      <div className="-mr-[5px] -ml-2.5 flex min-h-11 items-center justify-between gap-1">
        {likes ? (
          <button
            type="button"
            onClick={tapHeart}
            aria-pressed={liked}
            aria-label={`${liked ? "Unlike" : "Like"}${count > 0 ? `, ${count === 1 ? "1 like" : `${count} likes`}` : ""}`}
            className="flex h-11 min-w-11 items-center gap-2 px-2.5 transition-transform active:scale-95"
          >
            <HeartIcon filled={liked} className="h-6 w-6" />
            {count > 0 && <span className="text-[12.5px] tabular-nums">{count}</span>}
          </button>
        ) : (
          <span />
        )}
        <div className="flex items-center gap-1">
          {stars && (
            <div role="group" aria-label={`Rate this ${post.kind === "OUTFIT" ? "look" : "piece"}`} className="flex">
              {[1, 2, 3, 4, 5].map((n) => (
                <button
                  key={n}
                  type="button"
                  aria-pressed={given === n}
                  aria-label={n === 1 ? "1 star" : `${n} stars`}
                  title={given === n ? "Tap again to take it back" : undefined}
                  onClick={() => tapStar(n)}
                  className="flex h-11 w-[var(--star,34px)] items-center justify-center transition-transform active:scale-90"
                >
                  <StarIcon
                    filled={n <= (given ?? 0)}
                    className={`h-6 w-6 transition-colors ${n <= (given ?? 0) ? "text-black dark:text-white" : "text-black/45 dark:text-white/45"}`}
                  />
                </button>
              ))}
            </div>
          )}
          {onShare && <ShareButton onShare={() => onShare(post)} className="-mr-[5px]" />}
        </div>
      </div>
      {explain && stars && (
        <HelpNote id="ratings" className={`pt-0.5 ${explain}`}>
          Only whoever posted it sees ratings, and never who gave them.{given !== null && " Tap your star again to take it back."}
        </HelpNote>
      )}
      <Problem>{problem}</Problem>
    </div>
  )
}

/** Its picture, not the room round it for a finger, is what comes to the edge. */
export const ShareButton = ({ onShare, className, size = "h-6 w-6" }: { onShare: () => void; className: string; size?: string }) => (
  <button
    type="button"
    onClick={onShare}
    aria-haspopup="dialog"
    aria-label="Share post"
    className={`${className} flex h-11 w-11 shrink-0 items-center justify-center transition-transform active:scale-95`}
  >
    <ShareIcon className={size} />
  </button>
)
