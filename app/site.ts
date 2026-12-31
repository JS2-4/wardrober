// Where the website is. Imported by next.config.ts and the pages, so it holds
// nothing else and imports nothing. The same two are written in
// convex/signInServices.ts and public/move.html, which can't import it
// (tests/move.test.ts holds them together).
export const SITE = "https://wardrober.app"

/**
 * Where it was, till December 2026. What anyone opens there goes on to the
 * same page here (next.config.ts), by way of public/move.html, which brings
 * the closet that browser had. It has to stay on the project in Vercel, and
 * not be redirected from there: that page could then never be opened on it,
 * and a closet nobody had signed in to would be left behind.
 */
export const OLD_SITE = "https://wardrober-navy.vercel.app"

/** What the old address still has itself: that page, the end of an older iPhone app's signing in, and what a page still open there loads. */
const STAYS = "(?!_next/|bg-removal/|.*\\.(?:html|png|svg|ico|jpg|mp4|webp|webmanifest)$)"

export const redirects = [
  {
    source: `/:path(${STAYS}.*)`,
    has: [{ type: "host" as const, value: new URL(OLD_SITE).hostname }],
    destination: `${SITE}/move.html?to=/:path`,
    permanent: false,
  },
  // With www it'd be a site of its own to a browser, with a closet of its own.
  {
    source: "/:path*",
    has: [{ type: "host" as const, value: `www.${new URL(SITE).hostname}` }],
    destination: `${SITE}/:path*`,
    permanent: true,
  },
]

/**
 * Where Google and Apple send people back to, passed on to Convex, which
 * finishes signing them in (convex/convex.config.ts). They say who's asking by
 * that address: "to continue to wardrober.app", rather than the name of a
 * Convex deployment. It's only used once Convex has been told it's at this
 * site (README, "Sign-in"); till then they go back to Convex themselves.
 */
export const signInReturns = (convexUrl: string) => [
  {
    source: "/oauth/:service(google|apple)/callback",
    destination: `${convexUrl.replace(/\.convex\.cloud$/, ".convex.site")}/oauth/:service/callback`,
  },
]
