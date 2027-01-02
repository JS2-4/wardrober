"use client"

import { useEffect, useState } from "react"
import localFont from "next/font/local"
import { createPortal } from "react-dom"
import type { FunctionReturnType } from "convex/server"
import { api } from "@/convex/_generated/api"
import { useDeviceMutation, useDeviceQuery } from "@/contexts/device"
import { HelpNote } from "@/components/HelpNote"
import { Sheet } from "@/components/Sheet"
import { Skeleton, SkeletonPage } from "@/components/Skeleton"
import { useAsLeft } from "@/components/asLeft"
import { FadesIn, SwipeTabs, useStill } from "@/components/SwipeTabs"
import { CalendarIcon, CameraIcon, ChevronRightIcon, GridIcon, LockIcon, LookbookDrawing, MoreIcon, PencilIcon, ShareIcon } from "@/components/icons"
import { forgetDay, useDayAsked, useMonthAsked } from "../outfits/dayAsked"
import { dayOf } from "../outfits/days"
import { thisMonth, useMonth, type MonthOn } from "../outfits/Month"
import { usePicturesAhead } from "../outfits/Months"
import { useOutfits } from "../outfits/useOutfits"
import { WearCalendar } from "../outfits/WearCalendar"
import { BannerPhoto } from "./Banner"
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

// A profile (convex/profiles.ts): its banner, with who it is along the foot of
// it and what can be done in its corner, and under that, two tabs, swiped
// between: the grid of what's posted, and the calendar. Your own
// (app/profile/page.tsx) has a pencil, for EDIT PROFILE; anyone else's
// (app/u/[username]/page.web.tsx) has FOLLOW under its banner; both have a
// button to share it.
// What each person can see is the server's to say, and this only shows what
// it's given.

type Profile = NonNullable<FunctionReturnType<typeof api.profiles.view>>
type SheetName = "edit" | "share" | "requests" | "more" | "unfollow" | "make" | "makeToReact"
type Tab = "posts" | "calendar"
const BOTH: Tab[] = ["posts", "calendar"]
const POSTS: Tab[] = ["posts"]

// Posts shown at first, and how many more each SHOW MORE brings.
const PAGE = 30

// How far in from the sides everything on the page is, but for the banner,
// which goes a little past it.
export const gutter = "px-6 sm:px-8"

