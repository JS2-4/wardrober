// Which services can sign you in: ACCOUNT in SETTINGS and LOG IN offer
// the ones that are on. Each is off until its keys are on the Convex
// deployment (README, "Sign-in"); then it's turned on here. While one's off,
// nothing asks for its keys and nothing in the app mentions it.
//
// Both the server (convex/convex.config.ts) and the pages (contexts/account.ts)
// read this, so it holds nothing secret and imports nothing.
export type Service = "google" | "apple"

export const SIGN_IN: Record<Service, boolean> = {
  google: true,
  // Needs a paid Apple Developer membership.
  apple: false,
}

export const SERVICE_NAMES: Record<Service, string> = { google: "Google", apple: "Apple" }

// The only addresses a sign-in can come back to: the site, where it was before
// (app/site.ts), which iPhone apps from then still come back to, and the copy
// that `npm run dev` runs. Anywhere else is turned away, so a made-up link
// can't send someone's sign-in to another site.
export const SITE_ORIGINS = ["https://wardrober.app", "https://wardrober-navy.vercel.app", "http://localhost:3000"]
