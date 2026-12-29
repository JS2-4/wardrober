"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import { api } from "@/convex/_generated/api"
import { useDeviceMutation, useDeviceQuery } from "@/contexts/device"
import { Sheet } from "@/components/Sheet"
import { Skeleton, SkeletonPage } from "@/components/Skeleton"
import { Avatar, doneButton, filledButton, note, Problem, softButton, useAttempt } from "./parts"
import { pageOf } from "../address"

// The people a profile knows (convex/follows.ts): its followers, who it
// follows, and who's asked to follow it, each in a sheet, and what PEOPLE on
// the feed (app/feed) shares with them.

type Person = { username: string; name: string | null; pictureUrl: string | null }

export const profileHref = (username: string) => pageOf("person", username)

/**
 * Someone in a list, to their profile; `children` are what can be done about
 * them, `about` a word on them, and `under` a line of its own.
 */
export function PersonRow({
  person,
  about,
  under,
  onGo,
  className = "",
  style,
  children,
}: {
  person: Person
  about?: string
  under?: React.ReactNode
  onGo?: () => void
  className?: string
  style?: React.CSSProperties
  children?: React.ReactNode
}) {
  return (
    <li className={`flex items-center gap-3 py-2.5 ${className}`} style={style}>
      <Link href={profileHref(person.username)} onClick={onGo} className="flex min-w-0 flex-1 items-center gap-3">
        <Avatar username={person.username} url={person.pictureUrl} className="h-11 w-11 text-base" />
        <span className="flex min-w-0 flex-col gap-0.5">
          <span className="as-typed truncate text-[16px] leading-snug">{person.username}</span>
          {(person.name || about) && (
            <span className="truncate text-[12px] text-black/55 dark:text-white/55">
              <span className="as-typed">{person.name}</span>
              {person.name && about && " · "}
              {about && <span className="text-[10.5px] tracking-[0.1em]">{about}</span>}
            </span>
          )}
          {under && <span className="truncate text-[10.5px] tracking-[0.1em] text-black/55 dark:text-white/55">{under}</span>}
        </span>
      </Link>
      {children && <span className="flex shrink-0 gap-2">{children}</span>}
    </li>
  )
}

export const LoadingPeople = () => (
  <SkeletonPage label="Loading" className="flex flex-col gap-5 py-3">
    {[0, 1, 2].map((i) => (
      <span key={i} className="flex items-center gap-3">
        <Skeleton className="h-11 w-11 rounded-full" />
        <Skeleton className="h-2.5 w-28 rounded-full" />
      </span>
    ))}
  </SkeletonPage>
)

/** FOLLOWERS or FOLLOWING. On your own profile, each follower can be removed. */
export function PeopleSheet({ username, list, own, onClose }: { username: string; list: "followers" | "following"; own: boolean; onClose: () => void }) {
  const people = useDeviceQuery(api.follows.people, { username, list })
  const removeFollower = useDeviceMutation(api.follows.removeFollower)
  const unfollow = useDeviceMutation(api.follows.unfollow)
  const { busy, problem, attempt } = useAttempt()
  return (
    <Sheet title={list.toUpperCase()} onClose={onClose}>
      {(close) => (
        <div className="flex min-h-[180px] flex-col">
          {own && list === "following" && (
            <Link href="/feed?tab=people" onClick={close} className={`${softButton} mb-2 h-11!`}>
              FIND PEOPLE
            </Link>
          )}
          {people === undefined ? (
            <LoadingPeople />
          ) : !people || people.length === 0 ? (
            <p className={`${note} py-6 text-center`}>
              {list === "followers" ? "No followers yet." : "Not following anyone yet."}
            </p>
          ) : (
            <ul>
              {people.map((person) => (
                <PersonRow key={person.username} person={person} onGo={close}>
                  {own && (
                    <button
                      type="button"
                      disabled={busy !== null}
                      onClick={() =>
                        attempt(person.username, () => (list === "followers" ? removeFollower : unfollow)({ username: person.username }))
                      }
                      aria-label={`${list === "followers" ? "Remove" : "Unfollow"} ${person.username}`}
                      className={softButton}
                    >
                      {list === "followers" ? "REMOVE" : "UNFOLLOW"}
                    </button>
                  )}
                </PersonRow>
              ))}
            </ul>
          )}
          <Problem>{problem}</Problem>
        </div>
      )}
    </Sheet>
  )
}

