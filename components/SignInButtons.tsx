"use client"

import { useState } from "react"
import { afterSignIn, SERVICES, serviceName, useSignIn } from "@/contexts/account"
import type { Service } from "@/convex/signInServices"

// CONTINUE WITH GOOGLE and the like, one for each service that's on
// (convex/signInServices.ts); nothing while none is. In SETTINGS → ACCOUNT
// and in LOG BACK IN (components/DemoModePrompt.tsx), and to make a profile
// (app/profile/page.tsx), which `returnTo` comes back to: signing in itself
// always comes back to the front page.
export function SignInButtons({ className, returnTo }: { className: string; returnTo?: string }) {
  const signIn = useSignIn()
  const [going, setGoing] = useState<Service | null>(null)
  const [failed, setFailed] = useState(false)
  if (SERVICES.length === 0) return null

  async function go(service: Service) {
    setGoing(service)
    setFailed(false)
    afterSignIn.set(returnTo ?? null)
    try {
      // On its way to them: the button stays as it is until the page goes.
      await signIn(service)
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
        <p role="alert" className="text-[10px] tracking-widest text-red-500">
          COULDN&apos;T START SIGNING IN. TRY AGAIN
        </p>
      )}
    </div>
  )
}
