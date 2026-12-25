// What a failed Claude API call says in the app (a piece's analysis, an
// outfit's rating, a size chart's reading): the problem in a sentence and
// what to do about it, rather than the API's JSON. The same idea as
// describeGeminiFailure in convex/enhance.ts. The ones that matter in
// practice: credit that's run out, a key that's wrong, and being asked too
// fast or while Claude is busy. The API's own reply still goes to the
// Convex logs. A ConvexError, so the words reach the page that asked, as
// they are, on any deployment.

import { ConvexError } from "convex/values"

export const CLAUDE_CREDIT_USED =
  "The AI's Anthropic credit has run out. Top it up under Plans & Billing in the Anthropic Console."

export function describeClaudeFailure(status: number, text: string): string {
  let message = text.slice(0, 300)
  let type = ""
  try {
    const reply = JSON.parse(text)
    if (typeof reply?.error?.message === "string") message = reply.error.message
    if (typeof reply?.error?.type === "string") type = reply.error.type
  } catch {
    // Not JSON: the text it is.
  }
  if (status === 402 || /credit balance/i.test(message)) return CLAUDE_CREDIT_USED
  if (status === 401 || type === "authentication_error") {
    return "Anthropic didn't accept the API key. Check ANTHROPIC_API_KEY: make one in the Anthropic Console and set it with npx convex env set ANTHROPIC_API_KEY <key>."
  }
  if (status === 429 || type === "rate_limit_error") return "Anthropic's limit for now is reached. Try again in a minute."
  if (status === 529 || type === "overloaded_error") return "Claude is busy right now. Try again in a minute."
  if (status >= 500) return "Claude had a problem answering. Try again."
  return `Claude couldn't answer (HTTP ${status}): ${message}`
}

/** For a response that isn't ok: the error to throw, its reply logged. */
export async function claudeFailure(response: Response): Promise<ConvexError<string>> {
  const text = await response.text()
  console.error(`Claude API error (HTTP ${response.status}): ${text.slice(0, 2000)}`)
  return new ConvexError(describeClaudeFailure(response.status, text))
}
