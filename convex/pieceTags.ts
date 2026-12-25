import { action, internalMutation, internalQuery } from "./_generated/server"
import { ConvexError, v } from "convex/values"
import { internal } from "./_generated/api"
import { ownerOf, owns } from "./device"
import { spendAi } from "./aiBudget"
import { claudeFailure } from "./claudeFailure"
import { OUTFIT_TAGS, scentTags } from "./outfitTags"

// A piece's style tags: one to three of the outfits' own list (Streetwear,
// Workwear, Techwear…, convex/outfitTags.ts), kept lowercase like theirs.
// BUILD OUTFIT's shuffles go by them (app/outfits/new/shuffle.ts): pieces
// that share a tag go together, and GUIDED SHUFFLE looks for the one you
// pick.
//
// A piece is tagged when it's analysed (convex/analyze.ts asks for them with
// everything else). Pieces from before that, and any whose analysis didn't
// give any, are tagged here: all of a closet's at once, in one short
// text-only question to Claude about what's known of each, asked when BUILD
// OUTFIT opens on a closet that has some. That's one of the day's AI uses.
// A piece it gives no tags is saved with none ([]), so it isn't asked about
// again.

export const MOST_PIECE_TAGS = 3

// How many pieces go in one question: a closet's worth, near enough.
const BATCH = 80

const MODEL = "claude-haiku-4-5-20251001"

const TAG_LIST = OUTFIT_TAGS.join(", ")

/** The guidance analysis gives Claude for a piece's style tags. A fragrance
 *  is tagged by its scent, never its bottle. */
export function styleTagGuidance(fragrance: boolean): string {
  return fragrance
    ? `Also tag this fragrance with the styles of outfit its SCENT suits: 1 to ${MOST_PIECE_TAGS} of these, spelled exactly as here, most fitting first: ${TAG_LIST}. Judge only by the scent (its notes, family and character, as you describe them), never by the bottle's look, color or shape.`
    : `Also tag this piece with the styles it belongs to: 1 to ${MOST_PIECE_TAGS} of these, spelled exactly as here, most fitting first: ${TAG_LIST}. Judge by the piece itself (its cut, fabric, details and colour), as the kind of outfit it would naturally be worn in. A basic that suits many styles (a plain white tee, plain jeans) gets the one to three it suits best.`
}

const isFragrance = (piece: { category: string; subcategory?: string }) =>
  piece.category === "ACCESSORIES" && piece.subcategory === "FRAGRANCES"

/** The tags in an answer that are on the list, lowercase, at most three. */
export function resolveStyleTags(raw: unknown): string[] {
  if (!Array.isArray(raw)) return []
  const found: string[] = []
  for (const value of raw) {
    if (typeof value !== "string") continue
    const tag = OUTFIT_TAGS.find((option) => option.toLowerCase() === value.trim().toLowerCase())
    if (tag && !found.includes(tag.toLowerCase())) found.push(tag.toLowerCase())
    if (found.length === MOST_PIECE_TAGS) break
  }
  return found
}

// One closet's pieces without tags yet, as many as one question takes. A
// fragrance is described by its scent alone.
export const untagged = internalQuery({
  args: { owner: v.string() },
  handler: async (ctx, args) => {
    const pieces = await ctx.db
      .query("items")
      .withIndex("by_owner", (q) => q.eq("owner", args.owner))
      .collect()
    return pieces
      .filter((piece) => piece.tags === undefined)
      .slice(0, BATCH)
      .map((piece) => ({
        _id: piece._id,
        category: piece.category,
        subcategory: piece.subcategory,
        name: piece.name,
        colors: isFragrance(piece) ? [] : (piece.colors ?? (piece.primaryColor ? [piece.primaryColor] : [])).map((color) => color.name),
        silhouette: isFragrance(piece) ? undefined : piece.silhouette,
        material: isFragrance(piece) ? undefined : piece.material,
        brand: piece.brand,
        description: piece.description,
        notes: piece.fragranceNotes ? [...piece.fragranceNotes.top, ...piece.fragranceNotes.middle, ...piece.fragranceNotes.base] : [],
        // The outfits its scent suits, which its tags come straight from.
        suits: piece.whenToApply?.outfit,
      }))
  },
})

