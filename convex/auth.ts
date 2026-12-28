import { setupConvexAuth } from "@convex-dev/auth/server"
import { setupGoogle } from "@convex-dev/auth/methods/google/server"
import { setupApple } from "@convex-dev/auth/methods/apple/server"
import { components, internal } from "./_generated/api"
import { SITE_ORIGINS } from "./signInServices"

// Signing in with Google or Apple, by Convex Auth: it sends you to them,
// checks what they send back, and keeps the session. There's no password
// here, to choose, store or leak. What an account is to a closet is in
// convex/accounts.ts.

const DAY = 24 * 60 * 60

const auth = setupConvexAuth({
  component: components.auth,
  // An hour, the most there is, between a signed-in browser's check-ins:
  // each is a call to Convex. Signing out elsewhere doesn't wait for one; an
  // open page hears at once.
  accessTokenTtlSeconds: 60 * 60,
  // Signed in for a year, or until 90 days without opening the app.
  refreshInactivityTimeoutSeconds: 90 * DAY,
  sessionMaxLifetimeSeconds: 365 * DAY,
})

export const { signOut, refreshSession, isAuthenticated } = auth

export const { startSignInWithGoogle, completeSignInWithGoogle } = setupGoogle(auth, {
  component: components.authGoogle,
  allowedRedirectOrigins: SITE_ORIGINS,
}).attachUserCallbacks({ createUser: internal.accounts.createGoogleUser })

export const { startSignInWithApple, completeSignInWithApple } = setupApple(auth, {
  component: components.authApple,
  allowedRedirectOrigins: SITE_ORIGINS,
}).attachUserCallbacks({ createUser: internal.accounts.createAppleUser })
