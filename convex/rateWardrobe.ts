"use node"

// RATE MY WARDROBE on the analytics page: AI's read of the parts of the
// wardrobe rating that take taste (convex/wardrobeSummary.ts says which, and
// what's sent). One of the device's AI uses for the day (convex/aiBudget.ts).
// Asked for from the page, which waits for it, so what goes wrong comes back
// to it in words (ConvexError), to show by the button.

import { action, type ActionCtx } from "./_generated/server"
import { ConvexError, v } from "convex/values"
import { internal } from "./_generated/api"
import { messageOf, spendAi } from "./aiBudget"
import { claudeFailure } from "./claudeFailure"
import { ownerOf } from "./device"
import { readReview, REPLY_SHAPE, REVIEW_GUIDE, type ReviewReading } from "./wardrobeSummary"

// A whole wardrobe is a matter of taste, as an outfit is, so this uses the
// same model as rating one (convex/analyzeOutfit.ts). It reads words, not
// photos: a cent or two for most closets.
const MODEL = "claude-sonnet-5-5"

// Tries at a reply that checks out (readReview) before giving up.
const MAX_ATTEMPTS = 3

// Fewer pieces than this aren't much of a wardrobe to rate.
const FEWEST_PIECES = 3

export const rateWardrobe = action({
  args: { device: v.string() },
  returns: v.null(),
  handler: async (ctx, args): Promise<null> => {
    const owner = ownerOf(args.device)
    try {
      await rate(ctx, owner)
    } catch (error) {
      if (error instanceof ConvexError) throw error
      console.error(error)
      throw new ConvexError(messageOf(error))
    }
    return null
  },
})

async function rate(ctx: ActionCtx, owner: string): Promise<void> {
  const closet = await ctx.runQuery(internal.wardrobeReview.forReview, { owner })
  if (closet.ids.length < FEWEST_PIECES) {
    throw new ConvexError(`Add a few more pieces first: rating takes ${FEWEST_PIECES} or more, fragrances aside.`)
  }
  const apiKey = process.env.ANTHROPIC_API_KEY
  if (!apiKey) {
    throw new Error("ANTHROPIC_API_KEY is not set. Run: npx convex env set ANTHROPIC_API_KEY sk-ant-...")
  }
  await spendAi(ctx, owner, "claude")

  let reading: ReviewReading | null = null
  let correction = ""
  let lastProblems = ""
  for (let attempt = 1; attempt <= MAX_ATTEMPTS && !reading; attempt++) {
    const response = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "x-api-key": apiKey,
        "anthropic-version": "2023-06-01",
        "content-type": "application/json",
      },
      body: JSON.stringify({
        model: MODEL,
        // The pieces' scores are most of the reply: about a dozen tokens each.
        max_tokens: 1500 + 16 * closet.ids.length,
        messages: [
          {
            role: "user",
            content: [{ type: "text", text: `${correction}${REVIEW_GUIDE}\n\nTHE WARDROBE:\n${closet.text}\n\n${REPLY_SHAPE}` }],
          },
        ],
      }),
      // So a rating that hangs still ends, and says so.
      signal: AbortSignal.timeout(120_000),
    })
    if (!response.ok) throw await claudeFailure(response)
    const data = await response.json()
    const blocks: { type?: unknown; text?: unknown }[] = Array.isArray(data?.content) ? data.content : []
    const raw = blocks.map((block) => (block.type === "text" && typeof block.text === "string" ? block.text : "")).join("")
    let candidate: unknown = null
    try {
      candidate = JSON.parse(raw.replace(/```json\n?|```/g, "").trim())
    } catch {
      candidate = null
    }
    const result = candidate ? readReview(candidate, closet.ids) : { problems: ["the reply wasn't valid JSON"] }
    if ("reading" in result) {
      reading = result.reading
    } else {
      lastProblems = result.problems.join("; ")
      correction = `IMPORTANT CORRECTION: your previous answer had a problem: ${lastProblems}. Fix it this time.\n\n`
    }
  }
  if (!reading) throw new Error(`Couldn't rate the wardrobe after ${MAX_ATTEMPTS} tries (${lastProblems}). Try again.`)

  await ctx.runMutation(internal.wardrobeReview.saveReview, {
    owner,
    fingerprint: closet.fingerprint,
    pieces: closet.ids.length,
    ...reading,
  })
}