// What a name's set in on the banner: Anton (fonts/OFL.txt), tall and heavy.
// It has no other weights, and a name it hasn't the letters for is as bold as
// the phone's own font goes.
const nameFont = localFont({
  src: "./fonts/Anton.woff2",
  weight: "100 900",
  display: "swap",
  fallback: ["Impact", "Haettenschweiler", "Arial Narrow", "system-ui", "sans-serif"],
})
// Smaller as it's longer, so that all of it's there.
const nameSize = (name: string) => {
  const { length } = Array.from(name)
  if (length <= 12) return "text-[38px] sm:text-[56px]"
  if (length <= 15) return "text-[32px] sm:text-[48px]"
  return length <= 24 ? "text-[25px] sm:text-[40px]" : "text-[20px] sm:text-[32px]"
}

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
  // The month the calendar's on, for as long as the profile's open: between its
  // tabs, and whatever's opened over it. Come back to, it's on this one.
  const month = useMonth(useState(thisMonth))
  // Come to from the feed's week of outfits, it's CALENDAR, on the month that was of.
  const monthAsked = useMonthAsked()
  const [shownMonth, setShownMonth] = useState<string | null>(null)
  if (monthAsked && monthAsked !== shownMonth) {
    setShownMonth(monthAsked)
    setTab("calendar")
    if (monthAsked <= thisMonth()) month.show(monthAsked)
  }
  useEffect(() => {
    if (shownMonth) forgetDay()
  }, [shownMonth])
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
    // Swiped right on the calendar, but for the month's name (../outfits/Months.tsx),
    // someone else's goes to their posts, and only
    // from the screen's edge back to the page before.
    <div data-swipe-edge={!own && shownTab === "calendar" ? "" : undefined} className="mx-auto w-full max-w-[820px]">
      <Top profile={profile} onOpen={setSheet} />
      <div className={`flex flex-col ${gutter}`}>
        {own ? <Waiting onOpen={setSheet} /> : <FollowButton profile={profile} onOpen={setSheet} />}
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
              {own ? <OwnCalendar month={month} onEdit={() => setSheet("edit")} onPost={onPosting} /> : <FollowerCalendar username={profile.username} month={month} />}
            </FadesIn>
          ) : profile.canSee ? (
            <Posts
              username={profile.username}
              pictureUrl={profile.pictureUrl}
              isPrivate={profile.isPrivate}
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
      {calendar && shownTab === "posts" && <CalendarAhead username={profile.username} month={month} own={own} />}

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

/**
 * The banner, or the quiet ground where one would be: its name, who it is and
 * its picture along the foot of it, and what can be done in its corner.
 */
function Top({ profile, onOpen }: { profile: Profile; onOpen: (sheet: SheetName) => void }) {
  const { username, bannerUrl, outfitsPosted: posted } = profile
  const own = profile.you
  const name = profile.name ?? username
  const streak = streakNow(profile)
  const edit = () => onOpen("edit")
  // Over a photo, which can be any colour, or on the page's own.
  const tone = bannerUrl
    ? "bg-black/40 text-white backdrop-blur-sm hover:bg-black/60"
    : "bg-black/[0.06] hover:bg-black/[0.11] dark:bg-white/[0.12] dark:hover:bg-white/[0.18]"
  const corner = `${tapRoom} flex h-9 w-9 items-center justify-center rounded-full transition-colors ${tone}`
  // A dot before each but the first on its line, where it's out of sight.
  const item = "relative flex min-w-0 items-baseline gap-1 pl-[20px] before:absolute before:left-[8px] before:content-['•']"
  const small = `${item} text-[11.5px] tracking-[0.08em] whitespace-nowrap tabular-nums sm:text-[13px]`
  const line = "-ml-[20px] flex flex-wrap items-baseline gap-y-0.5"
  const followsYou = profile.followsYou && <span className={small}>Follows you</span>
  return (
    <div className="px-4 sm:px-8">
      <div
        className={`relative flex aspect-[2/1] w-full flex-col justify-end rounded-xl sm:aspect-[5/2] ${
          bannerUrl ? "" : "tile-spotlight bg-linear-to-t from-black/0 to-black/[0.045] dark:from-white/0 dark:to-white/[0.07]"
        }`}
      >
        {bannerUrl && <BannerPhoto key={bannerUrl} url={bannerUrl} />}
        {/* All of it's a way to change it, as well as the pencil. */}
        {own && <button type="button" tabIndex={-1} aria-hidden onClick={edit} className="absolute inset-0" />}

        {/* Missing from a server that's yet to have banners. */}
        {own && bannerUrl === null && (
          <button
            type="button"
            onClick={edit}
            className="absolute top-3 left-3 flex h-9 items-center gap-2 rounded-full bg-black/[0.06] px-3.5 text-[10px] tracking-[0.14em] transition-colors after:absolute after:inset-x-0 after:-inset-y-1 hover:bg-black/[0.11] sm:top-4 sm:left-4 dark:bg-white/[0.12] dark:hover:bg-white/[0.18]"
          >
            <CameraIcon className="h-4 w-4" />
            ADD A BANNER
          </button>
        )}
        <div className="absolute top-3 right-3 flex gap-2.5 sm:top-4 sm:right-4">
          {own && (
            <button type="button" onClick={edit} aria-label="Edit profile" title="EDIT PROFILE" className={corner}>
              <PencilIcon className="h-[18px] w-[18px]" />
            </button>
          )}
          <button type="button" onClick={() => onOpen("share")} aria-label="Share profile" title="SHARE PROFILE" className={corner}>
            <ShareIcon className="h-[18px] w-[18px]" />
          </button>
          {!own && profile.canFollow && (
            <button type="button" onClick={() => onOpen("more")} aria-label="More" className={corner}>
              <MoreIcon className="h-[18px] w-[18px]" />
            </button>
          )}
        </div>

        {/* Under what's in its corners, however much of it there is. */}
        <div className="pointer-events-none relative flex items-end justify-between gap-3 px-3.5 pt-14 pb-3 sm:gap-7 sm:px-7 sm:pt-16 sm:pb-6">
          <div className="flex min-w-0 flex-1 flex-col gap-1.5 pb-0.5 sm:gap-2.5">
            <h2
              className={`-mb-[0.2em] line-clamp-3 py-[0.2em] leading-[1.06] font-bold tracking-[0.02em] uppercase [font-synthesis:none] [overflow-wrap:anywhere] ${nameSize(name)}`}
              style={{ fontFamily: nameFont.style.fontFamily }}
            >
              {name}
            </h2>
            {/* Who follows whom is in PEOPLE, on the feed. The count's missing
                from a server that's yet to have it. */}
            <div className="flex flex-col gap-0.5 overflow-hidden sm:gap-1">
              <p className={`${line} text-[14.5px] sm:text-[16px]`}>
                <span className={`${item} text-black/70 dark:text-white/70`}>
                  {profile.isPrivate && <LockIcon className="h-4 w-4 shrink-0 self-center text-black dark:text-white" />}
                  <span className="as-typed truncate">@{username}</span>
                  {profile.isPrivate && <span className="sr-only">(private)</span>}
                </span>
                {posted !== undefined && (
                  <span className={small}>{`${posted.toLocaleString().padStart(2, "0")} ${posted === 1 ? "OUTFIT" : "OUTFITS"} POSTED`}</span>
                )}
                {streak === null && followsYou}
              </p>
              {streak !== null && (
                <p className={line}>
                  <span className={small}>
                    <span className="pr-1 text-black/70 dark:text-white/70">LOG STREAK</span>
                    {`${streak.toLocaleString()} ${streak === 1 ? "DAY" : "DAYS"}`}
                  </span>
                  {followsYou}
                </p>
              )}
            </div>
          </div>
          <button
            type="button"
            disabled={!own}
            onClick={edit}
            aria-label="Change your photo"
            aria-hidden={!own}
            className="pointer-events-auto shrink-0 rounded-full"
          >
            <Avatar username={username} url={profile.pictureUrl} className="h-[70px] w-[70px] text-[27px] sm:h-24 sm:w-24 sm:text-[38px]" />
          </button>
        </div>
      </div>
    </div>
  )
}

/**
 * LOG STREAK: how many days in a row have had an outfit logged, whoever can
 * see those (convex/wears.ts). Today's still to come until it's over. null
 * isn't said: it's missing from a server that's yet to have it, and none is
 * only for yourself to know.
 */
function streakNow({ streak, streakDay, you }: Profile): number | null {
  if (streak === undefined || (streak === 0 && !you)) return null
  const now = new Date()
  const yesterday = dayOf(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1))
  return you && (streakDay ?? "") < yesterday ? 0 : streak
}