export const saveTags = internalMutation({
  args: {
    owner: v.string(),
    tags: v.array(v.object({ id: v.id("items"), tags: v.array(v.string()) })),
  },
  handler: async (ctx, args) => {
    for (const { id, tags } of args.tags) {
      const piece = await ctx.db.get(id)
      // Only a piece of this closet's, and only if analysis hasn't tagged it
      // in the meantime.
      if (!owns(piece, args.owner) || piece.tags !== undefined) continue
      await ctx.db.patch(id, { tags: resolveStyleTags(tags) })
    }
    return null
  },
})

/**
 * Tags this closet's untagged pieces, in one question. Returns how many it
 * tagged: 0 when there were none to tag (no AI used then).
 */
export const tagPieces = action({
  args: { device: v.string() },
  handler: async (ctx, args): Promise<number> => {
    const owner = ownerOf(args.device)
    const untaggedPieces = await ctx.runQuery(internal.pieceTags.untagged, { owner })
    if (untaggedPieces.length === 0) return 0
    // A fragrance whose analysis says which outfits its scent suits is
    // tagged from that, with no question asked.
    const fromScent = untaggedPieces.filter((piece) => scentTags(piece.suits).length > 0)
    if (fromScent.length > 0) {
      await ctx.runMutation(internal.pieceTags.saveTags, {
        owner,
        tags: fromScent.map((piece) => ({ id: piece._id, tags: scentTags(piece.suits) })),
      })
    }
    const pieces = untaggedPieces.filter((piece) => !fromScent.includes(piece))
    if (pieces.length === 0) return fromScent.length
    const apiKey = process.env.ANTHROPIC_API_KEY
    if (!apiKey) throw new ConvexError("AI isn't set up on the server yet.")
    await spendAi(ctx, owner, "claude")

    const lines = pieces.map(
      (piece, index) =>
        `${index + 1}. ` +
      [
        [piece.category, piece.subcategory].filter(Boolean).join(" / "),
        piece.name && `"${piece.name}"`,
        piece.colors.length > 0 && `colours: ${piece.colors.join(", ").toLowerCase()}`,
        piece.notes.length > 0 && `scent notes: ${piece.notes.join(", ").toLowerCase()}`,
        piece.silhouette && `silhouette: ${piece.silhouette}`,
        piece.material && `material: ${piece.material}`,
        piece.brand && `brand: ${piece.brand}`,
        piece.description && `${isFragrance(piece) ? "scent" : "about"}: ${piece.description}`,
      ]
        .filter(Boolean)
        .join(" · ")
    )
    const prompt = `These are the pieces in someone's closet, one per line, with what's known about each.

${lines.join("\n")}

For each piece, give the styles it belongs to: 1 to ${MOST_PIECE_TAGS} of these, spelled exactly as here, most fitting first: ${TAG_LIST}. Judge each by what's known of it (its type, cut, fabric, details and colour), as the kind of outfit it would naturally be worn in. A basic that suits many styles (a plain white tee, plain jeans) gets the one to three it suits best. A fragrance (ACCESSORIES / FRAGRANCES) is judged only by its scent (its notes and character), as the outfits that scent suits, never by its bottle.

Respond with ONLY valid JSON, no other text: an object from each piece's number to its list, in exactly this shape: {"1": ["Streetwear", "Athleisure"], "2": ["Workwear"]}`

    let answer: Record<string, unknown> | null = null
    let correction = ""
    for (let attempt = 1; attempt <= 2 && !answer; attempt++) {
      const response = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: {
          "x-api-key": apiKey,
          "anthropic-version": "2023-06-01",
          "content-type": "application/json",
        },
        body: JSON.stringify({
          model: MODEL,
          max_tokens: 200 + pieces.length * 30,
          messages: [{ role: "user", content: correction + prompt }],
        }),
      })
      if (!response.ok) throw await claudeFailure(response)
      const data = await response.json()
      const text = (Array.isArray(data?.content) ? data.content : [])
        .map((block: { type?: unknown; text?: unknown }) => (block.type === "text" && typeof block.text === "string" ? block.text : ""))
        .join("")
      try {
        const parsed = JSON.parse(text.replace(/```json\n?|```/g, "").trim())
        if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) answer = parsed
      } catch {
        correction = "IMPORTANT CORRECTION: your previous answer wasn't valid JSON in the shape asked for. Answer with the JSON object only.\n\n"
      }
    }
    const got = answer
    if (!got) throw new Error("Claude didn't answer with tags")

    const tags = pieces.map((piece, index) => ({ id: piece._id, tags: resolveStyleTags(got[String(index + 1)]) }))
    await ctx.runMutation(internal.pieceTags.saveTags, { owner, tags })
    return fromScent.length + tags.length
  },
})
