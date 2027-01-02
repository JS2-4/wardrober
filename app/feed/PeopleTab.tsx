"use client"

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react"
import { useConvex } from "convex/react"
import type { FunctionReturnType } from "convex/server"
import { api } from "@/convex/_generated/api"
import { useDevice, useDeviceQuery, useDeviceResult } from "@/contexts/device"
import { ChevronRightIcon, CloseIcon, SearchIcon } from "@/components/icons"
import { NeedProfile } from "../profile/NeedProfile"
import { FollowButton, LoadingPeople, PersonRow, RequestsSheet } from "../profile/People"
import { PullToReload } from "@/components/PullToReload"
import { useStill } from "@/components/SwipeTabs"
import { Problem } from "../profile/parts"
import { left, useLastShown } from "./left"
import { column, DidntLoad, useSlow } from "./parts"

// PEOPLE: finding someone by their username or name, your own followers and
// who you follow, each with where you stand, and under them a few people you
// might follow (convex/follows.ts).

// What's said when there's nobody to show, in capitals as the tabs over it are.
const capitals = "text-[11px] leading-relaxed tracking-[0.1em] text-black/60 dark:text-white/60"

// The fewest letters worth searching for, as the server has it
// (SHORTEST_SEARCH in convex/follows.ts).
const FEWEST = 2

export function PeopleTab({ scroller, enter }: { scroller: RefObject<HTMLDivElement | null>; enter: string }) {
  const still = useStill()
  const mine = useDeviceQuery(api.profiles.mine)
  const waiting = useDeviceQuery(api.follows.waiting) ?? 0
  const [typed, setTyped] = useState(left.people.typed)
  const [list, setList] = useState(left.people.list)
  const [answering, setAnswering] = useState(false)
  // Asked once typing stops.
  const [asked, setAsked] = useState(typed.trim())
  useEffect(() => {
    left.people.typed = typed
    const timer = setTimeout(() => setAsked(typed.trim()), 250)
    return () => clearTimeout(timer)
  }, [typed])
  const searching = typed.trim().replace(/^@/, "").length >= FEWEST

  // Pulled down: who's suggested is asked for again, and once that's here, so
  // is whatever's new in the lists over it.
  const convex = useConvex()
  const device = useDevice()
  const [suggested, setSuggested] = useState<Suggestions | undefined>(undefined)
  async function reload() {
    if (device) setSuggested(await convex.query(api.follows.suggested, { device }))
  }

  // Back to where it was left, once the list it was in is there, and what's
  // under that.
  const [here, setHere] = useState(false)
  const ready = useCallback(() => setHere(true), [])
  const restored = useRef(false)
  useLayoutEffect(() => {
    if (!here || restored.current) return
    restored.current = true
    scroller.current?.scrollTo({ top: left.people.top })
  }, [here, scroller])

  return (
    <PullToReload
      scroller={scroller}
      onReload={reload}
      // It goes back to where it was by itself (./left.ts).
      data-own-place
      onScroll={(event) => {
        if (restored.current) left.people.top = event.currentTarget.scrollTop
      }}
      className="no-scrollbar flex-1 overflow-x-hidden overflow-y-auto"
    >
      <div className={`${column} pt-4 ${still ? "" : enter}`}>
        {mine === undefined ? (
          <LoadingPeople />
        ) : mine === null ? (
          <div className="mx-auto flex max-w-[360px] flex-col gap-5 pt-8">
            <h2 className="text-[16px] leading-snug tracking-[0.12em]">Find people you know</h2>
            <NeedProfile reason="people" />
          </div>
        ) : (
          <>
            <label className="flex h-11 items-center gap-2.5 rounded-lg border border-black/15 pl-3 focus-within:border-black/40 dark:border-white/20 dark:focus-within:border-white/45">
              <SearchIcon className="h-[18px] w-[18px] shrink-0 text-black/55 dark:text-white/55" />
              <input
                type="search"
                enterKeyHint="search"
                value={typed}
                onChange={(event) => setTyped(event.target.value)}
                placeholder="SEARCH USERNAME OR NAME"
                aria-label="Search by username or name"
                autoCapitalize="none"
                autoCorrect="off"
                autoComplete="off"
                spellCheck={false}
                className="h-full min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-[12px] placeholder:tracking-[0.12em] placeholder:text-black/55 dark:placeholder:text-white/50 [&::-webkit-search-cancel-button]:hidden"
              />
              {typed && (
                <button type="button" onClick={() => setTyped("")} aria-label="Clear the search" className="flex h-11 w-11 shrink-0 items-center justify-center text-black/55 dark:text-white/60">
                  <CloseIcon className="h-4 w-4" />
                </button>
              )}
            </label>

            {searching ? (
              <Found key={asked} text={asked} settled={asked === typed.trim()} onReady={ready} />
            ) : (
              <>
                {waiting > 0 && (
                  <button
                    type="button"
                    onClick={() => setAnswering(true)}
                    className="mt-4 flex min-h-12 w-full items-center justify-between rounded-lg border border-black/15 px-4 text-[11px] tracking-[0.14em] transition-colors hover:border-black/40 dark:border-white/20 dark:hover:border-white/45"
                  >
                    <span className="flex items-center gap-2.5">
                      <span aria-hidden className="h-1.5 w-1.5 rounded-full bg-black dark:bg-white" />
                      {waiting === 1 ? "1 FOLLOW REQUEST" : `${waiting} FOLLOW REQUESTS`}
                    </span>
                    <ChevronRightIcon className="h-4 w-4 text-black/55 dark:text-white/50" />
                  </button>
                )}
                <div role="tablist" aria-label="Your people" className="flex gap-6 pt-4">
                  {(["following", "followers"] as const).map((key) => (
                    <button
                      key={key}
                      type="button"
                      role="tab"
                      aria-selected={list === key}
                      onClick={() => {
                        left.people.list = key
                        setList(key)
                      }}
                      className={`h-11 text-[11px] tracking-[0.16em] tabular-nums transition-colors ${
                        list === key ? "text-black dark:text-white" : "text-black/55 hover:text-black/75 dark:text-white/50 dark:hover:text-white/80"
                      }`}
                    >
                      {key.toUpperCase()} {key === "following" ? mine.following : mine.followers}
                    </button>
                  ))}
                </div>
                <Circle key={list} list={list} onReady={ready} />
                {here && <Suggested again={suggested} />}
              </>
            )}
          </>
        )}
      </div>
      {answering && <RequestsSheet onClose={() => setAnswering(false)} />}
    </PullToReload>
  )
}

