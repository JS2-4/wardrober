// The site and the iPhone app are the same pages at different addresses
// (app/address.ts): the app has one page for every piece, outfit and person.
import { existsSync, readdirSync } from "node:fs"
import { afterEach, expect, test, vi } from "vitest"

afterEach(() => {
  vi.unstubAllEnvs()
  vi.resetModules()
})
async function built(iphone: boolean) {
  vi.stubEnv("NEXT_PUBLIC_IPHONE_APP", iphone ? "1" : "")
  vi.resetModules()
  return { ...(await import("../app/address")), ...(await import("../app/pieceHref")) }
}

test("on the site, each has an address of its own", async () => {
  const { pageOf, pieceHref, besidePage } = await built(false)
  expect(pageOf("item", "abc")).toBe("/item/abc")
  expect(pageOf("item", "abc", { img: "https://a.b/c?d=e" })).toBe("/item/abc?img=https%3A%2F%2Fa.b%2Fc%3Fd%3De")
  expect(pageOf("outfit", "abc")).toBe("/outfits/abc")
  expect(pageOf("person", "jo.fits")).toBe("/u/jo.fits")
  expect(pieceHref("abc", "/outfits/x")).toBe("/item/abc?from=%2Foutfits%2Fx")
  expect(pieceHref("abc")).toBe("/item/abc")
  expect(besidePage("/terms")).toBe("/terms")
})

test("in the app, which one is in the question, and links given out are the site's", async () => {
  const { pageOf, pieceHref, besidePage, siteOrigin } = await built(true)
  expect(pageOf("item", "abc")).toBe("/item?id=abc")
  expect(pageOf("outfit", "abc")).toBe("/outfits/one?id=abc")
  expect(pageOf("person", "jo.fits")).toBe("/u?id=jo.fits")
  expect(pieceHref("abc", pageOf("outfit", "x"))).toBe("/item?id=abc&from=%2Foutfits%2Fone%3Fid%3Dx")
  expect(besidePage("/terms")).toBe("https://wardrober-navy.vercel.app/terms")
  expect(siteOrigin()).toBe("https://wardrober-navy.vercel.app")
})

test("every page with a name in its address is the site's alone, and the app has its own", () => {
  const named = readdirSync("app", { recursive: true, encoding: "utf8" }).filter((file) => /\]\/page\./.test(file))
  expect(named).toHaveLength(5)
  for (const file of named) expect(file).toMatch(/\/page\.web\.tsx$/)
  for (const page of ["item", "outfits/one", "u"]) expect(existsSync(`app/${page}/page.iphone.tsx`)).toBe(true)
})

test("the way back from signing in is the app's own name in every place it's written", async () => {
  const { readFileSync } = await import("node:fs")
  const id = "com.josephson.wardrober"
  expect(readFileSync("capacitor.config.ts", "utf8")).toContain(`appId: "${id}"`)
  expect(readFileSync("public/back-to-app.html", "utf8")).toContain(`"${id}://back?"`)
  expect(readFileSync("ios/App/App/Info.plist", "utf8")).toContain(`<string>${id}</string>`)
  expect(readFileSync("ios/App/App.xcodeproj/project.pbxproj", "utf8")).toContain(`PRODUCT_BUNDLE_IDENTIFIER = ${id};`)
})
