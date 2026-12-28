"use client"

import { useState } from "react"
import { api } from "@/convex/_generated/api"
import { useDeviceMutation } from "@/contexts/device"
import { HeartIcon, StarIcon } from "@/components/icons"
import type { Post } from "./Post"
import { note, Problem, useAttempt } from "./parts"

// Under a post (convex/posts.ts): the heart, five stars, or both, as its
// closet chose. What you tap shows at once, and goes back if it doesn't go
// through. The closet itself sees what it's been given instead.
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
  const { likes, stars } = post
  if (!likes && !stars) return null

  if (post.source) {
    return (
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-[11px] tracking-[0.12em]">
        {likes && (
          <span className="flex items-center gap-1.5">
            <HeartIcon className="h-[18px] w-[18px]" />
            {likes.count === 0 ? "NO LIKES YET" : likes.count === 1 ? "1 LIKE" : `${likes.count} LIKES`}
          </span>
        )}
        {stars && (
          <span className="flex items-center gap-1.5">
            <StarIcon className="h-[18px] w-[18px]" />
            {stars.average === null
              ? "NO RATINGS YET"
              : `${stars.average.toFixed(1)} / 5 · ${stars.raters === 1 ? "1 RATING" : `${stars.raters} RATINGS`}`}
          </span>
        )}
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
    // The same one again takes it back.
    const next = given === n ? null : n
    setRating({ stars: next })
    await attempt("rate", () => rate({ id: post._id, stars: next }))
    setRating(null)
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="-ml-2 flex flex-wrap items-center gap-x-4">
        {likes && (
          <button
            type="button"
            onClick={tapHeart}
            aria-pressed={liked}
            aria-label={liked ? "Unlike" : "Like"}
            className="flex h-11 items-center gap-1.5 px-2 transition-transform active:scale-90"
          >
            <HeartIcon filled={liked} className="h-6 w-6" />
            {count > 0 && <span className="text-[12px] tabular-nums">{count}</span>}
          </button>
        )}
        {stars && (
          <div role="radiogroup" aria-label="Your rating" className="flex">
            {[1, 2, 3, 4, 5].map((n) => (
              <button
                key={n}
                type="button"
                role="radio"
                aria-checked={given === n}
                aria-label={n === 1 ? "1 star" : `${n} stars`}
                onClick={() => tapStar(n)}
                className="flex h-11 w-9 items-center justify-center transition-transform active:scale-90"
              >
                <StarIcon
                  filled={n <= (given ?? 0)}
                  className={`h-6 w-6 transition-colors ${n <= (given ?? 0) ? "text-black dark:text-white" : "text-black/30 dark:text-white/35"}`}
                />
              </button>
            ))}
          </div>
        )}
      </div>
      {stars && <p className={note}>ONLY THEY SEE THE STARS.</p>}
      <Problem>{problem}</Problem>
    </div>
  )
}
