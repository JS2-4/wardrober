import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import { ConvexClientProvider } from "./ConvexClientProvider";
import { ThemeProvider } from "@/contexts/ThemeContext";
import { PendingUploadsProvider } from "./PendingUploadsContext";
import { SplashScreen } from "@/components/SplashScreen";
import { DemoModePrompt } from "@/components/DemoModePrompt";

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

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    // suppressHydrationWarning because the script below changes this very
    // element before React hydrates it: "dark" off the class. Without it,
    // every load with LIGHT MODE on reports a hydration mismatch (the "1
    // Issue" in the dev overlay). It covers this element's own attributes
    // only, nothing inside it.
    <html
      lang="en"
      suppressHydrationWarning
      // Dark unless LIGHT MODE is on: dark is the default, so the page is
      // served dark and the script below only takes it away.
      className={`dark ${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <head>
        {/* Runs before first paint, which is the entire point — LIGHT MODE
            lives in localStorage, and localStorage can't be read on the
            server. Without this the first paint would be dark and then
            visibly snap to light once React hydrated. Applying it to <html>
            here means the very first frame is already correct, and the
            provider's effect only catches React's state up to what the DOM is
            already showing. */}
        <script
          dangerouslySetInnerHTML={{
            __html: `
              try {
                if (localStorage.getItem("darkMode") === "false") {
                  document.documentElement.classList.remove("dark");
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
        {/* The splash screen's icons, fetched straight away so they're there
            in the first frames (components/SplashScreen.tsx). Both images
            are on the page, one hidden by the mode, and an image loads even
            hidden, so preloading both costs nothing extra. */}
        <link rel="preload" href="/icon-512.png" as="image" />
        <link rel="preload" href="/icon-512-light.png" as="image" />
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
            {/* DEMO MODE's way out, on whichever page the app opens on,
                once the splash screen has gone. */}
            <DemoModePrompt />
          </ThemeProvider>
        </ConvexClientProvider>
      </body>
    </html>
  );
}