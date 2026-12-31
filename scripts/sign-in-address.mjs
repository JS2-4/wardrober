// Where Google sends people back to, once they've signed in. It tells them
// they're going on to that address, and Convex Auth only knows Convex's, a
// name nobody's heard of (happy-animal-123.convex.site): calling itself
// something else is part of a paid plan of Convex's, for having it answer at an
// address of one's own. Nothing here needs it to. The site passes the end of
// signing in on (signInReturns in app/site.ts), so all that's wanted is for
// Google to be told of the site instead, which is one line of Convex Auth's.
//
// It's changed as the server goes live (scripts/golive.mjs), in this Mac's
// copy of the library, and for the live database alone: the one this Mac
// tests on has its own way back. Not a copy of the library's part for Google,
// kept here: which account's whose is in there, and it stays as it is.
//
// Once it's live, a sign-in that Google or the site isn't ready for goes
// nowhere. So both are asked first, and nothing goes live till they are.
//
//   npm run golive -- --convex-sign-in    goes live with it as it was

import { existsSync, readFileSync, writeFileSync } from "node:fs"
import path from "node:path"
import { LIVE, LIVE_URL } from "./live.mjs"

// As app/site.ts has it.
export const SITE = "https://wardrober.app"
export const RETURNS_TO = `${SITE}/oauth/google/callback`

export const LIBRARY = path.join("node_modules", "@convex-dev", "auth", "dist", "lib", "oauth", "dbHelpers.js")
const THEIRS = "const siteUrl = process.env.CONVEX_SITE_URL;"
const OURS = `const siteUrl = process.env.CONVEX_SITE_URL?.replace("https://${LIVE}.convex.site/", "${SITE}/"); // scripts/sign-in-address.mjs`

/** Has it be the site, or Convex's own again. False if the library isn't as it was, and it's left alone. */
export function returnToSite(yes, file = LIBRARY) {
  if (!existsSync(file)) return false
  const code = readFileSync(file, "utf8")
  const [from, to] = yes ? [THEIRS, OURS] : [OURS, THEIRS]
  if (code.includes(to)) return true
  if (code.split(from).length !== 2) return false
  writeFileSync(file, code.replace(from, () => to))
  return true
}

/** Why it can't be the site yet, or null if it can. */
export async function whyNot(ask = fetch) {
  // The site, passing on something that isn't a sign-in: Convex says so.
  const passed = await ask(RETURNS_TO, { redirect: "manual" }).then(async (reply) => reply.status === 400 && (await reply.text()).includes("sign-in link"), () => false)
  if (!passed) return `${SITE} isn't passing sign-ins on yet. Press Push origin, wait for Vercel to finish, and run this again.`
  // Google, asked as the app would, with the new way back.
  const begun = await ask(`${LIVE_URL}/api/mutation`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ path: "auth:startSignInWithGoogle", args: { redirectTo: `${SITE}/` }, format: "json" }),
  }).then((reply) => reply.json(), () => null)
  if (!begun?.value?.redirect) return "Convex didn't say how signing in starts, so it couldn't be checked with Google. Try again."
  const address = new URL(begun.value.redirect)
  address.searchParams.set("redirect_uri", RETURNS_TO)
  const said = await ask(address, { redirect: "manual" }).then(async (reply) => `${reply.headers.get("location") ?? ""} ${await reply.text()}`, () => null)
  if (said === null) return "Google didn't answer, so signing in couldn't be checked. Try again."
  if (/oauth\/error|redirect_uri_mismatch/.test(said)) {
    return `Google doesn't know the way back yet. In Google Cloud, under Clients, add this to the authorized redirect URIs, then give it a few minutes:\n  ${RETURNS_TO}`
  }
  return null
}
