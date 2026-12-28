// @vitest-environment node
// What next.config.ts tells the browser, as `npm run dev` runs it and as it's
// built: Next.js won't start with a header list it can't take, and each of the
// two has its own.
import { afterEach, describe, expect, test, vi } from "vitest"

async function rules(mode: "development" | "production") {
  vi.stubEnv("NODE_ENV", mode)
  vi.stubEnv("NEXT_PUBLIC_CONVEX_URL", "https://happy-animal-123.convex.cloud")
  vi.resetModules()
  const { default: config } = await import("../next.config")
  return await config.headers!()
}

afterEach(() => {
  vi.unstubAllEnvs()
})

describe("the headers", () => {
  test.each(["development", "production"] as const)("Next.js takes them: %s", async (mode) => {
    for (const { source, headers } of await rules(mode)) {
      expect(source).toMatch(/^\//)
      expect(headers.length).toBeGreaterThan(0)
      for (const { key, value } of headers) expect(key && value).toBeTruthy()
    }
  })

  test("no page can be put inside another site, either way", async () => {
    for (const mode of ["development", "production"] as const) {
      expect((await rules(mode))[0].headers).toContainEqual({ key: "X-Frame-Options", value: "DENY" })
    }
  })

  test("built, pages talk only to the site and its own Convex, and can't run code they make up", async () => {
    const [pages, files] = await rules("production")
    const policy = (rule: typeof pages) => rule.headers.find(({ key }) => key === "Content-Security-Policy")!.value
    expect(policy(pages)).toContain("connect-src 'self' blob: data: https://happy-animal-123.convex.cloud wss://happy-animal-123.convex.cloud;")
    expect(policy(pages)).not.toContain("'unsafe-eval'")
    // The background removal's worker, which has to.
    expect(files.source).toBe("/_next/static/:path*")
    expect(policy(files)).toContain("'unsafe-eval'")
  })

  test("`npm run dev`, which needs more, has no such policy", async () => {
    for (const { headers } of await rules("development")) {
      expect(headers.some(({ key }) => key === "Content-Security-Policy")).toBe(false)
    }
  })
})