type People = { username: string; name: string | null; pictureUrl: string | null; isPrivate: boolean; relation: "none" | "asked" | "following"; followsYou: boolean }[]

function Rows({ people, onReady }: { people: People; onReady: () => void }) {
  const [problem, setProblem] = useState<string | null>(null)
  useLayoutEffect(onReady, [onReady])
  return (
    <>
      <Problem>{problem}</Problem>
      <ul>
        {people.map((person, i) => (
          <PersonRow
            key={person.username}
            // One after another, a list that's just come.
            className="rise-in"
            style={{ animationDelay: `${Math.min(i, 8) * 45}ms` }}
            person={person}
            about={person.followsYou ? "Follows you" : undefined}
          >
            <FollowButton person={person} onProblem={setProblem} />
          </PersonRow>
        ))}
      </ul>
    </>
  )
}

function Found({ text, settled, onReady }: { text: string; settled: boolean; onReady: () => void }) {
  const [turn, setTurn] = useState(0)
  return <FoundNow key={turn} text={text} settled={settled} onReady={onReady} onRetry={() => setTurn(turn + 1)} />
}

function FoundNow({ text, settled, onReady, onRetry }: { text: string; settled: boolean; onReady: () => void; onRetry: () => void }) {
  const { data, error } = useDeviceResult(api.follows.search, { text })
  const slow = useSlow(data === undefined && !error)
  if (error || slow) return <DidntLoad what="The search" slow={slow} onRetry={onRetry} />
  return (
    <div className="pt-3" aria-live="polite">
      {data === undefined || (!settled && !data?.length) ? (
        <LoadingPeople />
      ) : !data || data.length === 0 ? (
        <p className={`${capitals} pt-8 text-center`}>No one found for “<span className="as-typed">{text}</span>”. Check the spelling, or ask for their username.</p>
      ) : (
        <Rows people={data} onReady={onReady} />
      )}
    </div>
  )
}

