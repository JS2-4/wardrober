import type { MutationCtx } from "./_generated/server"
import type { Doc, Id } from "./_generated/dataModel"

/**
 * What came of the reports of a post, or of a profile and everything on it.
 * By itself, so that convex/posts.ts and convex/profiles.ts can say what
 * they've deleted without needing convex/reports.ts, which needs them.
 */
export async function settleReports(
  ctx: MutationCtx,
  of: { post: Id<"posts"> } | { profile: Id<"profiles"> },
  done: NonNullable<Doc<"reports">["done"]>
): Promise<void> {
  const open =
    "post" in of
      ? await ctx.db
          .query("reports")
          .withIndex("by_post", (q) => q.eq("post", of.post).eq("done", undefined))
          .take(500)
      : await ctx.db
          .query("reports")
          .withIndex("by_profile", (q) => q.eq("profile", of.profile).eq("done", undefined))
          .take(500)
  for (const report of open) await ctx.db.patch("reports", report._id, { done })
}
