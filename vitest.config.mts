import { defineConfig } from "vitest/config"

// The tests (tests/): the Convex functions run against convex-test's
// in-memory backend, in the edge runtime Convex itself uses. `npm test`.
export default defineConfig({
  test: {
    include: ["tests/**/*.test.ts"],
    environment: "edge-runtime",
    server: { deps: { inline: ["convex-test", /@convex-dev\/auth/] } },
    setupFiles: ["./tests/setup.ts"],
    testTimeout: 30000,
  },
})