function Circle({ list, onReady }: { list: "following" | "followers"; onReady: () => void }) {
  const [turn, setTurn] = useState(0)
  return <CircleNow key={turn} list={list} onReady={onReady} onRetry={() => setTurn(turn + 1)} />
}

function CircleNow({ list, onReady, onRetry }: { list: "following" | "followers"; onReady: () => void; onRetry: () => void }) {
  const { data: fresh, error } = useDeviceResult(api.follows.circle, { list })
  const data = useLastShown(list, fresh)
  const slow = useSlow(data === undefined && !error)
  const none = !!data && data.length === 0
  useLayoutEffect(() => {
    if (none) onReady()
  }, [none, onReady])
  if (error || slow) return <DidntLoad what="The list" slow={slow} onRetry={onRetry} />
  if (data === undefined) return <LoadingPeople />
  if (!data || data.length === 0) {
    return (
      <p className={`${capitals} pt-6`}>
        {list === "following" ? "You're not following anyone yet. Search for someone you know." : "No followers yet. Share your profile so people can find you."}
      </p>
    )
  }
  return <Rows people={data} onReady={onReady} />
}

type Suggestions = FunctionReturnType<typeof api.follows.suggested>

/**
 * SUGGESTED, under your people. Asked for once each time the tab's opened
 * rather than kept up with: it takes some looking, and whoever's just been
 * followed stays where they were, saying so, instead of going from under your
 * thumb. If it doesn't come there's just none.
 */
function Suggested({ again }: { again: Suggestions | undefined }) {
  const convex = useConvex()
  const device = useDevice()
  const [fresh, setFresh] = useState<Suggestions | undefined>(undefined)
  useEffect(() => {
    if (!device) return
    let gone = false
    convex.query(api.follows.suggested, { device }).then(
      (people) => {
        if (!gone) setFresh(people)
      },
      (error) => {
        console.warn("Couldn't get anyone to suggest:", error)
        if (!gone) setFresh(null)
      }
    )
    return () => {
      gone = true
    }
  }, [convex, device])
  // Pulled down since.
  const [reloaded, setReloaded] = useState(again)
  if (again !== reloaded) {
    setReloaded(again)
    setFresh(again)
  }
  const people = useLastShown("suggested", fresh)
  const following = useDeviceQuery(api.follows.circle, { list: "following" })
  const [problem, setProblem] = useState<string | null>(null)
  if (people === null) return null
  return (
    <section aria-labelledby="suggested" className="mt-5 border-t border-black/10 pt-3 dark:border-white/10">
      <h2 id="suggested" className="flex h-11 items-center text-[11px] tracking-[0.16em]">
        SUGGESTED
      </h2>
      {people === undefined ? (
        <LoadingPeople />
      ) : people.length === 0 ? (
        <p className={capitals}>No one to suggest yet. People your friends follow show up here.</p>
      ) : (
        <>
          <Problem>{problem}</Problem>
          <ul>
            {people.map(({ through, ...person }, i) => (
              <PersonRow
                key={person.username}
                className="rise-in"
                style={{ animationDelay: `${i * 45}ms` }}
                person={person}
                about={person.followsYou ? "Follows you" : undefined}
                under={
                  through.length > 0 && (
                    <>
                      FOLLOWED BY <span className="as-typed text-[12px]">{through[0]}</span>
                      {through.length > 1 && ` + ${through.length - 1}`}
                    </>
                  )
                }
              >
                <FollowButton
                  person={{ ...person, relation: following?.find(({ username }) => username === person.username)?.relation ?? "none" }}
                  onProblem={setProblem}
                />
              </PersonRow>
            ))}
          </ul>
        </>
      )}
    </section>
  )
}
