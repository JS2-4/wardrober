"use client"

import { useEffect, useRef, useState } from "react"
import { useRouter } from "next/navigation"
import { api } from "@/convex/_generated/api"
import { afterProfile, SERVICES } from "@/contexts/account"
import { useConvex } from "convex/react"
import { useDevice, useDeviceQuery } from "@/contexts/device"
import { useAsLeft } from "@/components/asLeft"
import { HeaderActionButton, PlusIcon } from "@/components/HeaderActionButton"
import { GearIcon } from "@/components/icons"
import { MenuPanel } from "@/components/MenuPanel"
import { NotificationBell } from "@/components/NotificationBell"
import { clearsPhoneNav, PhoneNav } from "@/components/PhoneNav"
import { PullToReload } from "@/components/PullToReload"
import { SettingsModal } from "@/components/SettingsModal"
import { SignInButtons } from "@/components/SignInButtons"
import { backPath } from "../pieceHref"
import { note, doneButton } from "./parts"
import { usePosting } from "./postAsked"
import { ProfileForm } from "./ProfileForm"
import { LoadingProfile, ProfileView } from "./ProfileView"

// PROFILE: yours, or the way to make one. On a phone it's also where SETTINGS
// is, from the gear at the top left. The notifications are on the right, as
// they are on every page.
export default function ProfilePage() {
  const mine = useDeviceQuery(api.profiles.mine)
  const [posting, setPosting] = usePosting()
  const [settings, setSettings] = useAsLeft("settings on the profile", false)

  // Pulled down: one post's asked for by itself, which nothing on the page
  // does, so the server has to answer, and by then the page is as new as it.
  const scroller = useRef<HTMLDivElement>(null)
  const convex = useConvex()
  const device = useDevice()
  const reload = async () => {
    if (device && mine) await convex.query(api.posts.list, { device, username: mine.username, limit: 1 })
  }

  // ESC closes SETTINGS, as it does opened from the menu (MenuPanel), once
  // it's back from any page of it.
  useEffect(() => {
    if (!settings) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setSettings(false)
    }
    document.addEventListener("keydown", onKey)
    return () => document.removeEventListener("keydown", onKey)
  }, [settings, setSettings])

  return (
    <main className="flex h-dvh flex-col bg-white text-black dark:bg-neutral-950 dark:text-white">
      <header className="mx-6 grid h-[60px] shrink-0 grid-cols-[1fr_auto_1fr] items-center border-b border-black/10 sm:mx-8 sm:h-[72px] dark:border-white/10">
        <div className="flex items-center">
          {/* On a phone, the bar along the bottom (PhoneNav) is the way
              between sections instead, and this is SETTINGS, which the menu
              has on a wider screen. */}
          <div className="hidden sm:block">
            <MenuPanel />
          </div>
          <button
            type="button"
            onClick={() => setSettings(true)}
            aria-label="Settings"
            aria-haspopup="dialog"
            className="-ml-3.5 flex h-11 w-11 items-center justify-center sm:hidden"
          >
            <GearIcon className="h-[22px] w-[22px]" />
          </button>
        </div>
        <h1 className="text-center text-sm tracking-[0.2em] sm:text-xs">PROFILE</h1>
        <div className="flex items-center justify-end">
          {/* As far from the edge as every other page's: this header's line
              stops short of it, so the header does too. */}
          <NotificationBell className="-mr-3.5 sm:mr-3" />
          {mine && (
            <div className="hidden sm:block">
              <HeaderActionButton label="NEW POST" onClick={() => setPosting({ first: "OUTFITS" })}>
                <PlusIcon />
              </HeaderActionButton>
            </div>
          )}
        </div>
      </header>

      <PullToReload scroller={scroller} onReload={reload} className={`no-scrollbar flex-1 overflow-y-auto ${clearsPhoneNav}`}>
        {mine === undefined ? (
          <LoadingProfile />
        ) : mine ? (
          <ProfileView username={mine.username} posting={posting} onPosting={setPosting} />
        ) : (
          <MakeProfile />
        )}
      </PullToReload>

      <PhoneNav current="profile" add={mine ? { label: "NEW POST", onClick: () => setPosting({ first: "OUTFITS" }) } : undefined} />
      <SettingsModal of="profile" isOpen={settings} onClose={() => setSettings(false)} />
    </main>
  )
}

// No profile yet. Making one takes an account, while signing in is on
// (convex/profiles.ts), so that comes first.
function MakeProfile() {
  const router = useRouter()
  const account = useDeviceQuery(api.accounts.accountFor)
  const [started, setStarted] = useState(false)
  const signedIn = SERVICES.length === 0 || !!account

  function done() {
    // Back to what it was made for: someone to follow, or the feed.
    const next = backPath(afterProfile.get())
    afterProfile.set(null)
    if (next && next !== "/profile") router.push(next)
  }

  if (account === undefined) return <LoadingProfile />
  return (
    <div className="animate-fade-in mx-auto flex w-full max-w-[440px] flex-col gap-6 px-6 pt-7 sm:pt-12">
      {started && signedIn ? (
        <ProfileForm profile={null} onDone={done} />
      ) : (
        <>
          <div className="flex flex-col gap-3">
            <h2 className="text-[17px] leading-snug tracking-[0.12em]">Make a profile</h2>
            <p className={`${note} text-[14px]`}>
              Share selected pieces and outfits with approved followers. The rest of your wardrobe stays private.
            </p>
          </div>
          {signedIn ? (
            <button type="button" onClick={() => setStarted(true)} className={doneButton}>
              START
            </button>
          ) : (
            <div className="flex flex-col gap-3">
              <SignInButtons className={doneButton} returnTo="/profile" />
              <p className={note}>Sign in to create your profile.</p>
            </div>
          )}
        </>
      )}
    </div>
  )
}
