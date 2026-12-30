import { describe, expect, test } from "vitest"
import { backPath, pieceHref } from "../app/pieceHref"

describe("pieceHref", () => {
  test("a plain link without a page to come back to", () => {
    expect(pieceHref("abc")).toBe("/item/abc")
  })

  test("the page to come back to, encoded", () => {
    expect(pieceHref("abc", "/analytics?tab=OUTERWEAR#most-worn")).toBe("/item/abc?from=%2Fanalytics%3Ftab%3DOUTERWEAR%23most-worn")
  })

  test("the photo it's opened by, for its page to have straight away", () => {
    const href = new URL(pieceHref("abc", "/outfits/k57abc", "https://x.convex.cloud/api/storage/1?a=b&c"), "https://wardrober.example")
    expect(href.searchParams.get("img")).toBe("https://x.convex.cloud/api/storage/1?a=b&c")
    expect(backPath(href.searchParams.get("from"))).toBe("/outfits/k57abc")
    expect(pieceHref("abc", undefined, null)).toBe("/item/abc")
  })

  test("which reads back as it went in", () => {
    const from = "/analytics?prices=all#prices"
    const href = new URL(pieceHref("abc", from), "https://wardrober.example")
    expect(backPath(href.searchParams.get("from"))).toBe(from)
  })
})

describe("backPath", () => {
  test("this app's own pages", () => {
    expect(backPath("/analytics#most-worn")).toBe("/analytics#most-worn")
    expect(backPath("/outfits/k57abc")).toBe("/outfits/k57abc")
    expect(backPath("/")).toBe("/")
  })

  test("nothing, or another site, means the closet", () => {
    expect(backPath(null)).toBeNull()
    expect(backPath(undefined)).toBeNull()
    expect(backPath("")).toBeNull()
    expect(backPath("https://other.site/")).toBeNull()
    expect(backPath("//other.site/")).toBeNull()
    expect(backPath("/\\other.site/")).toBeNull()
    expect(backPath("javascript:alert(1)")).toBeNull()
    expect(backPath("analytics")).toBeNull()
  })
})
