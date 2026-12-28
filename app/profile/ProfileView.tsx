"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import type { FunctionReturnType } from "convex/server"
import { api } from "@/convex/_generated/api"
import { followNext } from "@/contexts/account"
import { useDeviceMutation, useDeviceQuery } from "@/contexts/device"
import { Sheet } from "@/components/Sheet"
import { Skeleton, SkeletonPage } from "@/components/Skeleton"
import { AddIcon, CalendarIcon, ChevronRightIcon, FindPersonIcon, GridIcon, LockIcon, MoreIcon } from "@/components/icons"
import { WearCalendar } from "../outfits/WearCalendar"
import { FollowerCalendar } from "./FollowerCalendar"
import { NewPostSheet } from "./NewPost"
import { closePost, openPost, useOpenPost } from "./openPost"
import { FindSheet, PeopleSheet, RequestsSheet } from "./People"
import { PostSheet, PostTile } from "./Post"
import { ProfileForm } from "./ProfileForm"
import { ShareProfileSheet } from "./ShareProfile"
import { Avatar, doneButton, filledButton, note, Problem, softButton, useAttempt } from "./parts"

// A profile (convex/profiles.ts): who it is, what can be done, and under
// that, two tabs: the grid of what's posted, and the calendar. Your own
// (app/profile/page.tsx) has EDIT PROFILE and SHARE PROFILE; anyone else's
// (app/u/[username]/page.tsx) has FOLLOW. What each person can see is the
// server's to say, and this only shows what it's given.

type Profile = NonNullable<FunctionReturnType<typeof api.profiles.view>>
type SheetName = "edit" | "share" | "find" | "requests" | "followers" | "following" | "more" | "unfollow" | "make"
type Tab = "posts" | "calendar"

// Posts shown at first, and how many more each SHOW MORE brings.
const PAGE = 30

