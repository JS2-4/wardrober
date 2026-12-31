// @vitest-environment node
// Where signing in comes back to (scripts/sign-in-address.mjs): one line of
// Convex Auth's, changed for the live database alone, and only once Google and
// the site are ready for it.
import { copyFileSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs"
import os from "node:os"
import path from "node:path"
import { afterEach, expect, test, vi } from "vitest"
import { SITE } from "../app/site"
import * as signIn from "../scripts/sign-in-address.mjs"
import { LIVE } from "../scripts/live.mjs"

afterEach(() => {
  vi.unstubAllEnvs()
})

/** The library's file, in a folder of its own, with what it takes from beside it. */
function library() {
  const folder = mkdtempSync(path.join(os.tmpdir(), "library-"))
  const file = path.join(folder, "dbHelpers.mjs")
  copyFileSync(signIn.LIBRARY, file)
  // This Mac's may have been changed already, by going live.
  signIn.returnToSite(false, file)
  const constants = path.resolve(path.dirname(signIn.LIBRARY), "constants.js")
  const own = readFileSync(file, "utf8").replaceAll(/from "\.\/constants\.js"/g, `from ${JSON.stringify(constants)}`)
  writeFileSync(file, own)
  return file
}
const load = async (file: string) => (await import(/* @vite-ignore */ `${file}?${Math.random()}`)) as { insertAuthorizationRequest: (ctx: unknown, fields: object) => Promise<{ callbackUrl: string }> }

/** What Google's told, and what's kept to finish with, which it has to match. */
async function comesBackTo(file: string, convex: string) {
  vi.stubEnv("CONVEX_SITE_URL", `https://${convex}.convex.site/oauth/google`)
  const kept: { callbackUrl: string }[] = []
  const { callbackUrl } = await (await load(file)).insertAuthorizationRequest({ db: { insert: async (_: string, row: never) => void kept.push(row) } }, {})
  expect(kept[0].callbackUrl).toBe(callbackUrl)
  return callbackUrl
}

test("it's the same address as the site's", () => expect(signIn.SITE).toBe(SITE))

test("the live database's comes back to the site, any other's as ever, and it can be put back", async () => {
  const file = library()
  const before = readFileSync(file, "utf8")
  expect(await comesBackTo(file, LIVE)).toBe(`https://${LIVE}.convex.site/oauth/google/callback`)
  expect(signIn.returnToSite(true, file)).toBe(true)
  expect(await comesBackTo(file, LIVE)).toBe(signIn.RETURNS_TO)
  expect(await comesBackTo(file, "happy-animal-123")).toBe("https://happy-animal-123.convex.site/oauth/google/callback")
  // Again is no different.
  const after = readFileSync(file, "utf8")
  expect(signIn.returnToSite(true, file)).toBe(true)
  expect(readFileSync(file, "utf8")).toBe(after)
  expect(signIn.returnToSite(false, file)).toBe(true)
  expect(readFileSync(file, "utf8")).toBe(before)
})

test("a library that's changed is left alone, and it says so", () => {
  const file = library()
  writeFileSync(file, "const somethingElse = 1")
  expect(signIn.returnToSite(true, file)).toBe(false)
  expect(readFileSync(file, "utf8")).toBe("const somethingElse = 1")
  expect(signIn.returnToSite(true, `${file}.gone`)).toBe(false)
})

test("nothing goes live till the site and Google are both ready", async () => {
  const asked: string[] = []
  const world = ({ site = 400, google = "https://accounts.google.com/v3/signin/identifier?x=1", convex = true } = {}) =>
    (async (address: string | URL, init?: RequestInit) => {
      const at = String(address)
      asked.push(`${init?.method ?? "GET"} ${at}`)
      if (at.startsWith(SITE)) return new Response(site === 400 ? "This sign-in link is invalid. Return to the app and try signing in again." : "Not found", { status: site })
      if (at.includes("convex.cloud")) return convex ? Response.json({ status: "success", value: { redirect: `https://accounts.google.com/o/oauth2/v2/auth?client_id=c&redirect_uri=${encodeURIComponent("https://x.convex.site/oauth/google/callback")}&state=s` } }) : Response.json({ status: "error" })
      return new Response("", { status: 302, headers: { Location: google } })
    }) as typeof fetch
  expect(await signIn.whyNot(world())).toBeNull()
  expect(asked[0]).toBe(`GET ${signIn.RETURNS_TO}`)
  expect(new URL(asked[2].slice(4)).searchParams.get("redirect_uri")).toBe(signIn.RETURNS_TO)
  expect(await signIn.whyNot(world({ site: 404 }))).toContain("Push origin")
  expect(await signIn.whyNot(world({ google: "https://accounts.google.com/signin/oauth/error?authError=abc" }))).toContain(signIn.RETURNS_TO)
  expect(await signIn.whyNot(world({ convex: false }))).toContain("Try again")
  expect(await signIn.whyNot(async () => Promise.reject(new Error("no line")))).toContain("Push origin")
})
