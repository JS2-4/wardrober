"use client"

import { usePathname, useRouter } from "next/navigation"
import { afterProfile, SERVICES } from "@/contexts/account"
import { Sheet } from "@/components/Sheet"
import { doneButton, note } from "./parts"

// Following, liking, rating and posting each take a profile, so that each is
// one person's, and making one takes signing in while that's on
// (convex/profiles.ts). What someone without one is told, wherever they try,
// and the way to make one and come back.

const WHY = {
  follow: "Following takes a profile of your own, so people can see who's asking.",
  react: "Likes and ratings take a profile of your own, so each one is a real person's.",
  post: "Posting takes a profile of your own. It starts private: only followers you approve see it.",
  feed: "Follow people you know to see the outfits and pieces they share. That takes a profile of your own.",
  people: "Finding and following people takes a profile of your own.",
  notices: "With a profile, you'll hear here when someone follows you, likes a post or rates it.",
} as const
export type Reason = keyof typeof WHY

// Signing in comes first, where there's any to do.
const HOW = SERVICES.length > 0 ? " You'll sign in first, then come back here." : " You'll come back here after."

/** Says why, and goes to make one. */
export function NeedProfile({ reason, onGo }: { reason: Reason; onGo?: () => void }) {
  const router = useRouter()
  const pathname = usePathname()
  return (
    <>
      <p className={`${note} text-[14px]`}>
        {WHY[reason]}
        {HOW}
      </p>
      <button
        type="button"
        onClick={() => {
          onGo?.()
          afterProfile.set(`${pathname}${window.location.search}`)
          router.push("/profile")
        }}
        className={doneButton}
      >
        MAKE A PROFILE
      </button>
    </>
  )
}

export function NeedProfileSheet({ reason, onClose }: { reason: Reason; onClose: () => void }) {
  return (
    <Sheet title="MAKE A PROFILE FIRST" onClose={onClose}>
      <div className="flex flex-col gap-4 pb-1">
        <NeedProfile reason={reason} />
      </div>
    </Sheet>
  )
}
