import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    rules: {
      // Every picture here is a photo from Convex storage, or a blob: URL
      // previewing one before it's uploaded. next/image's resizing would
      // only add a round trip through the Next server for the first, and
      // can't take the second at all.
      "@next/next/no-img-element": "off",
    },
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Written by `npx convex dev`.
    "convex/_generated/**",
    // Someone else's, kept as it came (public/webp/LICENSE.txt).
    "public/webp/**",
    // What the Claude app saves: copies, not the app's own.
    "**/Claude outputs/**",
    // The iPhone app's project, with a copy of out/ in it.
    "ios/**",
  ]),
]);

export default eslintConfig;