// FOLLOW, on someone else's, and what it is once they are.
const mainButton =
  `${tapRoom} flex h-10 min-w-[146px] items-center justify-center rounded-[11px] border px-5 text-[12px] tracking-[0.14em] whitespace-nowrap transition-colors disabled:opacity-40`
const outlinedButton = `${mainButton} border-black hover:bg-black hover:text-white dark:border-white dark:hover:bg-white dark:hover:text-black`
const solidButton = `${mainButton} border-black bg-black text-white hover:opacity-85 dark:border-white dark:bg-white dark:text-black`

/** Who's asked to follow you, if anyone has. */
function Waiting({ onOpen }: { onOpen: (sheet: SheetName) => void }) {
  const waiting = useDeviceQuery(api.follows.waiting) ?? 0
  if (waiting === 0) return null
  return (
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
  )
}

function FollowButton({ profile, onOpen }: { profile: Profile; onOpen: (sheet: SheetName) => void }) {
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
      <div className="flex pt-4 sm:pt-5">
        <button
          type="button"
          disabled={busy !== null}
          onClick={() => void main.press()}
          title={relation === "asked" ? "Tap to take it back" : undefined}
          className={main.style}
        >
          {main.label}
        </button>
      </div>
      <Problem>{problem}</Problem>
    </>
  )
}

/** What's posted, newest first: a grid of it, and one after another once one's opened. */
function Posts({
  username,
  pictureUrl,
  isPrivate,
  own,
  canReact,
  covered,
  onNeedProfile,
  onPost,
}: {
  username: string
  pictureUrl: string | null
  isPrivate: boolean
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
            whose={{ username, pictureUrl, isPrivate }}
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

/** Has the month the calendar's on here, and its pictures, before it's gone to. */
function CalendarAhead({ username, month: { from, to }, own }: { username: string; month: MonthOn; own: boolean }) {
  const outfits = useDeviceQuery(api.outfits.getAllOutfits, own ? {} : "skip")
  const wears = useDeviceQuery(api.wears.getWears, own ? { from, to } : "skip")
  const theirs = useDeviceQuery(api.profiles.calendar, own ? "skip" : { username, from, to })
  const worn = own ? outfits?.filter((outfit) => wears?.some((wear) => wear.outfitId === outfit._id)) : theirs?.outfits
  usePicturesAhead(worn ?? [])
  return null
}

/** The closet's own calendar, and who else sees it. */
function OwnCalendar({ month, onEdit, onPost }: { month: MonthOn; onEdit: () => void; onPost?: (posting: Posting) => void }) {
  const outfits = useOutfits()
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
      <WearCalendar outfits={outfits} month={month} marksKept={mine.showCalendar} look={(worn) => <DayLook {...worn} onPost={onPost} />} />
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
    <SkeletonPage label="Loading the profile" className="mx-auto w-full max-w-[820px] px-4 sm:px-8">
      <div className="flex aspect-[2/1] w-full items-end justify-between gap-4 rounded-xl bg-black/[0.02] px-3.5 pb-3 sm:aspect-[5/2] sm:px-7 sm:pb-6 dark:bg-white/[0.025]">
        <div className="flex flex-col gap-3.5 pb-1.5">
          <Skeleton className="h-8 w-32 rounded-md sm:h-12 sm:w-48" />
          <Skeleton className="h-2.5 w-44 rounded-full" />
          <Skeleton className="-mt-1 h-2.5 w-28 rounded-full" />
        </div>
        <Skeleton className="h-[70px] w-[70px] shrink-0 rounded-full sm:h-24 sm:w-24" />
      </div>
    </SkeletonPage>
  )
}
