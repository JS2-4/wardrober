import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import { ConvexClientProvider } from "./ConvexClientProvider";
import { ThemeProvider } from "@/contexts/ThemeContext";
import { PendingUploadsProvider } from "./PendingUploadsContext";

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
    // element before React hydrates it: "dark" on the class. Without it,
    // every load with dark mode stored reports a hydration
    // mismatch (the "1 Issue" in the dev overlay). It covers this element's
    // own attributes only, nothing inside it.
    <html
      lang="en"
      suppressHydrationWarning
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <head>
        {/* Runs before first paint, which is the entire point — dark mode
            lives in localStorage, and localStorage can't be read on the
            server. Without this the first paint would be light and then
            visibly snap to dark once React hydrated. Applying it to <html>
            here means the very first frame is already correct, and the
            provider's effect only catches React's state up to what the DOM is
            already showing. */}
        <script
          dangerouslySetInnerHTML={{
            __html: `
              try {
                var darkMode = localStorage.getItem("darkMode");
                if (darkMode === "true") {
                  document.documentElement.classList.add("dark");
                }
              } catch (e) {}
            `,
          }}
        />
      </head>
      <body className="min-h-full flex flex-col">
        <ConvexClientProvider>
          <ThemeProvider>
            {/* Provided here (above every route) rather than inside
                app/page.tsx, specifically so an in-progress upload's
                pending/skeleton-tile state survives navigating away from the
                grid page and back — see PendingUploadsContext.tsx. */}
            <PendingUploadsProvider>{children}</PendingUploadsProvider>
          </ThemeProvider>
        </ConvexClientProvider>
      </body>
    </html>
  );
}