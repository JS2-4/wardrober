// @vitest-environment node
// The site's move to wardrober.app (app/site.ts): what's opened at the old
// address goes on to the same page, by way of public/move.html, which has the
// browser hand over the closet it kept there. The page's own script is run
// here, at both addresses, with what a browser would keep for each.
import { readFileSync } from "node:fs"
// @ts-expect-error What Next.js reads its rules with, which comes without types.
import { pathToRegexp } from "next/dist/compiled/path-to-regexp"
import { beforeEach, describe, expect, test, vi } from "vitest"
import { OLD_SITE, redirects, signInReturns, SITE } from "../app/site"
import { SITE_ORIGINS } from "../convex/signInServices"

const page = readFileSync("public/move.html", "utf8")
const script = /<script>([\s\S]*?)<\/script>/.exec(page)![1]
const [MINE, OTHER] = ["A".repeat(25), "B".repeat(25)]
const KEY = "wardroberDevice"

/** What a browser keeps for one address, as it is to a page: its names are its own. */
function storage(): Storage & Record<string, string> {
  const methods = {
    getItem: (name: string) => (Object.hasOwn(kept, name) ? kept[name] : null),
    setItem: (name: string, value: string) => void (kept[name] = String(value)),
    removeItem: (name: string) => void delete kept[name],
    clear: () => Object.keys(kept).forEach((name) => delete kept[name]),
  }
  const kept = Object.create(methods) as Record<string, string>
  return kept as never
}
let local: Record<string, ReturnType<typeof storage>>
let tab: Record<string, ReturnType<typeof storage>>
let visited: string[]
beforeEach(() => {
  local = { [SITE]: storage(), [OLD_SITE]: storage() }
  tab = { [SITE]: storage(), [OLD_SITE]: storage() }
  visited = []
})

/** Opens the page, and wherever it goes from there, till it's somewhere else. */
async function open(address: string, meanwhile: (address: URL) => void = () => {}): Promise<string> {
  for (let at = new URL(address), hops = 0; ; hops++) {
    visited.push(at.href)
    if (at.pathname !== "/move.html" || at.origin === "null") return at.href
    if (hops > 8) throw new Error("It goes round and round")
    meanwhile(at)
    const next = await new Promise<string>((resolve) => {
      const location = { origin: at.origin, pathname: at.pathname, search: at.search, hash: at.hash, replace: resolve }
      const document = { documentElement: { classList: { add: () => {} } } }
      new Function("location", "history", "localStorage", "sessionStorage", "document", script)(location, { replaceState: () => {} }, local[at.origin], tab[at.origin], document)
    })
    at = new URL(next, at)
  }
}
const arrive = (path: string, meanwhile?: (address: URL) => void) => open(`${SITE}/move.html?to=${path}`, meanwhile)
const kept = (at: string) => Object.fromEntries(Object.entries(local[at]))

describe("where things are", () => {
  test("is written the same everywhere", () => {
    expect(SITE_ORIGINS).toEqual([SITE, OLD_SITE, "http://localhost:3000"])
    expect(script).toContain(`const NEW = "${SITE}"`)
    expect(script).toContain(`const OLD = "${OLD_SITE}"`)
    expect(page).toContain(`url=${SITE}/"`)
    // And what it says of a closet's key is still so.
    const device = readFileSync("contexts/device.ts", "utf8")
    expect(device).toContain(`const STORAGE_KEY = "${KEY}"`)
    expect(script).toContain(/const KEY_FORMAT = (.*)/.exec(device)![1])
    expect(readFileSync("contexts/account.ts", "utf8")).toContain('"wardroberBrought"')
  })

  test("the old address sends every page on, and keeps what it still needs", () => {
    const [old, www] = redirects
    const goes = (path: string) => pathToRegexp(old.source).test(path)
    for (const path of ["/", "/item/abc", "/u/jo.fits", "/look/x", "/outfits/new", "/privacy"]) expect(goes(path), path).toBe(true)
    for (const path of ["/move.html", "/back-to-app.html", "/_next/static/chunks/a.js", "/bg-removal/x", "/icon-512.png", "/manifest.webmanifest"]) expect(goes(path), path).toBe(false)
    expect(old.has).toEqual([{ type: "host", value: "wardrober-navy.vercel.app" }])
    expect(www.has).toEqual([{ type: "host", value: "www.wardrober.app" }])
  })
})

test("the end of signing in goes on to Convex, and nothing else does", () => {
  const [{ source, destination }] = signInReturns("https://happy-animal-123.convex.cloud")
  expect(destination).toBe("https://happy-animal-123.convex.site/oauth/:service/callback")
  const goes = (path: string) => pathToRegexp(source).test(path)
  for (const service of ["google", "apple"]) expect(goes(`/oauth/${service}/callback`)).toBe(true)
  for (const path of ["/oauth/google", "/oauth/other/callback", "/oauth/google/callback/x", "/api/x", "/"]) expect(goes(path), path).toBe(false)
  // Where the services are installed (convex/convex.config.ts).
  const installed = readFileSync("convex/convex.config.ts", "utf8")
  for (const service of ["google", "apple"]) expect(installed).toContain(`httpPrefix: "/oauth/${service}"`)
})

