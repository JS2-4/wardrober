import type { convexTest } from "convex-test"

type T = ReturnType<typeof convexTest>

/**
 * A backend whose closets have said AI can be used (convex/aiChoice.ts), for
 * the tests of what it does. Without it nothing's sent: tests/aiChoice.test.ts.
 */
export async function yesToAi(t: T): Promise<T> {
  await t.run(async (ctx) => {
    for (const letter of "ABCDV") await ctx.db.insert("aiChoices" as never, { owner: letter.repeat(25), on: true, at: 1 } as never)
  })
  return t
}
