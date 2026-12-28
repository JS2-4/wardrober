"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import type { FunctionReturnType } from "convex/server"
import { api } from "@/convex/_generated/api"
import { followNext } from "@/contexts/account"
import { useDeviceMutation, useDeviceQuery } from "@/contexts/device"
import { Sheet } from "@/components/Sheet"
import { Skeleton, SkeletonPage } from "@/components/Skeleton"
import { CalendarIcon, ChevronRightIcon, GridIcon, LockIcon, LookbookDrawing, MoreIcon, ShareIcon } from "@/components/icons"
import { WearCalendar } from "../outfits/WearCalendar"
import { FollowerCalendar } from "./FollowerCalendar"
import { DayLook } from "./DayLook"
import { NewPostSheet, type Kind } from "./NewPost"
import { closePost, openPost, useOpenPost } from "./openPost"
import { PeopleSheet, RequestsSheet } from "./People"
import { PostSheet, PostTile } from "./Post"
import { ProfileForm } from "./ProfileForm"
import { ShareProfileSheet } from "./ShareProfile"
import { Avatar, doneButton, note, Problem, softButton, useAttempt } from "./parts"

// A profile (convex/profiles.ts): who it is, what can be done, and under
// that, two tabs: what's posted, the outfits then the pieces, and the
// calendar. Your own (app/profile/page.tsx) has EDIT PROFILE; anyone else's
// (app/u/[username]/page.tsx) has FOLLOW; both have a button to share it.
// What each person can see is the server's to say, and this only shows what
// it's given.

type Profile = NonNullable<FunctionReturnType<typeof api.profiles.view>>
type SheetName = "edit" | "share" | "requests" | "followers" | "following" | "more" | "unfollow" | "make" | "makeToReact"
type Tab = "posts" | "calendar"

// Posts shown at first of each kind, and how many more SHOW MORE brings.
const PAGE = 30
const SECTIONS = [
  { kind: "OUTFIT", title: "SHARED OUTFITS" },
  { kind: "PIECE", title: "SHARED PIECES" },
] as const

// How far in from the sides everything on the page is.
export const gutter = "px-6 sm:px-8"