export function ProfileView({
  username,
  posting = false,
  onPosting,
}: {
  username: string
  // NEW POST, which the bar along the bottom opens too.
  posting?: boolean
  onPosting?: (open: boolean) => void
}) {
  const profile = useDeviceQuery(api.profiles.view, { username })
  const [tab, setTab] = useState<Tab>("posts")
  const [sheet, setSheet] = useState<SheetName | null>(null)
  const closeSheet = () => setSheet(null)

  if (profile === undefined) return <LoadingProfile />
  if (profile === null) {
    return (
      <div className="flex flex-col items-center gap-4 px-6 pt-32 text-center">
        <p className="text-xs tracking-[0.3em] text-black/60 dark:text-white/60">THIS PROFILE ISN&apos;T HERE</p>
        <p className="max-w-sm text-[11px] leading-relaxed tracking-widest text-black/40 dark:text-white/40">
          CHECK THE USERNAME. IT MAY HAVE CHANGED, OR THE PROFILE MAY HAVE BEEN DELETED.
        </p>
      </div>
    )
  }

  const own = profile.you
  const calendar = profile.canSeeCalendar
  const shownTab = calendar ? tab : "posts"
  return (
    <div className="mx-auto w-full max-w-[820px]">
      <div className="flex flex-col gap-4 px-5 pt-3 sm:px-8 sm:pt-8">
        <div className="flex items-center gap-6 max-[359px]:gap-4 sm:gap-12">
          <button
            type="button"
            disabled={!own}
            onClick={() => setSheet("edit")}
            aria-label={own ? "Change your photo" : undefined}
            aria-hidden={!own}
            className="relative shrink-0"
          >
            <Avatar username={profile.username} url={profile.pictureUrl} className="h-[84px] w-[84px] text-[32px] sm:h-32 sm:w-32 sm:text-[48px]" />
            {own && (
              <span className="absolute right-0 bottom-0 flex h-6 w-6 items-center justify-center rounded-full border-2 border-white bg-black text-white sm:right-1.5 sm:bottom-1.5 dark:border-neutral-950 dark:bg-white dark:text-black">
                <AddIcon className="h-3.5 w-3.5" />
              </span>
            )}
          </button>
          <div className="flex min-w-0 flex-1 flex-col gap-2.5">
            <h2 className="truncate text-[15px] sm:text-[18px]">{profile.name ?? profile.username}</h2>
            <div className="grid grid-cols-3 max-[359px]:flex max-[359px]:justify-between sm:max-w-[380px]">
              <Count n={profile.posts} one="POST" many="POSTS" />
              <Count n={profile.followers} one="FOLLOWER" many="FOLLOWERS" onClick={profile.canSee ? () => setSheet("followers") : undefined} />
              <Count n={profile.following} one="FOLLOWING" many="FOLLOWING" onClick={profile.canSee ? () => setSheet("following") : undefined} />
            </div>
          </div>
        </div>
        {(profile.bio || profile.followsYou) && (
          <div className="flex flex-col items-start gap-2">
            {profile.bio && <p className="text-[14px] leading-relaxed whitespace-pre-line [overflow-wrap:anywhere]">{profile.bio}</p>}
            {profile.followsYou && (
              <span className="rounded-full border border-black/15 px-2.5 py-1 text-[9px] tracking-[0.18em] text-black/55 dark:border-white/20 dark:text-white/60">
                FOLLOWS YOU
              </span>
            )}
          </div>
        )}
        {own ? <OwnButtons onOpen={setSheet} /> : <TheirButtons profile={profile} onOpen={setSheet} />}
      </div>

      <div role="tablist" aria-label="Profile" className={`mt-5 grid border-b border-black/10 sm:mt-8 dark:border-white/10 ${calendar ? "grid-cols-2" : "grid-cols-1"}`}>
        <TabButton on={shownTab === "posts"} label="Posts" onClick={() => setTab("posts")}>
          <GridIcon className="h-6 w-6" />
        </TabButton>
        {calendar && (
          <TabButton on={shownTab === "calendar"} label="Calendar" onClick={() => setTab("calendar")}>
            <CalendarIcon className="h-6 w-6" />
          </TabButton>
        )}
      </div>

      {shownTab === "posts" ? (
        profile.canSee ? (
          <Posts username={profile.username} own={own} onPost={() => onPosting?.(true)} />
        ) : (
          <div className="flex flex-col items-center gap-3 px-8 pt-16 text-center">
            <span className="flex h-14 w-14 items-center justify-center rounded-full border border-black/25 dark:border-white/30">
              <LockIcon className="h-6 w-6" />
            </span>
            <p className="pt-1 text-xs tracking-[0.2em]">{profile.youBlocked ? "YOU'VE BLOCKED THEM" : "THIS PROFILE IS PRIVATE"}</p>
            <p className={note}>
              {profile.youBlocked
                ? "UNBLOCK THEM TO SEE THEIR POSTS."
                : profile.relation === "asked"
                  ? "YOU'LL SEE THEIR POSTS ONCE THEY ACCEPT."
                  : "FOLLOW THEM TO SEE THEIR POSTS."}
            </p>
          </div>
        )
      ) : (
        <div className="animate-fade-in px-5 pt-5 sm:px-8 sm:pt-8">
          {own ? <OwnCalendar onEdit={() => setSheet("edit")} /> : <FollowerCalendar username={profile.username} />}
        </div>
      )}

      {posting && <NewPostSheet onClose={() => onPosting?.(false)} />}
      {sheet === "edit" && <EditSheet onClose={closeSheet} />}
      {sheet === "share" && (
        <ShareProfileSheet username={profile.username} isPrivate={profile.isPrivate} own={own} onClose={closeSheet} />
      )}
      {sheet === "find" && <FindSheet onClose={closeSheet} />}
      {sheet === "requests" && <RequestsSheet onClose={closeSheet} />}
      {(sheet === "followers" || sheet === "following") && (
        <PeopleSheet username={profile.username} list={sheet} own={own} onClose={closeSheet} />
      )}
      {sheet === "more" && <MoreSheet profile={profile} onClose={closeSheet} />}
      {sheet === "unfollow" && <UnfollowSheet username={profile.username} isPrivate={profile.isPrivate} onClose={closeSheet} />}
      {sheet === "make" && <MakeOneSheet username={profile.username} onClose={closeSheet} />}
    </div>
  )
}

function Count({ n, one, many, onClick }: { n: number; one: string; many: string; onClick?: () => void }) {
  const inside = (
    <>
      <span className="text-[17px] leading-none font-medium tabular-nums">{n.toLocaleString()}</span>
      <span className="text-[9px] tracking-[0.1em] text-black/55 max-[359px]:tracking-[0.02em] sm:text-[10px] sm:tracking-[0.14em] dark:text-white/60">{n === 1 ? one : many}</span>
    </>
  )
  const className = "flex flex-col items-start gap-1.5"
  return onClick ? (
    <button type="button" onClick={onClick} className={`${className} transition-opacity hover:opacity-65`}>
      {inside}
    </button>
  ) : (
    <span className={className}>{inside}</span>
  )
}

