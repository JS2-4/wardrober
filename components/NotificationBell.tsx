"use client"

import { useEffect, useState } from "react"
import { usePathname, useRouter } from "next/navigation"
import type { FunctionReturnType } from "convex/server"
import { api } from "@/convex/_generated/api"
import { useDeviceMutation, useDeviceQuery, useDeviceResult } from "@/contexts/device"
import { NeedProfile } from "@/app/profile/NeedProfile"
import { openPost } from "@/app/profile/openPost"
import { LoadingPeople, profileHref } from "@/app/profile/People"
import { Avatar, filledButton, note, Problem, softButton, useAttempt } from "@/app/profile/parts"
import { agoOf } from "@/app/feed/ago"
import { BellIcon, StarIcon } from "./icons"
import { Sheet } from "./Sheet"

// Notifications (convex/notices.ts): the bell at the top of the main pages,
// with a dot when there's something new, and the list it opens. Follow
// requests are answered right there; anything else opens what it's about.
// Opening the list is having seen it. A rating's doesn't say who gave it, as
// nothing does.

type Notices = NonNullable<FunctionReturnType<typeof api.notices.list>>
type Notice = Notices["notices"][number]

export function NotificationBell({ className = "" }: { className?: string }) {
  const isNew = useDeviceQuery(api.notices.anyNew) ?? false
  const [open, setOpen] = useState(false)
  // A new one of these each time it's opened, or asked for again.
  const [turn, setTurn] = useState(0)
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={isNew ? "Notifications: something new" : "Notifications"}
        aria-haspopup="dialog"
        className={`relative flex h-11 w-11 shrink-0 items-center justify-center ${className}`}
      >
        <BellIcon className="h-[22px] w-[22px]" />
        {isNew && (
          <span aria-hidden className="absolute top-[9px] right-[10px] h-2 w-2 rounded-full bg-black ring-2 ring-white dark:bg-white dark:ring-neutral-950" />
        )}
      </button>
      {open && (
        <Sheet title="NOTIFICATIONS" onClose={() => setOpen(false)}>
          {(close) => <List key={turn} close={close} onRetry={() => setTurn(turn + 1)} />}
        </Sheet>
      )}
    </>
  )
}

