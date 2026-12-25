// A failed Claude API call, as the app says it (convex/claudeFailure.ts):
// in words, with what to do, never the API's JSON.
import { describe, expect, test } from "vitest"
import { CLAUDE_CREDIT_USED, describeClaudeFailure } from "../convex/claudeFailure"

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
