"use client"

import { useEffect, useState } from "react"
import { createPortal } from "react-dom"
import type { FunctionReturnType } from "convex/server"
import { api } from "@/convex/_generated/api"
import { useDeviceMutation, useDeviceQuery } from "@/contexts/device"
import { HelpNote } from "@/components/HelpNote"
import { Sheet } from "@/components/Sheet"
import { Skeleton, SkeletonPage } from "@/components/Skeleton"
import { useAsLeft } from "@/components/asLeft"
import { FadesIn, SwipeTabs, useStill } from "@/components/SwipeTabs"
import { CalendarIcon, ChevronRightIcon, GridIcon, LockIcon, LookbookDrawing, MoreIcon, ShareIcon } from "@/components/icons"
import { useDayAsked } from "../outfits/dayAsked"
import { dayOf, WearCalendar } from "../outfits/WearCalendar"
import { loadAhead } from "../loadAhead"
import { smallFront } from "../smallPhotos"
import { FollowerCalendar } from "./FollowerCalendar"
import { DayLook } from "./DayLook"
import { NewPostSheet } from "./NewPost"
import type { Kind, Posting } from "./postAsked"
import { openPost, useOpenPost } from "./openPost"
import { NeedProfileSheet } from "./NeedProfile"
import { RequestsSheet, UnfollowSheet } from "./People"
import { PostTile, useShownPost } from "./Post"
import { PostsView } from "./PostsView"
import { ProfileForm } from "./ProfileForm"
import { ShareProfileSheet } from "./ShareProfile"
import { Avatar, doneButton, note, Problem, softButton, tapRoom, useAttempt } from "./parts"
import { ReportSheet } from "./Report"

// A profile (convex/profiles.ts): who it is, what can be done, and under
// that, two tabs, swiped between: the grid of what's posted, and the calendar.
// Your own (app/profile/page.tsx) has EDIT PROFILE; anyone else's
// (app/u/[username]/page.web.tsx) has FOLLOW; both have a button to share it.
// What each person can see is the server's to say, and this only shows what
// it's given.

type Profile = NonNullable<FunctionReturnType<typeof api.profiles.view>>
type SheetName = "edit" | "share" | "requests" | "more" | "unfollow" | "make" | "makeToReact"
type Tab = "posts" | "calendar"
const BOTH: Tab[] = ["posts", "calendar"]
const POSTS: Tab[] = ["posts"]

