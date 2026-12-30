import type { MetadataRoute } from "next"

// Makes the app installable ("Add to Home Screen" on a phone, "Install" in a
// desktop browser) so it opens in a window of its own, like an app. Next serves
// this at /manifest.webmanifest and links it from every page. Both icons are cut
// from the same artwork as app/icon.png (the browser tab) and app/apple-icon.png
// (the iPhone home screen).
// Made once, with the rest: the iPhone app has no server to make it (app/address.ts).
export const dynamic = "force-static"

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Wardrober",
    short_name: "Wardrober",
    description: "Your digital closet",
    start_url: "/",
    display: "standalone",
    // Upright, however the phone's held, where it's installed on Android. (The
    // iPhone app's own is in ios/App/App/Info.plist.)
    orientation: "portrait",
    // White, the app's default theme, for the launch screen and title bar.
    background_color: "#ffffff",
    theme_color: "#ffffff",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
  }
}
