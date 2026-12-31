"use client"

import { useState } from "react"
import Link from "next/link"
import type { FunctionReturnType } from "convex/server"
import { api } from "@/convex/_generated/api"
import { useDeviceMutation, useDeviceQuery } from "@/contexts/device"
import { PageHeader, PageIn } from "@/components/PageHeader"
import { SkeletonPage, Skeleton } from "@/components/Skeleton"
import { agoOf } from "../feed/ago"
import { profileHref } from "../profile/People"
import { Avatar, filledButton, note, Problem, softButton, useAttempt } from "../profile/parts"
import { REASONS } from "../profile/Report"

// What people have reported (convex/reports.ts), for whoever looks at it: from
// their notifications, and nothing to anyone else who finds the address. Each
// is kept, or the post or the whole profile taken down, asked twice.

type Reported = NonNullable<FunctionReturnType<typeof api.reports.open>>[number]

export default function ReportsPage() {
  const reported = useDeviceQuery(api.reports.open)
  return (
    <main className="flex min-h-dvh flex-col overflow-x-clip bg-white text-black dark:bg-neutral-950 dark:text-white">
      <PageHeader title="REPORTS" />
      <PageIn className="mx-auto flex w-full max-w-[520px] flex-1 flex-col px-5 pb-16">
        {reported === undefined ? (
          <SkeletonPage label="Loading the reports" className="flex flex-col gap-4 pt-4">
            <Skeleton className="h-40 w-full rounded-xl" />
            <Skeleton className="h-40 w-full rounded-xl" />
          </SkeletonPage>
        ) : reported === null ? (
          <p className={`${note} pt-10 text-center`}>There&apos;s nothing here.</p>
        ) : reported.length === 0 ? (
          <p className={`${note} pt-10 text-center`}>Nothing to look at. New reports show up in your notifications.</p>
        ) : (
          <ul className="flex flex-col gap-4 pt-2">
            {reported.map((one) => (
              <Report key={one.id} one={one} />
            ))}
          </ul>
        )}
      </PageIn>
    </main>
  )
}

function Report({ one }: { one: Reported }) {
  const settle = useDeviceMutation(api.reports.settle)
  const { busy, problem, attempt } = useAttempt()
  const [sure, setSure] = useState<"removePost" | "removeProfile" | null>(null)
  const { post, username } = one
  return (
    <li className="flex flex-col gap-4 rounded-xl border border-black/10 p-4 dark:border-white/10">
      <Link href={profileHref(username)} className="flex min-h-11 items-center gap-3">
        <Avatar username={username} url={one.pictureUrl} className="h-11 w-11 text-base" />
        <span className="flex min-w-0 flex-col">
          <span className="as-typed text-[14px] [overflow-wrap:anywhere]">{username}</span>
          <span className={note}>{post ? "A post" : "The profile"}</span>
        </span>
      </Link>
      {post ? (
        <div className="flex flex-col gap-2">
          {post.photos.length > 0 && (
            <div className={`grid gap-2 ${post.photos.length > 1 ? "grid-cols-3" : ""}`}>
              {post.photos.map((url, i) => (
                <a key={url} href={url} target="_blank" rel="noopener noreferrer" aria-label={`Photo ${i + 1}, full size`}>
                  <img
                    src={url}
                    alt=""
                    className={`w-full rounded-lg bg-black/[0.035] object-contain dark:bg-white/[0.06] ${post.photos.length > 1 ? "aspect-square" : "h-56"}`}
                  />
                </a>
              ))}
            </div>
          )}
          {post.name && <p className="text-[12px] tracking-[0.1em] uppercase [overflow-wrap:anywhere]">{post.name}</p>}
          {post.caption && <p className="as-typed text-[14px] whitespace-pre-line [overflow-wrap:anywhere]">{post.caption}</p>}
        </div>
      ) : (
        <>
          {one.bannerUrl && (
            <a href={one.bannerUrl} target="_blank" rel="noopener noreferrer" aria-label="Its banner, full size">
              <img src={one.bannerUrl} alt="" className="aspect-[2/1] w-full rounded-lg object-cover" />
            </a>
          )}
          {(one.name || one.bio) && (
            <p className="as-typed text-[14px] whitespace-pre-line [overflow-wrap:anywhere]">{[one.name, one.bio].filter(Boolean).join("\n")}</p>
          )}
        </>
      )}
      <ul className="flex flex-col gap-1.5 border-t border-black/10 pt-3 dark:border-white/10">
        {one.said.map(({ reason, note: more, at }, i) => (
          <li key={i} className="sentence [overflow-wrap:anywhere]">
            {REASONS[reason]} <span className="text-black/55 dark:text-white/50">{agoOf(at)}</span>
            {more && <span className="as-typed block text-black/60 dark:text-white/60">{more}</span>}
          </li>
        ))}
      </ul>
      <Problem>{problem}</Problem>
      {sure ? (
        <div className="flex flex-col gap-3">
          <p className={note}>
            {sure === "removePost"
              ? "Take this post down? It stays in their closet, and they aren't told."
              : `Take down @${username}'s profile and everything on it? Their closet stays, and it can't make another profile. This can't be undone.`}
          </p>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={busy !== null}
              onClick={() => attempt(sure, () => settle({ id: one.id, as: sure }))}
              className="flex h-11 flex-1 items-center justify-center rounded-lg bg-red-600 text-[11px] tracking-[0.14em] text-white disabled:opacity-40"
            >
              {busy ? "TAKING IT DOWN…" : "TAKE IT DOWN"}
            </button>
            <button type="button" disabled={busy !== null} onClick={() => setSure(null)} className={`${softButton} h-11! flex-1`}>
              NOT YET
            </button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap gap-2">
          <button type="button" disabled={busy !== null} onClick={() => attempt("keep", () => settle({ id: one.id, as: "keep" }))} className={`${filledButton} h-11!`}>
            {busy ? "SAVING…" : "IT'S FINE"}
          </button>
          {post && (
            <button type="button" disabled={busy !== null} onClick={() => setSure("removePost")} className={`${softButton} h-11!`}>
              REMOVE POST
            </button>
          )}
          <button type="button" disabled={busy !== null} onClick={() => setSure("removeProfile")} className={`${softButton} h-11! text-red-600 dark:text-red-400`}>
            REMOVE PROFILE
          </button>
        </div>
      )}
    </li>
  )
}
