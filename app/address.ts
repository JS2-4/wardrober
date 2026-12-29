import { useParams, useSearchParams } from "next/navigation"

// The website and the iPhone app are the same pages, built two ways
// (next.config.ts): `npm run build` for the site, and `npm run iphone` for
// the app, which has every page inside it and no server to make one it wasn't
// built with. So where the site has a page an address for each piece, outfit
// and person, /item/abc, the app has one page for them all, /item?id=abc.
//
// A file that ends .web.tsx is only in the site, and one that ends
// .iphone.tsx only in the app.
export const IPHONE_APP = process.env.NEXT_PUBLIC_IPHONE_APP === "1"

/** Where the website is, for a link to give someone: the app's own pages only open in it. */
const SITE = "https://wardrober-navy.vercel.app"
export const siteOrigin = () => (IPHONE_APP ? SITE : window.location.origin)

/** A page of the site that opens beside the app's, in the phone's browser. */
export const besidePage = (path: string) => (IPHONE_APP ? `${SITE}${path}` : path)

const PAGES = { item: "/item", outfit: "/outfits/one", person: "/u" } as const

/** The page of one piece, outfit or person, with anything else its address says. */
export function pageOf(kind: keyof typeof PAGES, which: string, more: Record<string, string | undefined> = {}): string {
  const said = Object.entries(more).filter((entry): entry is [string, string] => !!entry[1])
  const query = new URLSearchParams(IPHONE_APP ? [["id", which], ...said] : said).toString()
  const page = IPHONE_APP ? PAGES[kind] : `/${{ item: "item", outfit: "outfits", person: "u" }[kind]}/${encodeURIComponent(which)}`
  return query ? `${page}?${query}` : page
}

/** Which one this page is of. `name` is what the site's address calls it. */
export const useWhich: (name: string) => string = IPHONE_APP
  ? () => useSearchParams().get("id") ?? ""
  : (name) => decodeURIComponent(String(useParams()[name] ?? ""))
