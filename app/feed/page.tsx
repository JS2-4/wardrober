"use client"

import { Suspense, useRef, useState } from "react"
import Link from "next/link"
import { useSearchParams } from "next/navigation"
import { api } from "@/convex/_generated/api"
import { useDeviceQuery } from "@/contexts/device"
import { HeaderActionButton, PlusIcon } from "@/components/HeaderActionButton"
import { MenuPanel } from "@/components/MenuPanel"
import { NotificationBell } from "@/components/NotificationBell"
import { PhoneNav } from "@/components/PhoneNav"
import { NeedProfileSheet, type Reason } from "../profile/NeedProfile"
import { NewPostSheet } from "../profile/NewPost"
import { PeopleTab } from "./PeopleTab"
import { PostsTab } from "./PostsTab"

// FEED: what the people you follow have posted, newest first, and beside it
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

function Feed() {
  const tab = useSearchParams().get("tab") === "people" ? "people" : "posts"
  const mine = useDeviceQuery(api.profiles.mine)
  const [posting, setPosting] = useState(false)
  const [needs, setNeeds] = useState<Reason | null>(null)
  // The part that scrolls, which each tab has of its own.
  const scroller = useRef<HTMLDivElement>(null)
  const newPost = () => (mine ? setPosting(true) : mine === null && setNeeds("post"))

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

      <nav aria-label="Feed" className="mx-5 grid shrink-0 grid-cols-2 border-b border-black/10 sm:mx-auto sm:w-full sm:max-w-[520px] dark:border-white/10">
        {TABS.map(({ key, label, href }) => (
          <Link
            key={key}
            href={href}
            replace
            scroll={false}
            aria-current={tab === key ? "page" : undefined}
            className={`relative flex h-11 items-center justify-center text-[11px] tracking-[0.18em] transition-colors ${
              tab === key ? "text-black dark:text-white" : "text-black/55 hover:text-black/75 dark:text-white/50 dark:hover:text-white/80"
            }`}
          >
            {label}
            <span aria-hidden className={`absolute inset-x-0 -bottom-px h-[2px] bg-black transition-opacity dark:bg-white ${tab === key ? "opacity-100" : "opacity-0"}`} />
          </Link>
        ))}
      </nav>

      {tab === "posts" ? (
        <PostsTab scroller={scroller} canReact={!!mine} onNeedProfile={() => setNeeds("react")} />
      ) : (
        <PeopleTab scroller={scroller} />
      )}

      <PhoneNav current="feed" add={{ label: "NEW POST", onClick: newPost }} onAgain={() => scroller.current?.scrollTo({ top: 0, behavior: "smooth" })} />
      {posting && <NewPostSheet first="OUTFITS" onClose={() => setPosting(false)} />}
      {needs && <NeedProfileSheet reason={needs} onClose={() => setNeeds(null)} />}
    </main>
  )
}
