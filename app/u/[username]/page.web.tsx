"use client"

import { useEffect } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { api } from "@/convex/_generated/api"
import { useDeviceQuery } from "@/contexts/device"
import { ChevronLeftIcon } from "@/components/icons"
import { clearsPhoneNav, PhoneNav } from "@/components/PhoneNav"
import { usePosting } from "../../profile/postAsked"
import { ProfileView } from "../../profile/ProfileView"
import { useWhich } from "../../address"

// Someone's profile, from its link (SHARE PROFILE) or a list of people. For
// someone with a profile of their own it's a page of the app like any other;
// anyone else gets the way in that a shared outfit's page has
// (app/look/[token]/page.web.tsx). Your own is /profile.
export default function SomeonesProfilePage() {
  const username = useWhich("username").toLowerCase()
  const router = useRouter()
  const profile = useDeviceQuery(api.profiles.view, { username })
  const you = profile?.you === true
  const member = profile ? profile.canFollow : undefined
  const [posting, setPosting] = usePosting()

  useEffect(() => {
    // At the same post, from the link to one of your own.
    if (you) router.replace(`/profile${window.location.hash}`)
  }, [you, router])

  return (
    <main className="flex h-dvh flex-col bg-white text-black dark:bg-neutral-950 dark:text-white">
      <header className="mx-6 grid h-[60px] shrink-0 grid-cols-[1fr_auto_1fr] items-center gap-3 sm:mx-8 sm:h-[72px]">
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
              data-back
              aria-label="Back"
              className="-ml-3.5 flex h-11 w-11 items-center justify-center"
            >
              <ChevronLeftIcon className="h-6 w-6" />
            </button>
          )}
        </div>
        <h1 className="text-center text-sm tracking-[0.2em] sm:text-xs">PROFILE</h1>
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
        {!you && <ProfileView key={username} username={username} posting={member ? posting : null} onPosting={setPosting} />}
      </div>
      {/* Other people are the feed's; PROFILE is your own. */}
      {member && <PhoneNav current="feed" add={{ label: "NEW POST", onClick: () => setPosting({ first: "OUTFITS" }) }} />}
    </main>
  )
}
