"use client"

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react"
import { api } from "@/convex/_generated/api"
import { useDeviceQuery, useDeviceResult } from "@/contexts/device"
import { ChevronRightIcon, CloseIcon, SearchIcon } from "@/components/icons"
import { NeedProfile } from "../profile/NeedProfile"
import { FollowButton, LoadingPeople, PersonRow, RequestsSheet } from "../profile/People"
import { note, Problem } from "../profile/parts"
import { left, useLastShown } from "./left"
import { column, DidntLoad, useSlow } from "./parts"

// PEOPLE: finding someone by their username or name, and your own followers
// and who you follow, each with where you stand (convex/follows.ts). Nobody's
// suggested: it only finds who's looked for.

// The fewest letters worth searching for, as the server has it
// (SHORTEST_SEARCH in convex/follows.ts).
const FEWEST = 2

export function PeopleTab({ scroller, enter }: { scroller: RefObject<HTMLDivElement | null>; enter: string }) {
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

  // Back to where it was left, once the list it was in is there.
  const restored = useRef(false)
  const ready = useCallback(() => {
    if (restored.current) return
    restored.current = true
    scroller.current?.scrollTo({ top: left.people.top })
  }, [scroller])

  return (
    <div
      ref={scroller}
      onScroll={(event) => {
        if (restored.current) left.people.top = event.currentTarget.scrollTop
      }}
      className="no-scrollbar flex-1 overflow-x-hidden overflow-y-auto"
    >
      <div className={`${column} pt-4 ${enter}`}>
        {mine === undefined ? (
          <LoadingPeople />
        ) : mine === null ? (
          <div className="mx-auto flex max-w-[360px] flex-col gap-5 pt-8">
            <h2 className="text-[20px] leading-tight tracking-wide">Find people you know</h2>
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
              </>
            )}
          </>
        )}
      </div>
      {answering && <RequestsSheet onClose={() => setAnswering(false)} />}
    </div>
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
            about={person.followsYou ? "FOLLOWS YOU" : undefined}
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
        <p className={`${note} pt-8 text-center`}>No one found for “{text}”. Check the spelling, or ask for their username.</p>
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
  if (error || slow) return <DidntLoad what="The list" slow={slow} onRetry={onRetry} />
  if (data === undefined) return <LoadingPeople />
  if (!data || data.length === 0) {
    return (
      <p className={`${note} pt-6`}>
        {list === "following" ? "You're not following anyone yet. Search for someone you know." : "No followers yet. Share your profile so people can find you."}
      </p>
    )
  }
  return <Rows people={data} onReady={onReady} />
}
