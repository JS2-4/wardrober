"use client"

import { Suspense, useRef, useState } from "react"
import Link from "next/link"
import { useSearchParams } from "next/navigation"
import { api } from "@/convex/_generated/api"
import { useDeviceQuery } from "@/contexts/device"
import { HeaderActionButton, PlusIcon } from "@/components/HeaderActionButton"
import { MenuPanel } from "@/components/MenuPanel"
import { NotificationBell } from "@/components/NotificationBell"
import { Tips } from "@/components/Tips"
import { PhoneNav } from "@/components/PhoneNav"
import { SwipeTabs } from "@/components/SwipeTabs"
import { NeedProfileSheet, type Reason } from "../profile/NeedProfile"
import { NewPostSheet } from "../profile/NewPost"
import { usePosting } from "../profile/postAsked"
import { PeopleTab } from "./PeopleTab"
import { PostsTab } from "./PostsTab"
import { useWeek } from "./YourWeek"

// FEED: what you and the people you follow have posted, newest first, and beside it
// PEOPLE, to find them. Which of the two is in the address, so a link can go
// to either and coming back from a profile is to the one you left.
export default function FeedPage() {
  return (
    <Suspense fallback={null}>
      <Feed />
    </Suspense>
  )
}

const TABS = [
  { key: "posts", label: "POSTS", href: "/feed" },
  { key: "people", label: "PEOPLE", href: "/feed?tab=people" },
] as const
type Tab = (typeof TABS)[number]["key"]
const TAB_KEYS = TABS.map(({ key }) => key)

// Only the address changes, so it's there at once: nothing's asked of the
// server for it.
const goTo = (tab: Tab) => window.history.replaceState(null, "", TABS.find(({ key }) => key === tab)!.href)

function Feed() {
  const tab: Tab = useSearchParams().get("tab") === "people" ? "people" : "posts"
  // Tapped, going from one to the other, it comes in from its own side.
  // Arriving on the page, it doesn't; nor swiped to, as it's there already
  // (useStill, in each).
  const [was, setWas] = useState(tab)
  const [moved, setMoved] = useState(false)
  if (tab !== was) {
    setWas(tab)
    setMoved(true)
  }
  const enter = !moved ? "" : tab === "people" ? "tab-from-right" : "tab-from-left"
  const mine = useDeviceQuery(api.profiles.mine)
  const [posting, setPosting] = usePosting()
  const [needs, setNeeds] = useState<Reason | null>(null)
  // The week of your outfits it's on, for as long as the feed's open.
  const week = useWeek()
  // The part that scrolls, which each tab has of its own.
  const posts = useRef<HTMLDivElement>(null)
  const people = useRef<HTMLDivElement>(null)
  const again = () => {
    const page = (tab === "posts" ? posts : people).current
    page?.scrollTo({ top: 0, behavior: "smooth" })
    page?.querySelector("[data-across]")?.scrollTo({ left: 0, behavior: "smooth" })
  }
  const newPost = () => (mine ? setPosting({ first: "OUTFITS" }) : mine === null && setNeeds("post"))

  return (
    <main className="flex h-dvh flex-col bg-white text-black dark:bg-neutral-950 dark:text-white">
      <header className="grid h-[60px] shrink-0 grid-cols-[1fr_auto_1fr] items-center px-5 sm:h-[72px] sm:px-8">
        <div className="flex items-center">
          {/* On a phone, the bar along the bottom (PhoneNav) is the way
              between sections instead. */}
          <div className="hidden sm:block">
            <MenuPanel />
          </div>
        </div>
        <h1 className="text-center text-sm tracking-[0.2em] sm:text-xs">FEED</h1>
        <div className="flex items-center justify-end gap-3">
          <NotificationBell className="max-sm:-mr-2.5" />
          <span className="hidden sm:block">
            <HeaderActionButton label="NEW POST" onClick={newPost}>
              <PlusIcon />
            </HeaderActionButton>
          </span>
        </div>
      </header>

      <nav aria-label="Feed" className="relative mx-5 grid shrink-0 grid-cols-2 border-b border-black/10 sm:mx-auto sm:w-full sm:max-w-[520px] dark:border-white/10">
        {TABS.map(({ key, label, href }) => (
          <Link
            key={key}
            href={href}
            onNavigate={(event) => {
              event.preventDefault()
              goTo(key)
            }}
            aria-current={tab === key ? "page" : undefined}
            className={`flex h-11 items-center justify-center text-[11px] tracking-[0.18em] transition-colors duration-300 ${
              tab === key ? "text-black dark:text-white" : "text-black/55 hover:text-black/75 dark:text-white/50 dark:hover:text-white/80"
            }`}
          >
            {label}
          </Link>
        ))}
        <span
          aria-hidden
          className={`absolute -bottom-px left-0 h-[2px] w-1/2 bg-black transition-transform duration-[340ms] ease-[cubic-bezier(0.32,0.72,0,1)] motion-reduce:transition-none dark:bg-white ${
            tab === "people" ? "translate-x-full" : ""
          }`}
        />
      </nav>

      {/* The two are swiped between as well (components/SwipeTabs.tsx). */}
      <SwipeTabs
        tabs={TAB_KEYS}
        at={tab}
        onSwipe={goTo}
      >
        {(key) =>
          key === "posts" ? (
            <PostsTab scroller={posts} enter={key === tab ? enter : ""} canReact={!!mine} onNeedProfile={() => setNeeds("react")} week={mine === null ? null : week} onPost={setPosting} />
          ) : (
            <PeopleTab scroller={people} enter={key === tab ? enter : ""} />
          )
        }
      </SwipeTabs>

      <PhoneNav current="feed" add={{ label: "NEW POST", onClick: newPost }} onAgain={again} />
      {mine && posting && <NewPostSheet {...posting} onClose={() => setPosting(null)} />}
      {needs && <NeedProfileSheet reason={needs} onClose={() => setNeeds(null)} />}
      {/* This page's small tutorial (components/Tips.tsx). */}
      {!needs && !posting && <Tips page="feed" />}
    </main>
  )
}
