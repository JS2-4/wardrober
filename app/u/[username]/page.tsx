"use client"

import { useEffect } from "react"
import Link from "next/link"
import { useParams, useRouter } from "next/navigation"
import { api } from "@/convex/_generated/api"
import { useDeviceQuery } from "@/contexts/device"
import { ChevronLeftIcon, LockIcon } from "@/components/icons"
import { clearsPhoneNav, PhoneNav } from "@/components/PhoneNav"
import { ProfileView } from "../../profile/ProfileView"

// Someone's profile, from its link (SHARE PROFILE) or a list of people. For
// someone with a profile of their own it's a page of the app like any other;
// anyone else gets the way in that a shared outfit's page has
// (app/look/[token]/page.tsx). Your own is /profile.
export default function SomeonesProfilePage() {
  const params = useParams<{ username: string }>()
  const username = decodeURIComponent(params.username).toLowerCase()
  const router = useRouter()
  const profile = useDeviceQuery(api.profiles.view, { username })
  const you = profile?.you === true
  const member = profile ? profile.canFollow : undefined

  useEffect(() => {
    if (you) router.replace("/profile")
  }, [you, router])

  return (
    <main className="flex h-dvh flex-col bg-white text-black dark:bg-neutral-950 dark:text-white">
      <header className="grid h-[60px] shrink-0 grid-cols-[1fr_auto_1fr] items-center gap-3 px-5 sm:h-[72px] sm:px-8">
        <div className="flex items-center">
          {member === false || profile === null ? (
            <Link href="/" className="text-[10px] tracking-[0.2em] sm:text-xs sm:tracking-[0.3em]">
              WARDROBER
            </Link>
          ) : (
            <button
              type="button"
              // Opened by its link, there's nothing to go back to.
              onClick={() => (window.history.length > 1 ? router.back() : router.push("/profile"))}
              aria-label="Back"
              className="-ml-2.5 flex h-11 w-11 items-center justify-center"
            >
              <ChevronLeftIcon className="h-6 w-6" />
            </button>
          )}
        </div>
        <h1 className="flex min-w-0 items-center justify-center gap-1.5">
          {profile?.isPrivate && <LockIcon className="h-4 w-4 shrink-0" />}
          <span className="truncate text-[17px] font-medium">{profile?.username ?? ""}</span>
          {profile?.isPrivate && <span className="sr-only">(private)</span>}
        </h1>
        <div className="flex items-center justify-end">
          {member === false && (
            <Link
              href="/"
              className="flex h-9 items-center justify-center rounded-full bg-black px-4 text-[10px] tracking-[0.16em] whitespace-nowrap text-white transition-opacity hover:opacity-85 dark:bg-white dark:text-black"
            >
              TRY IT
            </Link>
          )}
        </div>
      </header>

      <div className={`no-scrollbar flex-1 overflow-y-auto ${member ? clearsPhoneNav : "pb-14"}`}>
        {!you && <ProfileView key={username} username={username} />}
      </div>
      {member && <PhoneNav current="profile" />}
    </main>
  )
}