/** FOLLOW REQUESTS: yes or no to each. */
export function RequestsSheet({ onClose }: { onClose: () => void }) {
  const people = useDeviceQuery(api.follows.requests)
  const answer = useDeviceMutation(api.follows.answer)
  const { busy, problem, attempt } = useAttempt()
  return (
    <Sheet title="FOLLOW REQUESTS" onClose={onClose}>
      {(close) => (
        <div className="flex min-h-[180px] flex-col">
          {people === undefined ? (
            <LoadingPeople />
          ) : people.length === 0 ? (
            <p className={`${note} py-6 text-center`}>Nobody&apos;s waiting.</p>
          ) : (
            <ul>
              {people.map((person) => (
                <PersonRow key={person.username} person={person} onGo={close}>
                  <button
                    type="button"
                    disabled={busy !== null}
                    onClick={() => attempt(person.username, () => answer({ username: person.username, accept: true }))}
                    aria-label={`Accept ${person.username}`}
                    className={filledButton}
                  >
                    ACCEPT
                  </button>
                  <button
                    type="button"
                    disabled={busy !== null}
                    onClick={() => attempt(person.username, () => answer({ username: person.username, accept: false }))}
                    aria-label={`Decline ${person.username}`}
                    className={softButton}
                  >
                    DECLINE
                  </button>
                </PersonRow>
              ))}
            </ul>
          )}
          <Problem>{problem}</Problem>
        </div>
      )}
    </Sheet>
  )
}

/** UNFOLLOW?, asked first: following someone private again takes their yes. */
export function UnfollowSheet({ username, isPrivate, onClose }: { username: string; isPrivate: boolean; onClose: () => void }) {
  const unfollow = useDeviceMutation(api.follows.unfollow)
  const { busy, problem, attempt } = useAttempt()
  return (
    <Sheet title="UNFOLLOW?" onClose={onClose}>
      {(close) => (
        <div className="flex flex-col gap-4 pb-1">
          <p className={note}>
            You&apos;ll stop following <span className="as-typed">@{username}</span>, and their posts will leave your feed.
            {isPrivate ? " They're private, so following again takes asking." : ""}
          </p>
          <Problem>{problem}</Problem>
          <button
            type="button"
            disabled={busy !== null}
            onClick={async () => {
              if (await attempt("unfollow", () => unfollow({ username }))) close()
            }}
            className={doneButton}
          >
            {busy ? "UNFOLLOWING…" : "UNFOLLOW"}
          </button>
        </div>
      )}
    </Sheet>
  )
}

type Known = Person & { isPrivate: boolean; relation: "none" | "asked" | "following"; followsYou: boolean }

/** Where you stand with someone, and the way to change it: FOLLOW, REQUESTED, FOLLOWING. */
export function FollowButton({ person, onProblem }: { person: Known; onProblem: (problem: string | null) => void }) {
  const follow = useDeviceMutation(api.follows.follow)
  const unfollow = useDeviceMutation(api.follows.unfollow)
  const { busy, problem, attempt } = useAttempt()
  const [leaving, setLeaving] = useState(false)
  const { username, relation } = person
  useEffect(() => onProblem(problem), [problem, onProblem])
  return (
    <>
      {relation === "none" ? (
        <button type="button" disabled={busy !== null} onClick={() => attempt("follow", () => follow({ username }))} aria-label={`Follow ${username}`} className={`${filledButton} h-11!`}>
          {person.followsYou ? "FOLLOW BACK" : "FOLLOW"}
        </button>
      ) : relation === "asked" ? (
        <button
          type="button"
          disabled={busy !== null}
          onClick={() => attempt("unfollow", () => unfollow({ username }))}
          aria-label={`Take back your request to follow ${username}`}
          className={`${softButton} h-11!`}
        >
          REQUESTED
        </button>
      ) : (
        <button type="button" onClick={() => setLeaving(true)} aria-label={`Following ${username}. Unfollow`} className={`${softButton} h-11!`}>
          FOLLOWING
        </button>
      )}
      {leaving && <UnfollowSheet username={username} isPrivate={person.isPrivate} onClose={() => setLeaving(false)} />}
    </>
  )
}
