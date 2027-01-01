import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import { ConvexClientProvider } from "./ConvexClientProvider";
import { ThemeProvider } from "@/contexts/ThemeContext";
import { PendingUploadsProvider } from "./PendingUploadsContext";
import { SplashScreen } from "@/components/SplashScreen";
import { SwipeBack } from "@/components/SwipeBack";
import { DemoModePrompt } from "@/components/DemoModePrompt";
import { InstallPrompt } from "@/components/InstallPrompt";
import { KeepClosetPrompt } from "@/components/KeepClosetPrompt"
import { OpensOn } from "@/components/OpensOn";
import { AccountSync } from "@/components/AccountSync";
import { AiPermission } from "@/components/AiPermission";
import { Enhancements } from "@/components/Enhancements";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Wardrober",
  description: "Your digital closet",
  // Added to an iPhone's home screen, it opens full-screen like an app, under
  // this name. The icons are app/icon.png, app/apple-icon.png and the two that
  // app/manifest.ts lists.
  appleWebApp: {
    capable: true,
    title: "Wardrober",
    statusBarStyle: "default",
  },
};

// Out to the edges of an iPhone's screen, and with that, how far in its
// rounded corners and the bar along its bottom come: without "cover", every
// env(safe-area-inset-…) is 0, and the bar along the bottom
// (components/PhoneNav.tsx) wouldn't know to float over the phone's own. In
// landscape, the body keeps clear of the sides (app/globals.css).
//
// And it stays the size it is, as an app does: a phone doesn't zoom in on a box
// that's typed in (an iPhone does on any whose text is under 16px), nor when
// it's pinched or tapped twice. Safari only heeds the first of those here; the
// rest are the touch-action on <html> (app/globals.css) and the gesturestart
// below. A piece's photo is zoomed by its viewer (components/PhotoViewer.tsx),
// and a computer's browser zooms the page as ever.
export const viewport: Viewport = {
  viewportFit: "cover",
  maximumScale: 1,
  userScalable: false,
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    // suppressHydrationWarning because the script below changes this very
    // element before React hydrates it: "dark" onto the class. Without it,
    // every load with DARK MODE on reports a hydration mismatch (the "1
    // Issue" in the dev overlay). It covers this element's own attributes
    // only, nothing inside it.
    <html
      lang="en"
      suppressHydrationWarning
      // Light unless DARK MODE is on: light is the default, so the page is
      // served light and the script below only adds dark.
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <head>
        {/* Runs before first paint, which is the entire point — DARK MODE
            lives in localStorage, and localStorage can't be read on the
            server. Without this the first paint would be light and then
            visibly snap to dark once React hydrated. Applying it to <html>
            here means the very first frame is already correct, and the
            provider's effect only catches React's state up to what the DOM is
            already showing. */}
        <script
          dangerouslySetInnerHTML={{
            __html: `
              if ("ontouchstart" in window) document.addEventListener("gesturestart", function (event) { event.preventDefault() }, { passive: false })
              try {
                if (localStorage.getItem("darkMode") === "true") {
                  document.documentElement.classList.add("dark");
                }
              } catch (e) {}
              try {
                if (sessionStorage.getItem("splashShown")) {
                  document.documentElement.classList.add("no-splash");
                } else {
                  sessionStorage.setItem("splashShown", "1");
                }
              } catch (e) {}
            `,
          }}
        />
        {/* The splash screen's icon, fetched straight away so it's there in
            the first frames (components/SplashScreen.tsx). */}
        <link rel="preload" href="/icon-512.png" as="image" />
      </head>
      <body className="min-h-full flex flex-col">
        {/* Once per visit, over everything, until the app has loaded. The
            second part of the script above decides whether this visit has
            already had it. */}
        <SplashScreen />
        <ConvexClientProvider>
          <ThemeProvider>
            {/* Provided here (above every route) rather than inside
                app/page.tsx, specifically so an in-progress upload's
                pending/skeleton-tile state survives navigating away from the
                grid page and back — see PendingUploadsContext.tsx. */}
            <PendingUploadsProvider>{children}</PendingUploadsProvider>
            {/* On to OUTFITS as the app's opened, once there are any. */}
            <OpensOn />
            {/* Swiping right to go back, on a phone. */}
            <SwipeBack />
            {/* DEMO MODE's way out, on whichever page the app opens on,
                once the splash screen has gone. */}
            <DemoModePrompt />
            {/* Then, on a phone in its browser, how to add it to the home
                screen. */}
            <InstallPrompt />
            {/* Signing in with Google or Apple: what it comes to. */}
            <AccountSync />
            {/* And asking for it, once there's a piece to lose. */}
            <KeepClosetPrompt />
            {/* Before anything of someone's own goes to AI. */}
            <AiPermission />
            {/* Photos being enhanced, seen through whatever page is up. */}
            <Enhancements />
          </ThemeProvider>
        </ConvexClientProvider>
      </body>
    </html>
  );
}