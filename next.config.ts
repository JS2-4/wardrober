import type { NextConfig } from "next";
import { redirects, signInReturns } from "./app/site";

// What the browser's told about every page, so that a mistake somewhere, or
// someone else's page, can do less harm.
//
// The Content-Security-Policy says where a page may load from and talk to:
// this site, and the app's own Convex deployment. A closet's key is kept in
// the browser (contexts/device.ts), so if someone ever got a script onto a
// page, this is what stops it sending the key anywhere. It's for the built
// site only: `npm run dev` needs more than it allows.
const convex = process.env.NEXT_PUBLIC_CONVEX_URL
  ? new URL(process.env.NEXT_PUBLIC_CONVEX_URL).origin
  : "https://*.convex.cloud";

const policyFor = (scripts: string) => [
  "default-src 'self'",
  `script-src ${scripts}`,
  "worker-src 'self' blob:",
  "style-src 'self' 'unsafe-inline'",
  "font-src 'self' data:",
  // Photos: from Convex, or still in the browser before they're saved.
  `img-src 'self' blob: data: ${convex}`,
  "media-src 'self' blob:",
  `connect-src 'self' blob: data: ${convex} ${convex.replace(/^http/, "ws")}`,
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

// Next.js starts each page with scripts written into it, as the theme is
// (app/layout.tsx).
const pages = policyFor("'self' 'unsafe-inline'");
// The background removal runs in a worker (app/photoProcessing.worker.ts),
// which goes by the policy its own file came with. It's WebAssembly, and a
// library of it writes code as it runs, which no page may.
const workers = policyFor("'self' 'unsafe-eval' blob:");

const built = process.env.NODE_ENV === "production";
const contentPolicy = (value: string) => ({ key: "Content-Security-Policy", value });

const headers = [
  // Nobody can put the app inside a page of theirs, to have you press what you
  // can't see.
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  // A share link's address is all it takes to open it, so it isn't passed on.
  { key: "Referrer-Policy", value: "same-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=()" },
];

// The iPhone app is the same pages with no server behind them, all made ahead
// into out/, which Capacitor puts in the app (capacitor.config.ts). The five
// with an address for each thing they show are only the site's, and it has
// its own (app/address.ts).
const iphone = process.env.NEXT_PUBLIC_IPHONE_APP === "1";

const nextConfig: NextConfig = {
  pageExtensions: [iphone ? "iphone.tsx" : "web.tsx", "tsx", "ts"],
  poweredByHeader: false,
  // No badge in the corner while developing: at a phone's size it's on top of
  // the bar along the bottom (components/PhoneNav.tsx), whichever corner it's
  // in. What goes wrong is still shown.
  devIndicators: false,
  // Photos are shown as they are, so Next.js's own image resizing, which
  // anyone could otherwise call, is off.
  images: { unoptimized: true },
  // There's nothing to send them with in the app.
  ...(iphone ? { output: "export" as const } : {
    redirects: async () => redirects,
    // Only where it's known which Convex: a copy without one has no signing in.
    rewrites: async () => (process.env.NEXT_PUBLIC_CONVEX_URL ? signInReturns(convex) : []),
    headers: async () => [
      { source: "/:path*", headers: built ? [...headers, contentPolicy(pages)] : headers },
      // Next.js won't start with an address that has no headers, so this one's
      // only there when it has some.
      ...(built ? [{ source: "/_next/static/:path*", headers: [contentPolicy(workers)] }] : []),
      // The end of someone's signing in is never kept, by Vercel or a browser.
      { source: "/oauth/:path*", headers: [{ key: "x-vercel-enable-rewrite-caching", value: "0" }, { key: "Cache-Control", value: "no-store" }] },
    ],
  }),
};

export default nextConfig;