function TabButton({ on, label, onClick, children }: { on: boolean; label: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      role="tab"
      aria-selected={on}
      aria-label={label}
      title={label.toUpperCase()}
      onClick={onClick}
      className={`relative flex h-12 items-center justify-center transition-colors ${
        on ? "text-black dark:text-white" : "text-black/35 hover:text-black/70 dark:text-white/40 dark:hover:text-white/75"
      }`}
    >
      {children}
      <span aria-hidden className={`absolute inset-x-[22%] -bottom-px h-[1.5px] bg-black transition-opacity dark:bg-white ${on ? "opacity-100" : "opacity-0"}`} />
    </button>
  )
}

const buttonRow = "flex gap-2 sm:max-w-[520px]"

function OwnButtons({ onOpen }: { onOpen: (sheet: SheetName) => void }) {
  const waiting = useDeviceQuery(api.follows.waiting) ?? 0
  return (
    <>
      <div className={buttonRow}>
        <button type="button" onClick={() => onOpen("edit")} className={`${softButton} min-w-0 flex-1 !px-2 max-[359px]:tracking-[0.06em]`}>
          EDIT PROFILE
        </button>
        <button type="button" onClick={() => onOpen("share")} className={`${softButton} min-w-0 flex-1 !px-2 max-[359px]:tracking-[0.06em]`}>
          SHARE PROFILE
        </button>
        <button type="button" onClick={() => onOpen("find")} aria-label="Find someone" className={`${softButton} w-11 shrink-0 !px-0`}>
          <FindPersonIcon className="h-[18px] w-[18px]" />
        </button>
      </div>
      {waiting > 0 && (
        <button
          type="button"
          onClick={() => onOpen("requests")}
          className="flex min-h-11 items-center justify-between rounded-lg border border-black/15 px-4 text-[11px] tracking-[0.14em] transition-colors hover:border-black/40 sm:max-w-[520px] dark:border-white/20 dark:hover:border-white/45"
        >
          <span className="flex items-center gap-2.5">
            <span aria-hidden className="h-1.5 w-1.5 rounded-full bg-black dark:bg-white" />
            {waiting === 1 ? "1 FOLLOW REQUEST" : `${waiting} FOLLOW REQUESTS`}
          </span>
          <ChevronRightIcon className="h-4 w-4 text-black/50 dark:text-white/50" />
        </button>
      )}
    </>
  )
}

function TheirButtons({ profile, onOpen }: { profile: Profile; onOpen: (sheet: SheetName) => void }) {
  const follow = useDeviceMutation(api.follows.follow)
  const unfollow = useDeviceMutation(api.follows.unfollow)
  const unblock = useDeviceMutation(api.follows.unblock)
  const { busy, problem, attempt } = useAttempt()
  const { username, relation, youBlocked, canFollow } = profile
  const main = youBlocked
    ? { label: "UNBLOCK", style: softButton, press: () => attempt("main", () => unblock({ username })) }
    : relation === "following"
      ? { label: "FOLLOWING", style: softButton, press: () => onOpen("unfollow") }
      : relation === "asked"
        ? { label: "REQUESTED", style: softButton, press: () => attempt("main", () => unfollow({ username })) }
        : {
            label: profile.followsYou ? "FOLLOW BACK" : "FOLLOW",
            style: filledButton,
            // Following takes a profile, so they can see who's asking.
            press: () => (canFollow ? attempt("main", () => follow({ username })) : onOpen("make")),
          }
  return (
    <>
      <div className={buttonRow}>
        <button
          type="button"
          disabled={busy !== null}
          onClick={() => void main.press()}
          title={relation === "asked" ? "TAP TO TAKE IT BACK" : undefined}
          className={`${main.style} min-w-0 flex-1 !px-2 max-[359px]:tracking-[0.06em]`}
        >
          {main.label}
        </button>
        <button type="button" onClick={() => onOpen("share")} className={`${softButton} min-w-0 flex-1 !px-2 max-[359px]:tracking-[0.06em]`}>
          SHARE PROFILE
        </button>
        {canFollow && (
          <button type="button" onClick={() => onOpen("more")} aria-label="More" className={`${softButton} w-11 shrink-0 !px-0`}>
            <MoreIcon className="h-5 w-5" />
          </button>
        )}
      </div>
      <Problem>{problem}</Problem>
    </>
  )
}

