"use client"

import { useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { api } from "@/convex/_generated/api"
import { asUsername, USERNAME } from "@/convex/profileRules"
import { useDeviceMutation, useDeviceQuery } from "@/contexts/device"
import { Sheet } from "@/components/Sheet"
import { Skeleton, SkeletonPage } from "@/components/Skeleton"
import { Avatar, doneButton, field, fieldName, filledButton, note, Problem, softButton, useAttempt } from "./parts"

// The people a profile knows (convex/follows.ts): its followers, who it
// follows, and who's asked to follow it, each in a sheet; and FIND SOMEONE,
// by their username. Nobody's suggested to anybody.

type Person = { username: string; name: string | null; pictureUrl: string | null }

export const profileHref = (username: string) => `/u/${encodeURIComponent(username)}`

/** Someone in a list, to their profile; `children` are what can be done about them. */
export function PersonRow({ person, onGo, children }: { person: Person; onGo?: () => void; children?: React.ReactNode }) {
  return (
    <li className="flex items-center gap-3 py-2.5">
      <Link href={profileHref(person.username)} onClick={onGo} className="flex min-w-0 flex-1 items-center gap-3">
        <Avatar username={person.username} url={person.pictureUrl} className="h-11 w-11 text-base" />
        <span className="flex min-w-0 flex-col gap-0.5">
          <span className="truncate text-[14px]">{person.username}</span>
          {person.name && <span className="truncate text-[12px] text-black/50 dark:text-white/50">{person.name}</span>}
        </span>
      </Link>
      {children && <span className="flex shrink-0 gap-2">{children}</span>}
    </li>
  )
}

const LoadingPeople = () => (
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
          {people === undefined ? (
            <LoadingPeople />
          ) : !people || people.length === 0 ? (
            <p className={`${note} py-6 text-center`}>
              {list === "followers" ? "NO FOLLOWERS YET." : "NOT FOLLOWING ANYONE YET."}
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
            <p className={`${note} py-6 text-center`}>NOBODY&apos;S WAITING.</p>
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

/** FIND SOMEONE, by their whole username: there's no list of people to look through. */
export function FindSheet({ onClose }: { onClose: () => void }) {
  const router = useRouter()
  const [typed, setTyped] = useState("")
  const username = asUsername(typed)
  return (
    <Sheet title="FIND SOMEONE" onClose={onClose}>
      {(close) => (
        <form
          onSubmit={(event) => {
            event.preventDefault()
            if (!USERNAME.test(username)) return
            close()
            router.push(profileHref(username))
          }}
          className="flex flex-col gap-4 pb-1"
        >
          <label className="flex flex-col gap-2">
            <span className={fieldName}>THEIR USERNAME</span>
            <input
              value={typed}
              onChange={(event) => setTyped(event.target.value)}
              autoCapitalize="none"
              autoCorrect="off"
              autoComplete="off"
              spellCheck={false}
              className={`${field} h-11`}
            />
          </label>
          <p className={note}>ASK THEM FOR IT, OR FOR THEIR PROFILE&apos;S LINK.</p>
          <button type="submit" disabled={!USERNAME.test(username)} className={doneButton}>
            GO TO THEIR PROFILE
          </button>
        </form>
      )}
    </Sheet>
  )
}