// Posts shown at first, and how many more each SHOW MORE brings.
const PAGE = 30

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
  posting?: Posting | null
  onPosting?: (next: Posting | null) => void
}) {
  const profile = useDeviceQuery(api.profiles.view, { username })
  const [tab, setTab] = useAsLeft<Tab>(`profile @${username}`, "posts")
  // Back from making an outfit for a day of the calendar (../outfits/dayAsked.ts).
  const asked = useDayAsked()
  const [answered, setAnswered] = useState<string | null>(null)
  if (asked && asked !== answered) {
    setAnswered(asked)
    setTab("calendar")
  }
  const [sheet, setSheet] = useState<SheetName | null>(null)
  const [reporting, setReporting] = useState(false)
  const closeSheet = () => setSheet(null)
  const open = useOpenPost() !== null

  if (profile === undefined) return <LoadingProfile />
  if (profile === null) {
    return (
      <div className="flex flex-col items-center gap-4 px-6 pt-32 text-center">
        <p className="text-xs tracking-[0.3em] text-black/60 dark:text-white/60">THIS PROFILE ISN&apos;T HERE</p>
        <p className={`max-w-sm ${note}`}>
          Check the username. It may have changed, or the profile may have been deleted.
        </p>
      </div>
    )
  }

  const own = profile.you
  const calendar = profile.canSeeCalendar
  // An open post is over the grid it's in.
  const shownTab = calendar && !open ? tab : "posts"
  return (
    // Swiped right on the calendar, someone else's goes to their posts, and only
    // from the screen's edge back to the page before.
    <div data-swipe-edge={!own && shownTab === "calendar" ? "" : undefined} className="mx-auto w-full max-w-[820px]">
      <div className={`flex flex-col pt-6 sm:pt-9 ${gutter}`}>
        <div className="flex items-center gap-5 sm:gap-7">
          <button type="button" disabled={!own} onClick={() => setSheet("edit")} aria-label="Change your photo" aria-hidden={!own} className="shrink-0">
            <Avatar username={profile.username} url={profile.pictureUrl} className="h-[70px] w-[70px] text-[27px] sm:h-24 sm:w-24 sm:text-[38px]" />
          </button>
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <h2 className="as-typed truncate text-[22px] leading-snug sm:text-[27px]">{profile.name ?? profile.username}</h2>
            <p className="flex min-w-0 items-center gap-1.5 text-[14.5px] text-black/55 sm:text-[16px] dark:text-white/60">
              {profile.isPrivate && <LockIcon className="h-4 w-4 shrink-0 text-black dark:text-white" />}
              <span className="as-typed truncate">@{profile.username}</span>
              {profile.isPrivate && <span className="sr-only">(private)</span>}
            </p>
          </div>
        </div>
        {profile.bio && (
          <p className="as-typed pt-3.5 text-[14.5px] leading-relaxed whitespace-pre-line [overflow-wrap:anywhere] sm:pt-4 sm:text-[15.5px]">{profile.bio}</p>
        )}
        {/* Who follows whom is in PEOPLE, on the feed. The count's missing from
            a server that's yet to have it. */}
        <p className="flex flex-wrap items-center gap-x-1.5 pt-3 text-[12px] tracking-[0.08em] text-black/55 tabular-nums dark:text-white/60">
          <span>OUTFITS POSTED: {profile.outfitsPosted?.toLocaleString() ?? ""}</span>
          {profile.followsYou && (
            <>
              <span aria-hidden>·</span>
              <span className="as-typed text-[13px] text-black dark:text-white">Follows You</span>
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

      <SwipeTabs flows tabs={calendar ? BOTH : POSTS} at={shownTab} onSwipe={setTab} edgeGoesBack={!own} firstGoesBack={!own}>
        {(shown) =>
          shown === "calendar" ? (
            <FadesIn className={`pt-5 sm:pt-8 ${gutter}`}>
              {own ? <OwnCalendar onEdit={() => setSheet("edit")} /> : <FollowerCalendar username={profile.username} />}
            </FadesIn>
          ) : profile.canSee ? (
            <Posts
              username={profile.username}
              pictureUrl={profile.pictureUrl}
              own={own}
              canReact={profile.canFollow}
              covered={sheet !== null}
              onNeedProfile={() => setSheet("makeToReact")}
              onPost={(first) => onPosting?.({ first })}
            />
          ) : (
            <div className="flex flex-col items-center gap-3 px-8 pt-16 text-center">
              <span className="flex h-14 w-14 items-center justify-center rounded-full border border-black/25 dark:border-white/30">
                <LockIcon className="h-6 w-6" />
              </span>
              <p className="pt-1 text-xs tracking-[0.2em]">{profile.youBlocked ? "YOU'VE BLOCKED THEM" : "THIS PROFILE IS PRIVATE"}</p>
              <p className={note}>
                {profile.youBlocked
                  ? "Unblock them to see their posts."
                  : profile.relation === "asked"
                    ? "You'll see their posts once they accept."
                    : "Follow them to see their posts."}
              </p>
            </div>
          )
        }
      </SwipeTabs>
      {calendar && shownTab === "posts" && <CalendarAhead username={profile.username} own={own} />}

      {posting && <NewPostSheet {...posting} onClose={() => onPosting?.(null)} />}
      {sheet === "edit" && <EditSheet onClose={closeSheet} />}
      {sheet === "share" && (
        <ShareProfileSheet username={profile.username} isPrivate={profile.isPrivate} own={own} onClose={closeSheet} />
      )}
      {sheet === "requests" && <RequestsSheet onClose={closeSheet} />}
      {sheet === "more" && <MoreSheet profile={profile} onReport={() => setReporting(true)} onClose={closeSheet} />}
      {reporting && <ReportSheet of={{ username: profile.username }} onClose={() => setReporting(false)} />}
      {sheet === "unfollow" && <UnfollowSheet username={profile.username} isPrivate={profile.isPrivate} onClose={closeSheet} />}
      {(sheet === "make" || sheet === "makeToReact") && (
        <NeedProfileSheet reason={sheet === "make" ? "follow" : "react"} onClose={closeSheet} />
      )}
    </div>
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
        on ? "text-black dark:text-white" : "text-black/45 hover:text-black/70 dark:text-white/40 dark:hover:text-white/75"
      }`}
    >
      {children}
      {/* It draws itself out from its middle, as the wardrobe's tabs' does. */}
      <span
        aria-hidden
        className={`absolute -bottom-px left-1/2 h-[2px] w-[84px] origin-center -translate-x-1/2 bg-black transition-transform duration-300 dark:bg-white ${
          on ? "scale-x-100" : "scale-x-0"
        }`}
      />
    </button>
  )
}

// The page's one button, and beside it the way to share it.
const mainButton =
  `${tapRoom} flex h-10 min-w-[146px] items-center justify-center rounded-[11px] border px-5 text-[12px] tracking-[0.14em] whitespace-nowrap transition-colors disabled:opacity-40`
const outlinedButton = `${mainButton} border-black hover:bg-black hover:text-white dark:border-white dark:hover:bg-white dark:hover:text-black`
const solidButton = `${mainButton} border-black bg-black text-white hover:opacity-85 dark:border-white dark:bg-white dark:text-black`
const squareButton =
  `${tapRoom} flex h-10 w-11 items-center justify-center rounded-[11px] bg-black/[0.06] transition-colors hover:bg-black/[0.11] dark:bg-white/[0.12] dark:hover:bg-white/[0.18]`

const ShareButton = ({ onClick }: { onClick: () => void }) => (
  <button type="button" onClick={onClick} aria-label="Share profile" className={squareButton}>
    <ShareIcon className="h-5 w-5" />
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
          title={relation === "asked" ? "Tap to take it back" : undefined}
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

/** What's posted, newest first: a grid of it, and one after another once one's opened. */
function Posts({
  username,
  pictureUrl,
  own,
  canReact,
  covered,
  onNeedProfile,
  onPost,
}: {
  username: string
  pictureUrl: string | null
  own: boolean
  canReact: boolean
  covered: boolean
  onNeedProfile: () => void
  onPost: (first: Kind) => void
}) {
  const [limit, setLimit] = useAsLeft(`posts @${username}`, PAGE)
  const fresh = useDeviceQuery(api.posts.list, { username, limit })
  // What was showing stays while SHOW MORE is on its way.
  const [last, setLast] = useState(fresh)
  if (fresh !== undefined && fresh !== last) setLast(fresh)
  const shown = fresh ?? last
  const open = useShownPost(useOpenPost(), shown?.posts)
  const still = useStill()
  // One from a notification can be further down than these go.
  if (open && shown && limit < shown.total && !shown.posts.some((post) => post._id === open._id)) setLimit(shown.total)
  // The page, for what's opened to be over all of.
  const [page, setPage] = useState<HTMLElement | null>(null)

  if (shown === undefined) {
    return (
      <SkeletonPage label="Loading posts" className={`pt-5 ${gutter}`}>
        <div className="grid grid-cols-3 gap-[3px]">
          {Array.from({ length: 6 }, (_, i) => (
            <Skeleton key={i} className="aspect-[4/5]" />
          ))}
        </div>
      </SkeletonPage>
    )
  }
  if (!shown?.total) {
    // Closer together on a short phone, to be all above the bar.
    return (
      <div className={`pt-5 [@media(max-height:700px)]:pt-1 ${gutter}`}>
        <div className="flex flex-col items-center pt-9 text-center sm:pt-16 [@media(max-height:700px)]:pt-4">
          <LookbookDrawing className="h-[100px] w-[97px] text-black/75 dark:text-white/75 [@media(max-height:700px)]:h-[58px] [@media(max-height:700px)]:w-[56px]" />
          {own ? (
            <>
              <h3 className="pt-5 text-[14px] tracking-[0.13em] [@media(max-height:700px)]:pt-3">YOUR LOOKBOOK STARTS HERE</h3>
              <p className="sentence max-w-[300px] pt-3 text-balance text-black/60 dark:text-white/60 [@media(max-height:700px)]:pt-2">
                Choose an outfit from your wardrobe to share.
              </p>
              <button
                type="button"
                onClick={() => onPost("OUTFITS")}
                className="mt-6 flex h-11 items-center justify-center rounded-xl bg-black px-6 [@media(max-height:700px)]:mt-3 text-[11px] tracking-[0.15em] text-white transition-opacity hover:opacity-85 dark:bg-white dark:text-black"
              >
                CHOOSE AN OUTFIT
              </button>
              <button
                type="button"
                onClick={() => onPost("CLOTHES")}
                className="mt-2 py-3 text-[11px] tracking-[0.1em] [@media(max-height:700px)]:mt-0 text-black/60 underline underline-offset-4 transition-colors hover:text-black dark:text-white/60 dark:hover:text-white"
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

  const { posts, total } = shown
  return (
    <div ref={(grid) => void (grid && setPage(grid.closest("main")))} className={`${still ? "" : "animate-fade-in"} flex flex-col gap-3 pt-5`}>
      <ul className="mx-6 grid grid-cols-3 gap-[3px] sm:mx-8">
        {posts.map((post) => (
          <li key={post._id}>
            <PostTile post={post} onOpen={() => openPost(post._id)} />
          </li>
        ))}
      </ul>
      {posts.length < total && (
        <div className="flex justify-center pt-3">
          <button type="button" disabled={fresh === undefined} onClick={() => setLimit(limit + PAGE)} className={softButton}>
            {fresh === undefined ? "LOADING…" : "SHOW MORE"}
          </button>
        </div>
      )}
      {open &&
        page &&
        createPortal(
          <PostsView
            whose={{ username, pictureUrl }}
            opensAt={open._id}
            posts={posts}
            more={posts.length < total}
            onMore={() => fresh !== undefined && setLimit(limit + PAGE)}
            canReact={canReact}
            onNeedProfile={onNeedProfile}
            covered={covered}
          />,
          page
        )}
    </div>
  )
}

/** Has this month of the calendar here, and its pictures, before it's gone to. */
function CalendarAhead({ username, own }: { username: string; own: boolean }) {
  const now = new Date()
  const month = { from: dayOf(new Date(now.getFullYear(), now.getMonth(), 1)), to: dayOf(new Date(now.getFullYear(), now.getMonth() + 1, 0)) }
  const outfits = useDeviceQuery(api.outfits.getAllOutfits, own ? {} : "skip")
  const wears = useDeviceQuery(api.wears.getWears, own ? month : "skip")
  const theirs = useDeviceQuery(api.profiles.calendar, own ? "skip" : { username, ...month })
  const worn = own ? outfits?.filter((outfit) => wears?.some((wear) => wear.outfitId === outfit._id)) : theirs?.outfits
  const pictures = (worn ?? []).flatMap((outfit) => outfit.pictureUrl ?? outfit.pieces.map(smallFront)).join(" ")
  useEffect(() => {
    if (pictures) loadAhead(pictures.split(" "))
  }, [pictures])
  return null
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
      <WearCalendar outfits={outfits} marksKept={mine.showCalendar} look={(worn) => <DayLook {...worn} />} />
      <HelpNote id="ownCalendar" centered>
        {!mine.showCalendar
          ? "Only you see this."
          : mine.showFitPics
            ? "Your followers see the outfits you share, and their selfies."
            : "Your followers see the outfits you share, not the selfies."}{" "}
        <button type="button" onClick={onEdit} className={`${tapRoom} underline underline-offset-4`}>
          Change
        </button>
      </HelpNote>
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

/** What else can be done about someone: BLOCK, REPORT and REMOVE FOLLOWER. */
function MoreSheet({ profile, onReport, onClose }: { profile: Profile; onReport: () => void; onClose: () => void }) {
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
    <Sheet title={`@${username}`} onClose={onClose}>
      {(close) => {
        const run = async (what: string, work: () => Promise<unknown>) => {
          if (await attempt(what, work)) close()
        }
        return blocking ? (
          <div className="flex flex-col gap-4 pb-1">
            <p className={note}>
              They won&apos;t find your profile, and neither of you will follow the other. They aren&apos;t told. You can unblock them in Edit
              Profile.
              {open && " Yours is public, so they could still open its link signed out, in another browser."}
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
            <button
              type="button"
              onClick={() => {
                close()
                onReport()
              }}
              className={`${row} text-red-600 dark:text-red-400`}
            >
              REPORT PROFILE
            </button>
            <Problem>{problem}</Problem>
          </div>
        )
      }}
    </Sheet>
  )
}

export function LoadingProfile() {
  return (
    <SkeletonPage label="Loading the profile" className={`mx-auto flex w-full max-w-[820px] flex-col gap-4 pt-6 sm:pt-9 ${gutter}`}>
      <div className="flex items-center gap-5 sm:gap-7">
        <Skeleton className="h-[70px] w-[70px] shrink-0 rounded-full sm:h-24 sm:w-24" />
        <div className="flex flex-1 flex-col gap-3">
          <Skeleton className="h-3 w-24 rounded-full" />
          <Skeleton className="h-2.5 w-28 rounded-full" />
        </div>
      </div>
      <Skeleton className="h-2.5 w-44 rounded-full" />
      <Skeleton className="h-10 w-[146px] rounded-[11px]" />
    </SkeletonPage>
  )
}