function Posts({ username, own, onPost }: { username: string; own: boolean; onPost: () => void }) {
  const [limit, setLimit] = useState(PAGE)
  const fresh = useDeviceQuery(api.posts.list, { username, limit })
  // What was showing stays while SHOW MORE is on its way.
  const [last, setLast] = useState(fresh)
  if (fresh !== undefined && fresh !== last) setLast(fresh)
  const shown = fresh ?? last
  const openId = useOpenPost()

  if (shown === undefined) {
    return (
      <SkeletonPage label="Loading posts" className="grid grid-cols-3 gap-0.5 pt-0.5">
        {Array.from({ length: 6 }, (_, i) => (
          <Skeleton key={i} className="aspect-[4/5]" />
        ))}
      </SkeletonPage>
    )
  }
  if (!shown || shown.posts.length === 0) {
    return (
      <div className="flex flex-col items-center gap-5 px-8 pt-16 text-center">
        <p className="text-xs tracking-[0.2em]">NO POSTS YET</p>
        {own && (
          <>
            <p className={note}>POST A PIECE OR AN OUTFIT FROM YOUR CLOSET, AND IT SHOWS HERE.</p>
            <button type="button" onClick={onPost} className={`${filledButton} px-6`}>
              NEW POST
            </button>
          </>
        )}
      </div>
    )
  }
  const open = shown.posts.find((post) => post._id === openId)
  return (
    <>
      <ul className="animate-fade-in grid grid-cols-3 gap-0.5 pt-0.5">
        {shown.posts.map((post) => (
          <li key={post._id}>
            <PostTile post={post} onOpen={() => openPost(post._id)} />
          </li>
        ))}
      </ul>
      {shown.more && (
        <div className="flex justify-center pt-6">
          <button type="button" disabled={fresh === undefined} onClick={() => setLimit(limit + PAGE)} className={softButton}>
            {fresh === undefined ? "LOADING…" : "SHOW MORE"}
          </button>
        </div>
      )}
      {open && <PostSheet key={open._id} post={open} onClose={closePost} />}
    </>
  )
}

/** The closet's own calendar, and who else sees it. */
function OwnCalendar({ onEdit }: { onEdit: () => void }) {
  const outfits = useDeviceQuery(api.outfits.getAllOutfits)
  const mine = useDeviceQuery(api.profiles.mine)
  if (outfits === undefined || !mine) {
    return (
      <SkeletonPage label="Loading your calendar" className="flex flex-col items-center gap-6 pt-4">
        <Skeleton className="h-3 w-36 rounded-full" />
        <Skeleton className="aspect-square w-full max-w-[720px] rounded-lg" />
      </SkeletonPage>
    )
  }
  return (
    <div className="flex flex-col gap-6">
      <WearCalendar outfits={outfits} />
      <p className={`${note} text-center`}>
        {mine.showCalendar ? "YOUR FOLLOWERS SEE THE OUTFITS, NEVER THE SELFIES." : "ONLY YOU SEE THIS."}{" "}
        <button type="button" onClick={onEdit} className="tracking-widest underline underline-offset-4">
          CHANGE
        </button>
      </p>
    </div>
  )
}

function EditSheet({ onClose }: { onClose: () => void }) {
  const mine = useDeviceQuery(api.profiles.mine)
  if (!mine) return null
  return (
    <Sheet title="EDIT PROFILE" onClose={onClose}>
      {(close) => <ProfileForm profile={mine} onDone={close} onDeleted={close} />}
    </Sheet>
  )
}