function List({ close, onRetry }: { close: () => void; onRetry: () => void }) {
  const { data, error } = useDeviceResult(api.notices.list)
  const seen = useDeviceMutation(api.notices.seen)
  const answer = useDeviceMutation(api.follows.answer)
  const { busy, problem, attempt } = useAttempt()
  const router = useRouter()
  const pathname = usePathname()

  // What was new when the list opened stays marked while it's open.
  const [since, setSince] = useState<number | null>(null)
  if (data && since === null) setSince(data.seenAt)
  const newest = data ? Math.max(data.notices[0]?.at ?? 0, data.requests[0]?.at ?? 0, data.reports.at) : 0
  const unseen = !!data && newest > data.seenAt
  useEffect(() => {
    if (unseen) seen().catch((failed) => console.warn("Couldn't mark the notifications as seen:", failed))
  }, [unseen, newest, seen])

  if (error) {
    return (
      <div className="flex flex-col gap-4 pb-1">
        <p className={note}>Your notifications didn&apos;t load. Check your connection.</p>
        <button type="button" onClick={onRetry} className={`${softButton} h-11! self-start`}>
          TRY AGAIN
        </button>
      </div>
    )
  }
  if (data === undefined) return <LoadingPeople />
  if (data === null) {
    return (
      <div className="flex flex-col gap-4 pb-1">
        <NeedProfile reason="notices" onGo={close} />
      </div>
    )
  }

  function go(notice: Notice) {
    close()
    if (!notice.post) return void (notice.person && router.push(profileHref(notice.person.username)))
    // On the profile already, it's only to open.
    if (pathname === "/profile") openPost(notice.post._id)
    else router.push(`/profile#post-${notice.post._id}`)
  }

  const isNew = (at: number) => at > (since ?? data.seenAt)
  return (
    <div className="flex min-h-[180px] flex-col gap-5 pb-1">
      {/* For whoever looks at them (convex/reports.ts), and nobody else. */}
      {data.reports.count > 0 && (
        <button
          type="button"
          onClick={() => {
            close()
            router.push("/reports")
          }}
          className="flex min-h-12 items-center justify-between gap-3 rounded-lg border border-black/15 px-4 text-[12px] tracking-[0.12em] transition-colors hover:border-black/40 dark:border-white/20 dark:hover:border-white/45"
        >
          {data.reports.count} {data.reports.count === 1 ? "REPORT" : "REPORTS"} TO LOOK AT
          {isNew(data.reports.at) && <New />}
        </button>
      )}
      {data.requests.length > 0 && (
        <section aria-label="Follow requests">
          <h3 className="pb-1 text-[11px] tracking-[0.18em] text-black/60 dark:text-white/60">FOLLOW REQUESTS</h3>
          <ul>
            {data.requests.map(({ at, person }) => (
              <li key={person.username} className="flex flex-col gap-2.5 py-2.5">
                <button
                  type="button"
                  onClick={() => {
                    close()
                    router.push(profileHref(person.username))
                  }}
                  className="flex min-h-11 items-center gap-3 text-left"
                >
                  <Avatar username={person.username} url={person.pictureUrl} className="h-11 w-11 text-base" />
                  <span className="sentence min-w-0 flex-1 text-[14px] [overflow-wrap:anywhere]">
                    <Username>{person.username}</Username> wants to follow you <Ago at={at} />
                  </span>
                  {isNew(at) && <New />}
                </button>
                <span className="flex gap-2 pl-14">
                  <button
                    type="button"
                    disabled={busy !== null}
                    onClick={() => attempt(person.username, () => answer({ username: person.username, accept: true }))}
                    aria-label={`Accept ${person.username}`}
                    className={`${filledButton} h-11!`}
                  >
                    ACCEPT
                  </button>
                  <button
                    type="button"
                    disabled={busy !== null}
                    onClick={() => attempt(person.username, () => answer({ username: person.username, accept: false }))}
                    aria-label={`Decline ${person.username}`}
                    className={`${softButton} h-11!`}
                  >
                    DECLINE
                  </button>
                </span>
              </li>
            ))}
          </ul>
          <Problem>{problem}</Problem>
        </section>
      )}
      {data.notices.length > 0 ? (
        <ul aria-label="Activity">
          {data.notices.map((notice) => (
            <li key={notice._id}>
              <button type="button" onClick={() => go(notice)} className="flex min-h-14 w-full items-center gap-3 py-2 text-left">
                {notice.person ? (
                  <Avatar username={notice.person.username} url={notice.person.pictureUrl} className="h-11 w-11 text-base" />
                ) : (
                  <span aria-hidden className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-black/10 dark:border-white/15">
                    <StarIcon className="h-5 w-5" />
                  </span>
                )}
                <span className="sentence min-w-0 flex-1 text-[14px] [overflow-wrap:anywhere]">
                  <Said notice={notice} /> <Ago at={notice.at} />
                </span>
                {isNew(notice.at) && <New />}
                {notice.post?.pictureUrl && (
                  <img src={notice.post.pictureUrl} alt="" className="h-14 w-11 shrink-0 rounded-md bg-black/[0.035] object-contain dark:bg-white/[0.06]" />
                )}
              </button>
            </li>
          ))}
        </ul>
      ) : (
        data.requests.length === 0 &&
        data.reports.count === 0 && (
          <div className="flex flex-1 flex-col items-center justify-center gap-3 py-8 text-center">
            <BellIcon className="h-7 w-7 text-black/45 dark:text-white/45" />
            <p className="sentence text-[12px] text-balance text-black/60 dark:text-white/60">
              Nothing yet. New followers, likes and ratings show up here.
            </p>
          </div>
        )
      )}
    </div>
  )
}

function Said({ notice: { kind, person, post } }: { notice: Notice }) {
  const who = <Username>{person?.username}</Username>
  const what = post?.name ?? (post?.kind === "PIECE" ? "your piece" : "your outfit")
  switch (kind) {
    case "followed":
      return <>{who} started following you</>
    case "accepted":
      return <>{who} accepted your request</>
    case "liked":
      return (
        <>
          {who} liked {what}
        </>
      )
    case "rated":
      return <>New rating on {what}</>
  }
}

const Username = ({ children }: { children: React.ReactNode }) => <b className="font-medium">{children}</b>

const Ago = ({ at }: { at: number }) => <span className="whitespace-nowrap text-black/55 dark:text-white/50">{agoOf(at)}</span>

const New = () => (
  <span className="h-2 w-2 shrink-0 rounded-full bg-black dark:bg-white">
    <span className="sr-only">New</span>
  </span>
)
