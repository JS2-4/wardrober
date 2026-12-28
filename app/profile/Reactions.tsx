"use client"

import { useEffect, useRef, useState } from "react"
import { api } from "@/convex/_generated/api"
import { useDeviceMutation } from "@/contexts/device"
import { HeartIcon, StarIcon } from "@/components/icons"
import type { Post } from "./Post"
import { note, Problem, useAttempt } from "./parts"

// Under a post (convex/posts.ts), here and on the feed: the like on the left
// and the rating on the right, whichever its closet chose. What you tap shows
// at once, and goes back if it doesn't go through. The closet itself sees
// what the post's been given instead, once there's anything to see.
export function Reactions({
  post,
  canReact,
  onNeedProfile,
}: {
  post: Post
  /** Whether whoever's looking has a profile to do it with. */
  canReact: boolean
  onNeedProfile: () => void
}) {
  const like = useDeviceMutation(api.posts.like)
  const rate = useDeviceMutation(api.posts.rate)
  const { problem, attempt } = useAttempt()
  // Tapped, and not yet what the server says.
  const [liking, setLiking] = useState<boolean | null>(null)
  const [rating, setRating] = useState<{ stars: number | null } | null>(null)
  const [choosing, setChoosing] = useState(false)
  // The stars fold away a moment after one's picked.
  const folding = useRef<number | undefined>(undefined)
  useEffect(() => () => window.clearTimeout(folding.current), [])
  const { likes, stars } = post

  if (post.source) {
    const liked = likes && likes.count > 0
    const rated = stars && stars.average !== null
    if (!liked && !rated) return null
    return (
      <div className="flex min-h-9 items-center justify-between gap-5 text-[12.5px] tabular-nums">
        {liked ? (
          <span className="flex items-center gap-2">
            <HeartIcon className="h-5 w-5" />
            {likes.count === 1 ? "1 like" : `${likes.count} likes`}
          </span>
        ) : (
          <span />
        )}
        {rated && (
          <span className="flex items-center gap-2">
            <StarIcon filled className="h-5 w-5" />
            {stars.average!.toFixed(1)} from {stars.raters === 1 ? "1 rating" : `${stars.raters} ratings`}
          </span>
        )}
      </div>
    )
  }

  if (!likes && !stars) return null
  const liked = liking ?? likes?.yours ?? false
  const given = rating ? rating.stars : (stars?.yours ?? null)
  const count = likes ? likes.count + Number(liked) - Number(likes.yours) : 0

  async function tapHeart() {
    if (!canReact) return onNeedProfile()
    setLiking(!liked)
    await attempt("like", () => like({ id: post._id, liked: !liked }))
    setLiking(null)
  }
  async function give(next: number | null) {
    setRating({ stars: next })
    window.clearTimeout(folding.current)
    folding.current = window.setTimeout(() => setChoosing(false), 500)
    await attempt("rate", () => rate({ id: post._id, stars: next }))
    setRating(null)
  }

  const what = post.kind === "OUTFIT" ? "look" : "piece"
  return (
    <div className="flex flex-col">
      <div className="-mx-2.5 flex min-h-11 items-center justify-between gap-4">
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
        {stars && (
          <button
            type="button"
            onClick={() => (canReact ? setChoosing(!choosing) : onNeedProfile())}
            aria-expanded={choosing}
            className="flex h-11 items-center gap-2 px-2.5 text-[12.5px] text-black/75 transition-colors hover:text-black dark:text-white/80 dark:hover:text-white"
          >
            <StarIcon filled={given !== null} className={`h-[22px] w-[22px] ${given === null ? "" : "text-black dark:text-white"}`} />
            {given === null ? `Rate this ${what}` : `You rated it ${given}`}
          </button>
        )}
      </div>

      {stars && choosing && (
        <div className="animate-fade-in flex flex-col gap-1.5 pt-1 pb-2">
          <div className="flex items-center justify-between">
            <div role="radiogroup" aria-label={`Rate this ${what}`} className="-ml-2 flex">
              {[1, 2, 3, 4, 5].map((n) => (
                <button
                  key={n}
                  type="button"
                  role="radio"
                  aria-checked={given === n}
                  aria-label={n === 1 ? "1 star" : `${n} stars`}
                  onClick={() => give(n)}
                  className="flex h-11 w-11 items-center justify-center transition-transform active:scale-90"
                >
                  <StarIcon
                    filled={n <= (given ?? 0)}
                    className={`h-7 w-7 transition-colors ${n <= (given ?? 0) ? "text-black dark:text-white" : "text-black/45 dark:text-white/40"}`}
                  />
                </button>
              ))}
            </div>
            {given !== null && (
              <button
                type="button"
                onClick={() => give(null)}
                className="h-11 px-1 text-[12.5px] text-black/60 underline underline-offset-4 hover:text-black dark:text-white/60 dark:hover:text-white"
              >
                Remove
              </button>
            )}
          </div>
          <p className={note}>Only whoever posted it sees ratings, and never who gave them.</p>
        </div>
      )}
      <Problem>{problem}</Problem>
    </div>
  )
}
