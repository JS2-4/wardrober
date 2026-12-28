"use client"

import { useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import { api } from "@/convex/_generated/api"
import { followNext, SERVICES } from "@/contexts/account"
import { useDeviceQuery } from "@/contexts/device"
import { HeaderActionButton, PlusIcon } from "@/components/HeaderActionButton"
import { LockIcon, MenuIcon } from "@/components/icons"
import { MenuPanel } from "@/components/MenuPanel"
import { clearsPhoneNav, PhoneNav } from "@/components/PhoneNav"
import { SettingsModal } from "@/components/SettingsModal"
import { SignInButtons } from "@/components/SignInButtons"
import { profileHref } from "./People"
import { note, doneButton } from "./parts"
import { ProfileForm } from "./ProfileForm"
import { LoadingProfile, ProfileView } from "./ProfileView"

// PROFILE: yours, or the way to make one. On a phone it's also where SETTINGS
// is, from the menu at the top.
export default function ProfilePage() {
  const mine = useDeviceQuery(api.profiles.mine)
  const [posting, setPosting] = useState(false)
  const [settings, setSettings] = useState(false)

  // ESC closes SETTINGS, as it does opened from the menu (MenuPanel).
  useEffect(() => {
    if (!settings) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setSettings(false)
    }
    document.addEventListener("keydown", onKey)
    return () => document.removeEventListener("keydown", onKey)
  }, [settings])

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
        <h1 className="flex min-w-0 items-center justify-center gap-1.5">
          {mine ? (
            <>
              {mine.isPrivate && <LockIcon className="h-4 w-4 shrink-0" />}
              <span className="truncate text-[17px] font-medium">{mine.username}</span>
              {mine.isPrivate && <span className="sr-only">(private)</span>}
            </>
          ) : (
            <span className="text-sm tracking-[0.2em] sm:text-xs">PROFILE</span>
          )}
        </h1>
        <div className="flex items-center justify-end">
          <button
            type="button"
            onClick={() => setSettings(true)}
            aria-label="Settings"
            aria-haspopup="dialog"
            className="-mr-2.5 flex h-11 w-11 items-center justify-center sm:hidden"
          >
            <MenuIcon className="h-6 w-6" />
          </button>
          {mine && (
            <div className="hidden sm:block">
              <HeaderActionButton label="NEW POST" onClick={() => setPosting(true)}>
                <PlusIcon />
              </HeaderActionButton>
            </div>
          )}
        </div>
      </header>

      <div className={`no-scrollbar flex-1 overflow-y-auto ${clearsPhoneNav}`}>
        {mine === undefined ? (
          <LoadingProfile />
        ) : mine ? (
          <ProfileView username={mine.username} posting={posting} onPosting={setPosting} />
        ) : (
          <MakeProfile />
        )}
      </div>

      <PhoneNav current="profile" add={mine ? { label: "NEW POST", onClick: () => setPosting(true) } : undefined} />
      <SettingsModal isOpen={settings} onClose={() => setSettings(false)} />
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
    // Back to whoever they were about to follow.
    const next = followNext.get()
    followNext.set(null)
    if (next) router.push(profileHref(next))
  }

  if (account === undefined) return <LoadingProfile />
  return (
    <div className="animate-fade-in mx-auto flex w-full max-w-[440px] flex-col gap-6 px-5 pt-6 sm:pt-12">
      {started && signedIn ? (
        <ProfileForm profile={null} onDone={done} />
      ) : (
        <>
          <div className="flex flex-col gap-3">
            <h2 className="text-[22px] leading-tight tracking-wide">Make a profile</h2>
            <p className={note}>
              POST THE PIECES AND OUTFITS YOU WANT SEEN, AND FOLLOW PEOPLE YOU KNOW. IT STARTS PRIVATE: ONLY FOLLOWERS YOU APPROVE SEE YOUR
              POSTS, AND NOTHING ELSE IN YOUR CLOSET IS ON IT.
            </p>
          </div>
          {signedIn ? (
            <button type="button" onClick={() => setStarted(true)} className={doneButton}>
              START
            </button>
          ) : (
            <div className="flex flex-col gap-3">
              <SignInButtons className={doneButton} returnTo="/profile" />
              <p className={note}>A PROFILE TAKES SIGNING IN, SO NOBODY CAN MAKE HUNDREDS. YOUR NAME, PHOTO AND ADDRESS THERE AREN&apos;T PUT ON IT.</p>
            </div>
          )}
        </>
      )}
    </div>
  )
}