describe("a closet at the old address", () => {
  test("comes along, with being signed in and the settings, and leaves nothing behind", async () => {
    Object.assign(local[OLD_SITE], { [KEY]: MINE, darkMode: "true", wardroberAccount: "1", "__convexAuth token": "t".repeat(3000), photoBounds: "x".repeat(20) })
    expect(await arrive("/outfits/new&with=abc")).toBe(`${SITE}/outfits/new?with=abc`)
    expect(kept(SITE)).toEqual({ [KEY]: MINE, darkMode: "true", wardroberAccount: "1", "__convexAuth token": "t".repeat(3000), wardroberMoved: "1" })
    expect(kept(OLD_SITE)).toEqual({})
    expect(Object.keys(tab[SITE])).toEqual([])
    // The key's in none of the addresses on the way, as it is or as base64.
    for (const address of visited) for (const said of [MINE, btoa(MINE).slice(0, 20)]) expect(address).not.toContain(said)
  })

  test("is asked for once: after that, it's straight on", async () => {
    local[OLD_SITE][KEY] = MINE
    await arrive("/")
    visited = []
    expect(await arrive("/feed")).toBe(`${SITE}/feed`)
    expect(visited).toHaveLength(2)
  })

  test("that isn't there leaves a new visitor as they were", async () => {
    expect(await arrive("/look/abc")).toBe(`${SITE}/look/abc`)
    expect(kept(SITE)).toEqual({ wardroberMoved: "1" })
  })

  test("doesn't take the place of one that's here, and stays there till it's opened", async () => {
    local[SITE][KEY] = OTHER
    Object.assign(local[OLD_SITE], { [KEY]: MINE, darkMode: "true" })
    expect(await arrive("/")).toBe(`${SITE}/`)
    expect(kept(SITE)).toEqual({ [KEY]: OTHER, wardroberBrought: MINE })
    expect(local[OLD_SITE][KEY]).toBe(MINE)
    // As openBroughtCloset does.
    local[SITE][KEY] = MINE
    delete local[SITE].wardroberBrought
    expect(await open(`${SITE}/move.html#opened`)).toBe(`${SITE}/`)
    expect(kept(OLD_SITE)).toEqual({})
  })

  test("that's the one here already is let go of, and what's here is left as it is", async () => {
    Object.assign(local[SITE], { [KEY]: MINE, darkMode: "false" })
    Object.assign(local[OLD_SITE], { [KEY]: MINE, darkMode: "true" })
    await arrive("/")
    expect(kept(SITE)).toEqual({ [KEY]: MINE, darkMode: "false", wardroberMoved: "1" })
    expect(kept(OLD_SITE)).toEqual({})
  })

  test("stays put if it's cut short, or this browser won't keep it, and comes the next time", async () => {
    local[OLD_SITE][KEY] = MINE
    const works = local[SITE].setItem
    const put = vi.fn(() => {
      throw new Error("full")
    })
    Object.getPrototypeOf(local[SITE]).setItem = put
    expect(await arrive("/feed")).toBe(`${SITE}/feed`)
    expect(put).toHaveBeenCalled()
    expect(local[OLD_SITE][KEY]).toBe(MINE)
    Object.getPrototypeOf(local[SITE]).setItem = works
    expect(await arrive("/feed")).toBe(`${SITE}/feed`)
    expect(local[SITE][KEY]).toBe(MINE)
  })
})

describe("a link someone made up", () => {
  test("only ever goes to a page of the site", async () => {
    for (const path of ["https://evil.example/", "//evil.example/", "/.//evil.example/", "\\\\evil.example", "javascript:alert(1)"]) {
      local[SITE].wardroberMoved = "1"
      expect(new URL(await arrive(encodeURIComponent(path))).origin, path).toBe(SITE)
    }
  })

  test("can't give this browser a closet of theirs", async () => {
    // What the old address says to a tab of theirs, sent to someone else.
    local[OLD_SITE][KEY] = OTHER
    let theirs = ""
    await arrive("/", (at) => {
      if (at.origin === SITE && at.hash.includes(".")) theirs = at.href
    })
    expect(theirs).not.toBe("")
    for (const midway of [false, true]) {
      local[SITE] = storage()
      tab[SITE] = storage()
      // Even while a closet of one's own is on its way.
      if (midway) {
        const lock = await crypto.subtle.exportKey("jwk", (await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveKey"])).privateKey)
        tab[SITE].setItem("moving", JSON.stringify({ to: "/feed", lock }))
      }
      expect(await open(theirs)).toBe(`${SITE}/${midway ? "feed" : ""}`)
      expect(kept(SITE)).toEqual({})
    }
  })

  test("can't have the old address send a closet anywhere else, or let go of one", async () => {
    local[OLD_SITE][KEY] = MINE
    const pair = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveKey"])
    const lock = Buffer.from(await crypto.subtle.exportKey("raw", pair.publicKey)).toString("base64url")
    for (const said of [lock, "done=", "done=abc", "nonsense", "none"]) {
      await open(`${OLD_SITE}/move.html#${said}`)
      expect(local[OLD_SITE][KEY]).toBe(MINE)
    }
    expect(new Set(visited.map((address) => new URL(address).origin))).toEqual(new Set([SITE, OLD_SITE]))
    expect(kept(SITE)).toEqual({})
  })
})
