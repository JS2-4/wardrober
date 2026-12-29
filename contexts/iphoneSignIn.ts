import type { useSignInWithGoogle } from "@convex-dev/auth/methods/google/react"
import { siteOrigin } from "@/app/address"

// Signing in, in the iPhone app (app/address.ts). Google won't in an app's
// own page, only in a real browser, so it opens in Safari's, over the app.
// That ends on the site's /back-to-app.html, which hands the app the code it
// was given, and the app finishes from there.
//
// The code's no use to anyone who gets hold of it on the way: it only works
// with what the app was told, and kept, when it began (convex/auth.ts).

type SignIn = ReturnType<typeof useSignInWithGoogle>["signIn"]

/** The sign-in, up to being signed in. false if it was closed, or turned down, before then. */
export async function signInOverTheApp(signIn: SignIn): Promise<boolean> {
  const begun = await staying(() => signIn({ redirectTo: `${siteOrigin()}/back-to-app.html` }))
  if (begun.status === "error") throw begun.userError.cause ?? new Error("Couldn't start signing in")
  const back = await backFrom(begun.redirect)
  const code = back?.get("code")
  if (!code) {
    if (back && back.get("error") !== "access_denied") throw new Error(`Signing in failed: ${back.get("error")}`)
    return false
  }
  const done = await signIn({ code })
  if (done.status === "error") throw new Error(`Signing in failed: ${done.userError.error}`)
  return true
}

/**
 * Convex Auth goes to Google itself, unless it's in an app of React Native's:
 * then it gives back the address to go to, which is what's wanted here. It
 * goes by this, and only looks while it's starting.
 */
async function staying<T>(start: () => Promise<T>): Promise<T> {
  Object.defineProperty(navigator, "product", { value: "ReactNative", configurable: true })
  try {
    return await start()
  } finally {
    delete (navigator as { product?: string }).product
  }
}

/** Opens a page over the app, and what it comes back with, or null if it's closed first. */
async function backFrom(address: URL): Promise<URLSearchParams | null> {
  const [{ App }, { Browser }] = await Promise.all([import("@capacitor/app"), import("@capacitor/browser")])
  let finish: (said: URLSearchParams | null) => void = () => {}
  const finished = new Promise<URLSearchParams | null>((resolve) => (finish = resolve))
  const listening = await Promise.all([
    App.addListener("appUrlOpen", ({ url }) => finish(new URL(url).searchParams)),
    Browser.addListener("browserFinished", () => finish(null)),
  ])
  try {
    await Browser.open({ url: address.toString() })
    return await finished
  } finally {
    for (const listener of listening) void listener.remove()
    // It's closed already, if that's what ended it.
    Browser.close().catch(() => {})
  }
}
