// @vitest-environment node
// A failed Claude API call, as the app says it (convex/claudeFailure.ts):
// in words, with what to do, never the API's JSON.
import { convexTest } from "convex-test"
import { afterEach, describe, expect, test, vi } from "vitest"
import schema from "../convex/schema"
import { api } from "../convex/_generated/api"
import { CLAUDE_CREDIT_USED, describeClaudeFailure } from "../convex/claudeFailure"
import { yesToAi } from "./yesToAi"

const modules = import.meta.glob("../convex/**/*.*s")
const A = "A".repeat(25)

afterEach(() => {
  delete process.env.ANTHROPIC_API_KEY
  vi.unstubAllGlobals()
})

const reply = (type: string, message: string) => JSON.stringify({ type: "error", error: { type, message }, request_id: "req_1" })

describe("a failed Claude call", () => {
  test("says plainly what went wrong: credit used up, a bad key, too fast, busy, or broken", () => {
    const cases: [number, string, string][] = [
      [
        400,
        reply(
          "invalid_request_error",
          "Your credit balance is too low to access the Anthropic API. Please go to Plans & Billing to upgrade or purchase credits."
        ),
        CLAUDE_CREDIT_USED,
      ],
      [401, reply("authentication_error", "invalid x-api-key"), "Anthropic didn't accept the API key"],
      [429, reply("rate_limit_error", "Number of request tokens has exceeded your per-minute rate limit"), "Try again in a minute"],
      [529, reply("overloaded_error", "Overloaded"), "Claude is busy right now"],
      [500, reply("api_error", "Internal server error"), "Claude had a problem answering"],
      [502, "<html>Bad gateway</html>", "Claude had a problem answering"],
    ]
    for (const [status, text, says] of cases) expect(describeClaudeFailure(status, text)).toContain(says)
  })

  test("anything else gives the API's own message, not its JSON", () => {
    const said = describeClaudeFailure(400, reply("invalid_request_error", "max_tokens: must be at most 64000"))
    expect(said).toBe("Claude couldn't answer (HTTP 400): max_tokens: must be at most 64000")
    expect(describeClaudeFailure(413, "Request too large")).toBe("Claude couldn't answer (HTTP 413): Request too large")
  })
})

describe("ANALYZE WITH AI, when Claude refuses", () => {
  test("the piece's page is told why, in words, and the piece stays unanalyzed", async () => {
    process.env.ANTHROPIC_API_KEY = "test-key"
    vi.spyOn(console, "error").mockImplementation(() => {})
    vi.stubGlobal("fetch", async (input: RequestInfo | URL) => {
      const url = String(input instanceof Request ? input.url : input)
      if (!url.startsWith("https://api.anthropic.com/")) {
        return new Response(new Uint8Array(64).fill(7), { headers: { "content-type": "image/png" } })
      }
      return new Response(
        reply("invalid_request_error", "Your credit balance is too low to access the Anthropic API. Please go to Plans & Billing to upgrade or purchase credits."),
        { status: 400 }
      )
    })
    const t = await yesToAi(convexTest(schema, modules))
    const front = await t.run((ctx) => ctx.storage.store(new Blob([new Uint8Array(100).fill(1)], { type: "image/png" })))
    const id = await t.run((ctx) =>
      ctx.db.insert("items", { owner: A, category: "SHOES", subcategory: "BOOTS", code: "SH-01", frontImageId: front, createdAt: 1 })
    )
    await expect(t.action(api.analyze.analyzeItem, { device: A, id })).rejects.toThrow(CLAUDE_CREDIT_USED)
    expect((await t.query(api.items.getItem, { device: A, id }))?.analyzedAt).toBeUndefined()
  })
})
