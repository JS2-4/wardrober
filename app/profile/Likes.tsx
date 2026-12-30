"use client"

import { api } from "@/convex/_generated/api"
import { useDeviceResult } from "@/contexts/device"
import { Sheet } from "@/components/Sheet"
import { LoadingPeople, PersonRow } from "./People"
import type { Post } from "./Post"
import { note } from "./parts"

// How tall someone in the list is, and how many it opens with room for.
const ROW = 64
const ROOM = 6

/**
 * Who likes a post of yours (convex/posts.ts likers), from the number by its
 * heart: up from the bottom, then each of them after the one before.
 */
export function LikesSheet({ post, onClose }: { post: Post; onClose: () => void }) {
  const { data: people, error } = useDeviceResult(api.posts.likers, { id: post._id })
  const count = post.likes?.count ?? 0
  return (
    <Sheet title="LIKED BY" about={count === 0 ? undefined : count === 1 ? "1 PERSON" : `${count.toLocaleString()} PEOPLE`} onClose={onClose}>
      {(close) => (
        // As tall as it'll be from the start, so it doesn't jump as they come.
        <div className="flex flex-col" style={{ minHeight: Math.max(2, Math.min(count, ROOM)) * ROW }}>
          {error ? (
            <p role="alert" className={`${note} py-6 text-center`}>
              That didn&apos;t load. Check your connection and try again.
            </p>
          ) : people === undefined ? (
            <LoadingPeople />
          ) : !people || people.length === 0 ? (
            <p className={`${note} py-6 text-center`}>No likes yet. When someone likes it, they&apos;ll be here.</p>
          ) : (
            <ul>
              {people.map((person, i) => (
                <PersonRow
                  key={person.username}
                  person={person}
                  onGo={close}
                  className="rise-in"
                  style={{ animationDelay: `${140 + Math.min(i, 8) * 45}ms` }}
                />
              ))}
            </ul>
          )}
        </div>
      )}
    </Sheet>
  )
}
