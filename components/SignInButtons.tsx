"use client"

import { useState } from "react"
import { afterSignIn, SERVICES, serviceName, useSignIn } from "@/contexts/account"
import { SERVICE_NAMES, type Service } from "@/convex/signInServices"
import { OpenOutside } from "./OpenOutside"
import { useInAppBrowser } from "./inAppBrowser"

// CONTINUE WITH GOOGLE and the like, one for each service that's on
// (convex/signInServices.ts); nothing while none is. In SETTINGS → ACCOUNT
// and in LOG IN (components/DemoModePrompt.tsx), and to make a profile
// (app/profile/page.tsx), which `returnTo` comes back to: signing in itself
// always comes back to the front page.
//
// Inside Instagram and the like it's the way out instead
// (components/OpenOutside.tsx): Google refuses to sign anyone in there.
export function SignInButtons({ className, returnTo }: { className: string; returnTo?: string }) {
  const signIn = useSignIn()
  const inApp = useInAppBrowser()
  const [going, setGoing] = useState<Service | null>(null)
  const [failed, setFailed] = useState(false)
  if (SERVICES.length === 0) return null
  if (inApp) {
    return (
      <div className="flex flex-col gap-3">
        <p className="sentence text-black/60 dark:text-white/60">
          {SERVICE_NAMES[SERVICES[0]]} doesn&apos;t allow signing in inside {inApp.app ?? "another app"}. Open Wardrober in your browser to sign in.
        </p>
        <OpenOutside className={className} />
      </div>
    )
  }

  async function go(service: Service) {
    setGoing(service)
    setFailed(false)
    afterSignIn.set(returnTo ?? null)
    try {
      // On its way to them: the button stays as it is until the page goes.
      if (!(await signIn(service))) setGoing(null)
    } catch (error) {
      console.error("Couldn't start signing in:", error)
      setGoing(null)
      setFailed(true)
    }
  }

  return (
    <div className="flex flex-col gap-2">
      {SERVICES.map((service) => (
        <button key={service} type="button" disabled={going !== null} onClick={() => go(service)} className={className}>
          {going === service ? "OPENING…" : `CONTINUE WITH ${serviceName(service)}`}
        </button>
      ))}
      {failed && (
        <p role="alert" className="sentence text-red-500">
          Couldn&apos;t start signing in. Try again.
        </p>
      )}
    </div>
  )
}