function UnfollowSheet({ username, isPrivate, onClose }: { username: string; isPrivate: boolean; onClose: () => void }) {
  const unfollow = useDeviceMutation(api.follows.unfollow)
  const { busy, problem, attempt } = useAttempt()
  return (
    <Sheet title="UNFOLLOW?" onClose={onClose}>
      {(close) => (
        <div className="flex flex-col gap-4 pb-1">
          <p className={note}>
            YOU&apos;LL STOP FOLLOWING @{username.toUpperCase()}.{isPrivate ? " THEY'RE PRIVATE, SO FOLLOWING AGAIN TAKES ASKING." : ""}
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

/** What else can be done about someone: BLOCK, and REMOVE FOLLOWER. */
function MoreSheet({ profile, onClose }: { profile: Profile; onClose: () => void }) {
  const block = useDeviceMutation(api.follows.block)
  const unblock = useDeviceMutation(api.follows.unblock)
  const removeFollower = useDeviceMutation(api.follows.removeFollower)
  const { busy, problem, attempt } = useAttempt()
  const [blocking, setBlocking] = useState(false)
  // A public profile's link opens for anyone who isn't known to be blocked.
  const open = useDeviceQuery(api.profiles.mine)?.isPrivate === false
  const { username } = profile
  const row = "flex min-h-12 w-full items-center border-b border-black/10 text-left text-xs tracking-[0.16em] disabled:opacity-40 dark:border-white/10"
  return (
    <Sheet title={`@${username.toUpperCase()}`} onClose={onClose}>
      {(close) => {
        const run = async (what: string, work: () => Promise<unknown>) => {
          if (await attempt(what, work)) close()
        }
        return blocking ? (
          <div className="flex flex-col gap-4 pb-1">
            <p className={note}>
              THEY WON&apos;T FIND YOUR PROFILE, AND NEITHER OF YOU WILL FOLLOW THE OTHER. THEY AREN&apos;T TOLD. YOU CAN UNBLOCK THEM IN EDIT
              PROFILE.
              {open && " YOURS IS PUBLIC, SO THEY COULD STILL OPEN ITS LINK SIGNED OUT, IN ANOTHER BROWSER."}
            </p>
            <Problem>{problem}</Problem>
            <button type="button" disabled={busy !== null} onClick={() => run("block", () => block({ username }))} className={doneButton}>
              {busy ? "BLOCKING…" : "BLOCK"}
            </button>
          </div>
        ) : (
          <div className="flex flex-col pb-1">
            {profile.followsYou && (
              <button type="button" disabled={busy !== null} onClick={() => run("remove", () => removeFollower({ username }))} className={row}>
                REMOVE FROM YOUR FOLLOWERS
              </button>
            )}
            {profile.youBlocked ? (
              <button type="button" disabled={busy !== null} onClick={() => run("unblock", () => unblock({ username }))} className={row}>
                UNBLOCK
              </button>
            ) : (
              <button type="button" onClick={() => setBlocking(true)} className={`${row} text-red-600 dark:text-red-400`}>
                BLOCK
              </button>
            )}
            <Problem>{problem}</Problem>
          </div>
        )
      }}
    </Sheet>
  )
}

/** FOLLOW, without a profile to follow with. */
function MakeOneSheet({ username, onClose }: { username: string; onClose: () => void }) {
  const router = useRouter()
  return (
    <Sheet title="MAKE A PROFILE FIRST" onClose={onClose}>
      <div className="flex flex-col gap-4 pb-1">
        <p className={note}>FOLLOWING TAKES A PROFILE OF YOUR OWN, SO @{username.toUpperCase()} CAN SEE WHO&apos;S ASKING. YOU&apos;LL COME BACK HERE AFTER.</p>
        <button
          type="button"
          onClick={() => {
            followNext.set(username)
            router.push("/profile")
          }}
          className={doneButton}
        >
          MAKE A PROFILE
        </button>
      </div>
    </Sheet>
  )
}

export function LoadingProfile() {
  return (
    <SkeletonPage label="Loading the profile" className="mx-auto flex w-full max-w-[820px] flex-col gap-4 px-5 pt-3 sm:px-8 sm:pt-8">
      <div className="flex items-center gap-6 sm:gap-12">
        <Skeleton className="h-[84px] w-[84px] shrink-0 rounded-full sm:h-32 sm:w-32" />
        <div className="flex flex-1 flex-col gap-4">
          <Skeleton className="h-3 w-28 rounded-full" />
          <Skeleton className="h-6 w-full max-w-[300px] rounded-md" />
        </div>
      </div>
      <Skeleton className="h-10 w-full rounded-lg sm:max-w-[520px]" />
    </SkeletonPage>
  )
}
