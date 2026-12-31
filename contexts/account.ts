"use client"

import { useCallback } from "react"
import { useConvex, useConvexAuth, useQuery } from "convex/react"
import { useAuthActions } from "@convex-dev/auth/react"
import { useSignInWithGoogle } from "@convex-dev/auth/methods/google/react"
import { useSignInWithApple } from "@convex-dev/auth/methods/apple/react"
import { api } from "@/convex/_generated/api"
import { SERVICE_NAMES, SIGN_IN, type Service } from "@/convex/signInServices"
import { IPHONE_APP } from "@/app/address"
import { signInOverTheApp } from "./iphoneSignIn"
import { dropKeyChange, finishKeyChange, forgetDevice, startKeyChange, switchDevice, useDevice } from "./device"

// Signing in with Google or Apple. Being signed in means this browser can ask
// for the key of the account's closet (convex/accounts.ts), and keeps it as it
// would a recovery code's; everything else goes by the key, as it always has.
// components/AccountSync.tsx is what does it, wherever the app opens.

/** The services that are on (convex/signInServices.ts), in the order offered. */
export const SERVICES = (Object.keys(SIGN_IN) as Service[]).filter((service) => SIGN_IN[service])

export const serviceName = (service: Service) => SERVICE_NAMES[service].toUpperCase()

// Things this browser remembers about signing in. None of them matter if it
// won't keep them.
function remember(store: () => Storage, key: string) {
  return {
    get(): string | null {
      try {
        return store().getItem(key)
      } catch {
        return null
      }
    },
    set(value: string | null) {
      try {
        if (value === null) store().removeItem(key)
        else store().setItem(key, value)
      } catch {}
    },
  }
}

/** Set while the closet here is the signed-in account's. */
export const onAccount = remember(() => localStorage, "wardroberAccount")
/** Set from pressing CONTINUE WITH … until it's come to something. */
export const signingIn = remember(() => sessionStorage, "signingIn")

// What happened, to say once the page has settled, across the reload that
// opening a closet takes.
export type Notice = "kept" | "opened" | "signedOut" | "deleted"
export const pendingNotice = remember(() => sessionStorage, "accountNotice")
/** The page signing in was for, to go to once it's done (SignInButtons' returnTo). */
export const afterSignIn = remember(() => sessionStorage, "afterSignIn")
/** Where to go back to once a profile's made, for something that took one (app/profile/NeedProfile.tsx). */
export const afterProfile = remember(() => sessionStorage, "afterProfile")

/**
 * For a browser with no closet now: the demo again, as a new one starts with,
 * and with its question (components/DemoModePrompt.tsx) or without.
 */
function startAfresh(askAboutDemo: boolean) {
  try {
    localStorage.removeItem("examplesGiven")
    localStorage.removeItem("firstLookHidden")
    if (askAboutDemo) sessionStorage.removeItem("demoModeAsked")
    else sessionStorage.setItem("demoModeAsked", "1")
  } catch {}
  forgetDevice()
}

// A full load of the front page, so nothing of the last closet carries over,
// as USE ANOTHER CODE does.
const reload = () => window.location.assign(window.location.origin)

/** Opens the account's closet in this browser. */
export function openAccountCloset(key: string) {
  switchDevice(key)
  dropKeyChange()
  onAccount.set("1")
  pendingNotice.set("opened" satisfies Notice)
  reload()
}

/**
 * The closet this browser had at the old address (app/site.ts), when it was
 * brought where there was another already (public/move.html).
 */
export const brought = remember(() => localStorage, "wardroberBrought")

/** Opens it, by way of the old address, which can let go of it now. */
export function openBroughtCloset(key: string) {
  switchDevice(key)
  dropKeyChange()
  onAccount.set(null)
  brought.set(null)
  const page = new URL("/move.html#opened", window.location.origin)
  window.location.assign(page)
}

/** The closet's code was changed somewhere else, and this browser signed out. */
export function closeStaleCloset() {
  onAccount.set(null)
  // The notice offers signing in again, so DEMO MODE doesn't ask as well.
  startAfresh(false)
  pendingNotice.set("signedOut" satisfies Notice)
  reload()
}

/** The account signed in here: undefined while finding out, null for none. */
export function useAccount() {
  const { isLoading, isAuthenticated } = useConvexAuth()
  const me = useQuery(api.accounts.me, isAuthenticated ? {} : "skip")
  if (isLoading) return undefined
  return isAuthenticated ? me : null
}

/**
 * CONTINUE WITH …: off to Google or Apple, and back to the front page. false
 * if it's come to nothing, and they're still here.
 */
export function useSignIn() {
  const google = useSignInWithGoogle(api.auth)
  const apple = useSignInWithApple(api.auth)
  return useCallback(
    async (service: Service): Promise<boolean> => {
      signingIn.set("1")
      const { signIn } = service === "google" ? google : apple
      if (IPHONE_APP) {
        try {
          const done = await signInOverTheApp(signIn)
          // From the front page, as the site comes back to.
          if (done) reload()
          else signingIn.set(null)
          return done
        } catch (error) {
          signingIn.set(null)
          throw error
        }
      }
      const result = await signIn({ redirectTo: `${window.location.origin}/` })
      if (result.status !== "error") return true
      signingIn.set(null)
      throw result.userError.cause ?? new Error("Couldn't start signing in")
    },
    [google, apple]
  )
}

/** Signs out, keeping the closet that's here, whoever's it is. */
export function useEndSession() {
  const { signOut } = useAuthActions()
  return useCallback(async () => {
    onAccount.set(null)
    await signOut()
  }, [signOut])
}

/** SIGN OUT: this browser lets the closet go, and starts afresh. */
export function useSignOut() {
  const endSession = useEndSession()
  return useCallback(async () => {
    await endSession()
    startAfresh(true)
    reload()
  }, [endSession])
}

/**
 * DELETE MY CLOSET (convex/closet.ts): all of it, and its account with it.
 * This browser forgets its key and starts again with the demo.
 */
export function useDeleteCloset() {
  const convex = useConvex()
  const device = useDevice()
  const { signOut } = useAuthActions()
  return useCallback(async () => {
    if (!device) throw new Error("This page is still starting up. Try again in a moment.")
    // First, or the account going would look like its code being changed on
    // another device (components/AccountSync.tsx).
    const was = onAccount.get()
    onAccount.set(null)
    try {
      await convex.mutation(api.closet.remove, { device })
    } catch (error) {
      onAccount.set(was)
      throw error
    }
    // The session's ended already, with the account.
    await signOut().catch(() => {})
    startAfresh(true)
    pendingNotice.set("deleted" satisfies Notice)
    reload()
  }, [convex, device, signOut])
}

/** NEW RECOVERY CODE (convex/accounts.ts changeKey): the closet's new key. */
export function useChangeKey() {
  const convex = useConvex()
  const device = useDevice()
  return useCallback(async () => {
    if (!device) throw new Error("This page is still starting up. Try again in a moment.")
    const to = startKeyChange()
    await convex.mutation(api.accounts.changeKey, { device, to })
    finishKeyChange(to)
  }, [convex, device])
}