export function ProfileView({
  username,
  posting = null,
  onPosting,
}: {
  username: string
  // NEW POST, which the bar along the bottom opens too, and what it offers
  // first.
  posting?: Kind | null
  onPosting?: (first: Kind | null) => void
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
      <div className={`flex flex-col pt-5 sm:pt-9 ${gutter}`}>
        <div className="flex items-center gap-5 sm:gap-7">
          <button type="button" disabled={!own} onClick={() => setSheet("edit")} aria-label="Change your photo" aria-hidden={!own} className="shrink-0">
            <Avatar username={profile.username} url={profile.pictureUrl} className="h-14 w-14 text-[22px] sm:h-20 sm:w-20 sm:text-[32px]" />
          </button>
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <h2 className="truncate text-[16px] leading-snug sm:text-[19px]">{profile.name ?? profile.username}</h2>
            <p className="flex min-w-0 items-center gap-1.5 text-[13px] text-black/55 sm:text-[14px] dark:text-white/60">
              {profile.isPrivate && <LockIcon className="h-[15px] w-[15px] shrink-0 text-black dark:text-white" />}
              <span className="truncate">@{profile.username}</span>
              {profile.isPrivate && <span className="sr-only">(private)</span>}
            </p>
          </div>
        </div>
        {profile.bio && (
          <p className="pt-3 text-[13px] leading-relaxed whitespace-pre-line [overflow-wrap:anywhere] sm:pt-4 sm:text-[14px]">{profile.bio}</p>
        )}
        <p className="flex flex-wrap items-center gap-x-1.5 pt-2.5 text-[11px] tracking-[0.08em] text-black/55 dark:text-white/60">
          <Count n={profile.followers} one="FOLLOWER" many="FOLLOWERS" onClick={profile.canSee ? () => setSheet("followers") : undefined} />
          <span aria-hidden>·</span>
          <Count n={profile.following} one="FOLLOWING" many="FOLLOWING" onClick={profile.canSee ? () => setSheet("following") : undefined} />
          {profile.followsYou && (
            <>
              <span aria-hidden>·</span>
              <span className="text-black dark:text-white">FOLLOWS YOU</span>
            </>
          )}
        </p>
        {own ? <OwnButtons onOpen={setSheet} /> : <TheirButtons profile={profile} onOpen={setSheet} />}
      </div>

      <div className={`pt-3 sm:pt-6 ${gutter}`}>
        <div role="tablist" aria-label="Profile" className={`grid border-b border-black/10 dark:border-white/10 ${calendar ? "grid-cols-2" : "grid-cols-1"}`}>
          <TabButton on={shownTab === "posts"} label="Posts" onClick={() => setTab("posts")}>
            <GridIcon className="h-[22px] w-[22px]" />
          </TabButton>
          {calendar && (
            <TabButton on={shownTab === "calendar"} label="Calendar" onClick={() => setTab("calendar")}>
              <CalendarIcon className="h-[22px] w-[22px]" />
            </TabButton>
          )}
        </div>
      </div>

      {shownTab === "posts" ? (
        profile.canSee ? (
          <Posts
            username={profile.username}
            own={own}
            canReact={profile.canFollow}
            onNeedProfile={() => setSheet("makeToReact")}
            onPost={(first) => onPosting?.(first)}
          />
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
        <div className={`animate-fade-in pt-5 sm:pt-8 ${gutter}`}>
          {own ? <OwnCalendar onEdit={() => setSheet("edit")} /> : <FollowerCalendar username={profile.username} />}
        </div>
      )}

      {posting && <NewPostSheet first={posting} onClose={() => onPosting?.(null)} />}
      {sheet === "edit" && <EditSheet onClose={closeSheet} />}
      {sheet === "share" && (
        <ShareProfileSheet username={profile.username} isPrivate={profile.isPrivate} own={own} onClose={closeSheet} />
      )}
      {sheet === "requests" && <RequestsSheet onClose={closeSheet} />}
      {(sheet === "followers" || sheet === "following") && (
        <PeopleSheet username={profile.username} list={sheet} own={own} onClose={closeSheet} />
      )}
      {sheet === "more" && <MoreSheet profile={profile} onClose={closeSheet} />}
      {sheet === "unfollow" && <UnfollowSheet username={profile.username} isPrivate={profile.isPrivate} onClose={closeSheet} />}
      {(sheet === "make" || sheet === "makeToReact") && (
        <MakeOneSheet username={profile.username} toFollow={sheet === "make"} onClose={closeSheet} />
      )}
    </div>
  )
}

function Count({ n, one, many, onClick }: { n: number; one: string; many: string; onClick?: () => void }) {
  const said = `${n.toLocaleString()} ${n === 1 ? one : many}`
  return onClick ? (
    // Taller than it looks, to be easy to tap.
    <button type="button" onClick={onClick} className="-my-2 py-2 tracking-[0.08em] transition-colors hover:text-black dark:hover:text-white">
      {said}
    </button>
  ) : (
    <span>{said}</span>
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
      <span aria-hidden className={`absolute inset-x-0 -bottom-px h-[2px] bg-black transition-opacity dark:bg-white ${on ? "opacity-100" : "opacity-0"}`} />
    </button>
  )
}

// The page's one button, and beside it the way to share it.
const mainButton =
  "flex h-9 min-w-[132px] items-center justify-center rounded-[10px] border px-5 text-[11px] tracking-[0.14em] whitespace-nowrap transition-colors disabled:opacity-40"
const outlinedButton = `${mainButton} border-black hover:bg-black hover:text-white dark:border-white dark:hover:bg-white dark:hover:text-black`
const solidButton = `${mainButton} border-black bg-black text-white hover:opacity-85 dark:border-white dark:bg-white dark:text-black`
const squareButton =
  "flex h-9 w-10 items-center justify-center rounded-[10px] bg-black/[0.06] transition-colors hover:bg-black/[0.11] dark:bg-white/[0.12] dark:hover:bg-white/[0.18]"

const ShareButton = ({ onClick }: { onClick: () => void }) => (
  <button type="button" onClick={onClick} aria-label="Share profile" className={squareButton}>
    <ShareIcon className="h-[18px] w-[18px]" />
  </button>
)

function OwnButtons({ onOpen }: { onOpen: (sheet: SheetName) => void }) {
  const waiting = useDeviceQuery(api.follows.waiting) ?? 0
  return (
    <>
      <div className="flex gap-4 pt-4 sm:pt-5">
        <button type="button" onClick={() => onOpen("edit")} className={outlinedButton}>
          EDIT PROFILE
        </button>
        <ShareButton onClick={() => onOpen("share")} />
      </div>
      {waiting > 0 && (
        <button
          type="button"
          onClick={() => onOpen("requests")}
          className="mt-4 flex min-h-11 items-center justify-between rounded-[10px] border border-black/15 px-4 text-[11px] tracking-[0.14em] transition-colors hover:border-black/40 sm:max-w-[520px] dark:border-white/20 dark:hover:border-white/45"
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
    ? { label: "UNBLOCK", style: outlinedButton, press: () => attempt("main", () => unblock({ username })) }
    : relation === "following"
      ? { label: "FOLLOWING", style: outlinedButton, press: () => onOpen("unfollow") }
      : relation === "asked"
        ? { label: "REQUESTED", style: outlinedButton, press: () => attempt("main", () => unfollow({ username })) }
        : {
            label: profile.followsYou ? "FOLLOW BACK" : "FOLLOW",
            style: solidButton,
            // Following takes a profile, so they can see who's asking.
            press: () => (canFollow ? attempt("main", () => follow({ username })) : onOpen("make")),
          }
  return (
    <>
      <div className="flex gap-4 pt-4 sm:pt-5">
        <button
          type="button"
          disabled={busy !== null}
          onClick={() => void main.press()}
          title={relation === "asked" ? "TAP TO TAKE IT BACK" : undefined}
          className={main.style}
        >
          {main.label}
        </button>
        <span className="flex gap-2.5">
          <ShareButton onClick={() => onOpen("share")} />
          {canFollow && (
            <button type="button" onClick={() => onOpen("more")} aria-label="More" className={squareButton}>
              <MoreIcon className="h-5 w-5" />
            </button>
          )}
        </span>
      </div>
      <Problem>{problem}</Problem>
    </>
  )
}

type PostsProps = {
  username: string
  own: boolean
  canReact: boolean
  onNeedProfile: () => void
}

function Posts({ onPost, ...props }: PostsProps & { onPost: (first: Kind) => void }) {
  const { username, own } = props
  const outfits = useDeviceQuery(api.posts.list, { username, kind: "OUTFIT", limit: PAGE })
  const pieces = useDeviceQuery(api.posts.list, { username, kind: "PIECE", limit: PAGE })

  if (outfits === undefined || pieces === undefined) {
    return (
      <SkeletonPage label="Loading posts" className={`flex flex-col gap-5 pt-5 ${gutter}`}>
        <Skeleton className="h-3 w-32 rounded-full" />
        <div className="grid grid-cols-3 gap-px">
          {Array.from({ length: 6 }, (_, i) => (
            <Skeleton key={i} className="aspect-[4/5]" />
          ))}
        </div>
      </SkeletonPage>
    )
  }
  if (!outfits?.total && !pieces?.total) {
    return (
      <div className={`pt-5 ${gutter}`}>
        <SectionTitle title="SHARED OUTFITS" count={0} />
        <div className="flex flex-col items-center pt-9 text-center sm:pt-16">
          <LookbookDrawing className="h-[100px] w-[97px] text-black/75 dark:text-white/75" />
          {own ? (
            <>
              <h3 className="pt-5 text-[14px] tracking-[0.13em]">YOUR LOOKBOOK STARTS HERE</h3>
              <p className="pt-3 text-[13px] text-black/60 dark:text-white/60">Choose an outfit from your wardrobe to share.</p>
              <button
                type="button"
                onClick={() => onPost("OUTFITS")}
                className="mt-6 flex h-10 items-center justify-center rounded-xl bg-black px-6 text-[11px] tracking-[0.15em] text-white transition-opacity hover:opacity-85 dark:bg-white dark:text-black"
              >
                CHOOSE AN OUTFIT
              </button>
              <button
                type="button"
                onClick={() => onPost("CLOTHES")}
                className="mt-2 py-3 text-[13px] text-black/60 underline underline-offset-4 transition-colors hover:text-black dark:text-white/60 dark:hover:text-white"
              >
                Or share a single piece
              </button>
            </>
          ) : (
            <h3 className="pt-6 text-[14px] tracking-[0.13em]">NOTHING SHARED YET</h3>
          )}
        </div>
      </div>
    )
  }
  return (
    <div className="animate-fade-in flex flex-col gap-9">
      {SECTIONS.map(({ kind, title }) => {
        const first = kind === "OUTFIT" ? outfits : pieces
        return first && first.total > 0 ? <Shared key={kind} kind={kind} title={title} first={first} {...props} /> : null
      })}
    </div>
  )
}

function SectionTitle({ title, count }: { title: string; count: number }) {
  return (
    <div className="flex items-baseline justify-between text-[12px]">
      <h3 className="tracking-[0.14em]">{title}</h3>
      <span className="text-black/60 tabular-nums dark:text-white/60">{count}</span>
    </div>
  )
}

type Listed = NonNullable<FunctionReturnType<typeof api.posts.list>>

/** SHARED OUTFITS or SHARED PIECES: how many, and a grid of them, a soft line between each. */
function Shared({
  username,
  kind,
  title,
  first,
  canReact,
  onNeedProfile,
}: PostsProps & { kind: "OUTFIT" | "PIECE"; title: string; first: Listed }) {
  const [limit, setLimit] = useState(PAGE)
  const more = useDeviceQuery(api.posts.list, limit > PAGE ? { username, kind, limit } : "skip")
  // What was showing stays while SHOW MORE is on its way.
  const [last, setLast] = useState<Listed>(first)
  const fresh = limit > PAGE ? more : first
  if (fresh && fresh !== last) setLast(fresh)
  const { posts, total } = fresh ?? last
  const openId = useOpenPost()
  const open = posts.find((post) => post._id === openId)
  const lastRow = posts.length - (posts.length % 3 || 3)
  const line = "border-black/[0.09] dark:border-white/[0.13]"

  return (
    <section aria-label={title} className="flex flex-col gap-3 pt-5 not-first:pt-0">
      <div className={gutter}>
        <SectionTitle title={title} count={total} />
      </div>
      <ul className={`mx-6 grid grid-cols-3 border-y sm:mx-8 ${line}`}>
        {posts.map((post, i) => (
          <li
            key={post._id}
            className={`${line} ${i % 3 < 2 ? "border-r" : ""} ${i < lastRow ? "border-b" : ""}`}
          >
            <PostTile post={post} onOpen={() => openPost(post._id)} />
          </li>
        ))}
      </ul>
      {posts.length < total && (
        <div className="flex justify-center pt-3">
          <button type="button" disabled={!fresh} onClick={() => setLimit(limit + PAGE)} className={softButton}>
            {fresh ? "SHOW MORE" : "LOADING…"}
          </button>
        </div>
      )}
      {open && (
        <PostSheet
          key={open._id}
          post={open}
          canReact={canReact}
          onNeedProfile={() => {
            closePost()
            onNeedProfile()
          }}
          onClose={closePost}
        />
      )}
    </section>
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
      <WearCalendar outfits={outfits} look={(worn) => <DayLook {...worn} />} />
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

/** FOLLOW, a like or stars, without a profile to do it with. */
function MakeOneSheet({ username, toFollow, onClose }: { username: string; toFollow: boolean; onClose: () => void }) {
  const router = useRouter()
  return (
    <Sheet title="MAKE A PROFILE FIRST" onClose={onClose}>
      <div className="flex flex-col gap-4 pb-1">
        <p className={note}>
          {toFollow
            ? `FOLLOWING TAKES A PROFILE OF YOUR OWN, SO @${username.toUpperCase()} CAN SEE WHO'S ASKING.`
            : "LIKES AND STARS TAKE A PROFILE OF YOUR OWN, SO EACH ONE IS A REAL PERSON'S."}{" "}
          YOU&apos;LL COME BACK HERE AFTER.
        </p>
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
    <SkeletonPage label="Loading the profile" className={`mx-auto flex w-full max-w-[820px] flex-col gap-4 pt-6 sm:pt-9 ${gutter}`}>
      <div className="flex items-center gap-5 sm:gap-7">
        <Skeleton className="h-14 w-14 shrink-0 rounded-full sm:h-20 sm:w-20" />
        <div className="flex flex-1 flex-col gap-3">
          <Skeleton className="h-3 w-24 rounded-full" />
          <Skeleton className="h-2.5 w-28 rounded-full" />
        </div>
      </div>
      <Skeleton className="h-2.5 w-44 rounded-full" />
      <Skeleton className="h-9 w-[132px] rounded-[10px]" />
    </SkeletonPage>
  )
}
