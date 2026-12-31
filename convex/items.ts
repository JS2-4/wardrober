import { query, mutation, internalMutation, internalQuery } from "./_generated/server"
import type { Doc, Id } from "./_generated/dataModel"
import { internal } from "./_generated/api"
import { ConvexError, v } from "convex/values"
import { bin } from "./deleted"
import { checkRoom, ownerOf, owns } from "./device"
import { claimMade, claimUploads, deleteFiles, discard, filesOfPiece, LARGEST_SMALL, originalOf, smallCopyOf, waitsForCutOut } from "./files"
import { clip, clipColors, clipNotes, clipped, LONGEST } from "./clip"
import { forgetEnhancing, showOnceMade } from "./enhancements"
import { removeExamples } from "./examples"
import { forgetPieceRatings } from "./pieceShare"
import { forgetPosts } from "./posts"
import { forgetPicturesWith, rateAgainWithout } from "./outfits"
import { scentTags } from "./outfitTags"
import { knownPicks } from "./scentWhen"

// Which version of a cleaned-up photo is on show, or null when the side has
// never been cleaned up (so there's nothing to switch between).
function photoVersion(
  shown: Id<"_storage"> | undefined,
  enhanced: Id<"_storage"> | undefined
): "ORIGINAL" | "ENHANCED" | null {
  if (!enhanced) return null
  return shown === enhanced ? "ENHANCED" : "ORIGINAL"
}

export const generateUploadUrl = mutation({
  args: { device: v.string() },
  handler: async (ctx, args) => {
    ownerOf(args.device)
    return await ctx.storage.generateUploadUrl()
  },
})

export const getAllItems = query({
  args: { device: v.string() },
  handler: async (ctx, args) => {
    const owner = ownerOf(args.device)
    const items = await ctx.db
      .query("items")
      .withIndex("by_owner", (q) => q.eq("owner", owner))
      .order("asc")
      .collect()
    return await Promise.all(
      items.map(async (item) => {
        const [frontSmall, backSmall] = [smallCopyOf(item, "front"), smallCopyOf(item, "back")]
        return {
          ...item,
          frontImageUrl: item.frontImageId
            ? await ctx.storage.getUrl(item.frontImageId)
            : null,
          // For the closet tile of a piece whose back goes first (backFirst).
          backImageUrl: item.backImageId
            ? await ctx.storage.getUrl(item.backImageId)
            : null,
          // The small copies of the two, for a tile; null until they're made.
          frontSmallUrl: frontSmall ? await ctx.storage.getUrl(frontSmall) : null,
          backSmallUrl: backSmall ? await ctx.storage.getUrl(backSmall) : null,
        }
      })
    )
  },
})

// A closet for AI to pick an outfit from (convex/pickOutfit.ts), oldest
// first: what's known of each piece, and nothing of its price, wear or
// photos.
export const forStylist = internalQuery({
  args: { owner: v.string() },
  handler: async (ctx, args) => {
    const items = await ctx.db
      .query("items")
      .withIndex("by_owner", (q) => q.eq("owner", args.owner))
      .order("asc")
      .collect()
    return items.map(
      ({ _id, category, subcategory, name, colors, primaryColor, material, silhouette, brand, description, tags, beltLoops, fragranceNotes, whenToApply }) => ({
        _id,
        category,
        subcategory,
        name,
        colors,
        primaryColor,
        material,
        silhouette,
        brand,
        description,
        tags,
        beltLoops,
        fragranceNotes,
        whenToApply,
      })
    )
  },
})

// The photo on a piece's closet tile: the back when it's been put first,
// else the front (backFirst in convex/schema.ts).
function tilePhoto(item: Doc<"items">): Id<"_storage"> | undefined {
  return item.backFirst && item.backImageId ? item.backImageId : item.frontImageId
}

// For the COLOR sort: has every piece whose tile photo hasn't been measured
// yet (a new piece, a new photo, the back put first) measured, on the server
// (convex/tone.ts). The closet asks whenever it has such pieces; it's no AI,
// just the photo's pixels. Returns how many were asked for.
export const measureTones = mutation({
  args: { device: v.string() },
  returns: v.number(),
  handler: async (ctx, args) => {
    const owner = ownerOf(args.device)
    const items = await ctx.db
      .query("items")
      .withIndex("by_owner", (q) => q.eq("owner", owner))
      .collect()
    let asked = 0
    for (const item of items) {
      const photo = tilePhoto(item)
      if (!photo || item.toneOf === photo) continue
      await ctx.scheduler.runAfter(0, internal.tone.measureTone, { id: item._id, photo })
      asked++
    }
    return asked
  },
})

// A photo's tone, from convex/tone.ts. Kept only while that photo is still
// the one on the tile; one changed in the meantime is measured afresh.
export const saveTone = internalMutation({
  args: { id: v.id("items"), photo: v.id("_storage"), tone: v.optional(v.number()) },
  returns: v.null(),
  handler: async (ctx, args) => {
    const item = await ctx.db.get(args.id)
    if (!item || tilePhoto(item) !== args.photo) return null
    await ctx.db.patch(args.id, { tone: args.tone, toneOf: args.photo })
    return null
  },
})

// The longest a PRICE can be: "$1,299.99" with room to spare.
export const LONGEST_PRICE = 20

// A piece's PRICE on its own, from ADD PRICES on the analytics page
// (app/analytics/PricesDialog.tsx): the same field as PRICE in its edit
// menu (itemValue), kept as written, "$67". "" clears it.
export const setPrice = mutation({
  args: { device: v.string(), id: v.id("items"), price: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const item = await ctx.db.get(args.id)
    if (!owns(item, ownerOf(args.device))) throw new ConvexError("That piece isn't in your closet any more")
    const price = args.price.replace(/\s+/g, " ").trim()
    if (price.length > LONGEST_PRICE) throw new ConvexError("That price is too long")
    await ctx.db.patch(args.id, { itemValue: price || undefined })
    return null
  },
})

// Flips the heart on a closet tile. Reads the current value rather than
// taking one from the client so two quick clicks can't race to the same
// state — whatever the document says at the moment the mutation runs is what
// gets inverted. An unset `favorite` reads as false, so the first press on
// any pre-existing item turns it on.
export const toggleFavorite = mutation({
  args: { device: v.string(), id: v.id("items") },
  handler: async (ctx, args) => {
    const item = await ctx.db.get(args.id)
    if (!owns(item, ownerOf(args.device))) return
    await ctx.db.patch(args.id, { favorite: !item.favorite })
  },
})

export const getItem = query({
  args: { device: v.string(), id: v.id("items") },
  handler: async (ctx, args) => {
    const item = await ctx.db.get(args.id)
    if (!owns(item, ownerOf(args.device))) return null

    return {
      ...item,
      frontImageUrl: item.frontImageId
        ? await ctx.storage.getUrl(item.frontImageId)
        : null,
      backImageUrl: item.backImageId
        ? await ctx.storage.getUrl(item.backImageId)
        : null,
      // The plain cut-outs behind any cleaned-up photos. The front one is what
      // analysis reads (convex/analyze.ts); both are what a re-clean starts
      // from, so a second clean-up never works on the first one's output.
      frontOriginalImageUrl: item.frontOriginalImageId
        ? await ctx.storage.getUrl(item.frontOriginalImageId)
        : null,
      backOriginalImageUrl: item.backOriginalImageId
        ? await ctx.storage.getUrl(item.backOriginalImageId)
        : null,
      // And the cleaned-up ones, whichever's on show.
      frontEnhancedImageUrl: item.frontEnhancedImageId ? await ctx.storage.getUrl(item.frontEnhancedImageId) : null,
      backEnhancedImageUrl: item.backEnhancedImageId ? await ctx.storage.getUrl(item.backEnhancedImageId) : null,
      frontPhotoVersion: photoVersion(item.frontImageId, item.frontEnhancedImageId),
      backPhotoVersion: photoVersion(item.backImageId, item.backEnhancedImageId),
    }
  },
})

export const createItem = mutation({
  args: {
    device: v.string(),
    category: v.string(),
    subcategory: v.optional(v.string()),
    code: v.string(),
    name: v.optional(v.string()),
    frontImageId: v.optional(v.id("_storage")),
    backImageId: v.optional(v.id("_storage")),
    // Set only for a side whose photo was cleaned up on the way in — see the
    // schema. frontImageId/backImageId is the one on show either way.
    frontOriginalImageId: v.optional(v.id("_storage")),
    frontEnhancedImageId: v.optional(v.id("_storage")),
    backOriginalImageId: v.optional(v.id("_storage")),
    backEnhancedImageId: v.optional(v.id("_storage")),
    // The photos as they were taken. A side can come with only that, and its
    // background's taken out after (convex/cutOuts.ts).
    frontTakenImageId: v.optional(v.id("_storage")),
    backTakenImageId: v.optional(v.id("_storage")),
    materialHint: v.optional(v.string()),
    silhouetteHint: v.optional(v.string()),
    itemValue: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const owner = ownerOf(args.device)
    // Your first piece of a kind takes away the example pieces of that kind
    // (convex/examples.ts), first, so they don't count against the room.
    await removeExamples(ctx, owner, args.category)
    await checkRoom(ctx, "items", owner)
    // Only photos just uploaded, that nothing else has (convex/files.ts).
    await claimUploads(ctx, owner, [
      args.frontImageId,
      args.backImageId,
      args.frontOriginalImageId,
      args.frontEnhancedImageId,
      args.backOriginalImageId,
      args.backEnhancedImageId,
      args.frontTakenImageId,
      args.backTakenImageId,
    ])
    return await ctx.db.insert("items", {
      owner,
      category: clip(args.category, LONGEST.kind),
      subcategory: clipped(args.subcategory, LONGEST.kind),
      code: clip(args.code, LONGEST.kind),
      name: clipped(args.name, LONGEST.name),
      frontImageId: args.frontImageId,
      backImageId: args.backImageId,
      frontOriginalImageId: args.frontOriginalImageId,
      frontEnhancedImageId: args.frontEnhancedImageId,
      backOriginalImageId: args.backOriginalImageId,
      backEnhancedImageId: args.backEnhancedImageId,
      frontTakenImageId: args.frontTakenImageId,
      backTakenImageId: args.backTakenImageId,
      uncut: waitsForCutOut(args, "front") || waitsForCutOut(args, "back") ? Date.now() : undefined,
      materialHint: clipped(args.materialHint, LONGEST.hint),
      silhouetteHint: clipped(args.silhouetteHint, LONGEST.hint),
      itemValue: clipped(args.itemValue, LONGEST.price),
      // Starts every item at 0, for the item detail page's Times worn,
      // which WORE IT TODAY on an outfit counts up (see the schema comment).
      timesWorn: 0,
      createdAt: Date.now(),
    })
  },
})

// WRITE: update an existing item's editable fields from the item detail
// page's EDIT menu. Deliberately leaves `code` and `createdAt` untouched —
// switching category here does NOT renumber the item's code (e.g.
// "SH-03" stays "SH-03" even if you move it to PANTS). If a new photo was
// uploaded, the old stored file is deleted so it doesn't linger as an
// orphaned blob in Convex storage. `colors` is the ordered (most-to-least
// prominent) multi-color selection from the edit menu; its first entry is
// also mirrored into the legacy `primaryColor` field for anything else that
// might still read it.
export const updateItem = mutation({
  args: {
    device: v.string(),
    id: v.id("items"),
    category: v.string(),
    subcategory: v.optional(v.string()),
    name: v.optional(v.string()),
    colors: v.optional(v.array(v.object({ hex: v.string(), name: v.string() }))),
    colorShade: v.optional(v.string()),
    frontImageId: v.optional(v.id("_storage")),
    backImageId: v.optional(v.id("_storage")),
    // Only meaningful alongside a NEW frontImageId/backImageId: the original
    // and cleaned-up versions of that new photo, when it was cleaned up.
    frontOriginalImageId: v.optional(v.id("_storage")),
    frontEnhancedImageId: v.optional(v.id("_storage")),
    backOriginalImageId: v.optional(v.id("_storage")),
    backEnhancedImageId: v.optional(v.id("_storage")),
    // A new photo as it was taken: with its cut-out, or by itself, for its
    // background to be taken out after (convex/cutOuts.ts).
    frontTakenImageId: v.optional(v.id("_storage")),
    backTakenImageId: v.optional(v.id("_storage")),
    materialHint: v.optional(v.string()),
    silhouetteHint: v.optional(v.string()),
    itemValue: v.optional(v.string()),
    // Manual override for the AI's footwear left/right orientation guess
    // (see needsFlip in convex/analyze.ts / schema.ts). AI orientation
    // detection is inherently probabilistic and will occasionally get a
    // boot or slide backwards even with a carefully-worded prompt — this
    // lets you just fix it by hand from the EDIT menu instead of hoping a
    // re-analyze happens to guess right. Only ever sent for SHOES items
    // (see app/item/[id]/page.web.tsx) and left optional/undefined for every
    // other category, same convention as saveAnalysis below — omitting it
    // here leaves whatever's already stored untouched rather than wiping
    // it to false.
    needsFlip: v.optional(v.boolean()),
    // FIRST PHOTO from the edit menu: whether the back photo goes first
    // (backFirst in convex/schema.ts). Left out, by an older page, it stays
    // as it is.
    backFirst: v.optional(v.boolean()),
    // BRAND and SIZE from the edit menu. The page always sends them, as ""
    // to clear one; left out altogether (an older page) they stay as they
    // are. Analysis still replaces the brand on the pieces it looks for one
    // on (see wantsBrand in convex/analyze.ts).
    brand: v.optional(v.string()),
    size: v.optional(v.string()),
    // CONDITION from the edit menu: "" clears it. Left out (an older page),
    // it stays as it is.
    condition: v.optional(v.union(v.literal("NEW"), v.literal("GOOD"), v.literal("WORN"), v.literal(""))),
    // Hand-written note pyramid from the EDIT menu, for fragrances. Exists
    // because the pyramid is a factual claim the AI can get wrong or honestly
    // decline (see FRAGRANCE_GUIDANCE in convex/analyze.ts), and there needs
    // to be a way to just put the right answer in.
    //
    // Same null-vs-undefined convention as saveAnalysis: null clears the
    // stored notes (you emptied the fields), undefined leaves them alone (a
    // non-fragrance edit, which never sends this at all). Note that a manual
    // edit here IS overwritten by a later re-analysis — unlike `name`, which
    // analysis deliberately never touches once set — so correcting notes by
    // hand and then re-analyzing will lose the correction.
    fragranceNotes: v.optional(
      v.union(
        v.null(),
        v.object({
          top: v.array(v.string()),
          middle: v.array(v.string()),
          base: v.array(v.string()),
        })
      )
    ),
  },
  handler: async (ctx, args) => {
    const owner = ownerOf(args.device)
    const existing = await ctx.db.get(args.id)
    if (!owns(existing, owner)) return

    // A replaced photo takes every version of the old one with it — the one
    // on show, and its original and cleaned-up versions if it had them — so
    // nothing is left orphaned in storage. A side that wasn't replaced is
    // left exactly as it was, including which version is on show.
    const newFront = (args.frontImageId && args.frontImageId !== existing.frontImageId) || (args.frontTakenImageId && args.frontTakenImageId !== existing.frontTakenImageId)
    const newBack = (args.backImageId && args.backImageId !== existing.backImageId) || (args.backTakenImageId && args.backTakenImageId !== existing.backTakenImageId)
    // A new photo has to be one just uploaded, that nothing else has
    // (convex/files.ts).
    await claimUploads(ctx, owner, [
      ...(newFront ? [args.frontImageId, args.frontOriginalImageId, args.frontEnhancedImageId, args.frontTakenImageId] : []),
      ...(newBack ? [args.backImageId, args.backOriginalImageId, args.backEnhancedImageId, args.backTakenImageId] : []),
    ])
    const colors = clipColors(args.colors)
    if (newFront) {
      await deleteFiles(ctx, [
        existing.frontImageId,
        existing.frontOriginalImageId,
        existing.frontEnhancedImageId,
        existing.frontTakenImageId,
        existing.frontSmallId,
      ])
      // An outfit's picture has the old photo in it (convex/outfits.ts).
      await forgetPicturesWith(ctx, owner, existing._id)
      await forgetEnhancing(ctx, existing._id, "front")
    }
    if (newBack) {
      await forgetEnhancing(ctx, existing._id, "back")
      await deleteFiles(ctx, [
        existing.backImageId,
        existing.backOriginalImageId,
        existing.backEnhancedImageId,
        existing.backTakenImageId,
        existing.backSmallId,
      ])
    }
    // Explicitly undefined when the new photo wasn't cleaned up, which
    // removes the old photo's version fields rather than leaving them
    // pointing at files that were just deleted.
    const photos = {
      ...(newFront
        ? {
            frontImageId: args.frontImageId,
            frontOriginalImageId: args.frontOriginalImageId,
            frontEnhancedImageId: args.frontEnhancedImageId,
            frontTakenImageId: args.frontTakenImageId,
            frontSmallId: undefined,
            frontSmallOf: undefined,
          }
        : {}),
      ...(newBack
        ? {
            backImageId: args.backImageId,
            backOriginalImageId: args.backOriginalImageId,
            backEnhancedImageId: args.backEnhancedImageId,
            backTakenImageId: args.backTakenImageId,
            backSmallId: undefined,
            backSmallOf: undefined,
          }
        : {}),
    }
    const after = { ...existing, ...photos }
    const uncut = waitsForCutOut(after, "front") || waitsForCutOut(after, "back") ? Date.now() : undefined

    await ctx.db.patch(args.id, {
      category: clip(args.category, LONGEST.kind),
      subcategory: clipped(args.subcategory, LONGEST.kind),
      name: clipped(args.name, LONGEST.name),
      colors,
      colorShade: clipped(args.colorShade, LONGEST.color),
      primaryColor: colors && colors.length > 0 ? colors[0] : undefined,
      ...photos,
      ...(newFront || newBack ? { uncut } : {}),
      materialHint: clipped(args.materialHint, LONGEST.hint),
      silhouetteHint: clipped(args.silhouetteHint, LONGEST.hint),
      itemValue: clipped(args.itemValue, LONGEST.price),
      ...(args.needsFlip !== undefined ? { needsFlip: args.needsFlip } : {}),
      ...(args.backFirst !== undefined ? { backFirst: args.backFirst || undefined } : {}),
      ...(args.brand !== undefined ? { brand: clip(args.brand.trim(), LONGEST.brand) || undefined } : {}),
      ...(args.size !== undefined ? { size: clip(args.size.trim(), LONGEST.size) || undefined } : {}),
      ...(args.condition !== undefined ? { condition: args.condition || undefined } : {}),
      ...(args.fragranceNotes !== undefined
        ? { fragranceNotes: args.fragranceNotes ? clipNotes(args.fragranceNotes) : undefined }
        : {}),
    })
  },
})

// WRITE: EDIT STYLING on a fragrance's page: when it's worn, and with what,
// as picked by hand. As with its notes, analyzing it again replaces them.
export const setStyling = mutation({
  args: {
    device: v.string(),
    id: v.id("items"),
    whenToApply: v.object({
      timeOfDay: v.array(v.string()),
      season: v.array(v.string()),
      temperature: v.array(v.string()),
      setting: v.array(v.string()),
      outfit: v.array(v.string()),
    }),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const item = await ctx.db.get("items", args.id)
    if (!owns(item, ownerOf(args.device))) return null
    if (item.category !== "ACCESSORIES" || item.subcategory !== "FRAGRANCES") throw new ConvexError("Only a fragrance has these")
    const whenToApply = knownPicks(args.whenToApply)
    // Its style tags come from the outfits it suits, as analysis has them.
    const tags = scentTags(whenToApply.outfit)
    await ctx.db.patch("items", args.id, { whenToApply, ...(tags.length > 0 ? { tags } : {}) })
    return null
  },
})

// WRITE: delete an item, which leaves the closet at once
export const deleteItem = mutation({
  args: { device: v.string(), id: v.id("items") },
  handler: async (ctx, args) => {
    const owner = ownerOf(args.device)
    const item = await ctx.db.get(args.id)
    if (!owns(item, owner)) return

    // The pictures of outfits that have it in them go (convex/outfits.ts).
    await forgetPicturesWith(ctx, owner, item._id)
    // Which are rated again without it.
    await rateAgainWithout(ctx, owner, item._id)
    // And the stars visitors gave it through its share link.
    await forgetPieceRatings(ctx, item._id)
    // And off the closet's profile, if it was on it (convex/posts.ts).
    await forgetPosts(ctx, { itemId: item._id })
    // And nothing more's made of its photos.
    await forgetEnhancing(ctx, item._id)

    // One of the demo's goes. One of yours is in RECENTLY DELETED, photos and
    // all, until it does (convex/deleted.ts).
    if (!item.example) return await bin(ctx, "items", item)
    await deleteFiles(ctx, filesOfPiece(item))
    await ctx.db.delete(args.id)
  },
})

const photoSide = v.union(v.literal("front"), v.literal("back"))

// How many small copies one call saves: enough that a closet's worth doesn't
// have every page showing it start over for each.
export const MOST_COPIES = 20

/**
 * Small copies of pieces' photos, just made and uploaded by the browser
 * (app/smallPhotos.ts), each of the photo `of`. One that isn't needed after
 * all, since the photo's changed or another device got there first, is
 * thrown away. Not for the demo's pieces: those have the sample's, shared by
 * every demo, or none (convex/sample.ts).
 */
export const saveSmallCopies = mutation({
  args: {
    device: v.string(),
    copies: v.array(v.object({ id: v.id("items"), side: photoSide, of: v.id("_storage"), small: v.id("_storage") })),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const owner = ownerOf(args.device)
    if (args.copies.length > MOST_COPIES) throw new ConvexError("That's too many at once")
    for (const { id, side, of, small } of args.copies) {
      const item = await ctx.db.get("items", id)
      const shown = item && (side === "front" ? item.frontImageId : item.backImageId)
      if (!owns(item, owner) || item.example || shown !== of || smallCopyOf(item, side)) {
        await discard(ctx, small)
        continue
      }
      if (!(await claimMade(ctx, owner, small, LARGEST_SMALL))) continue
      await deleteFiles(ctx, [side === "front" ? item.frontSmallId : item.backSmallId])
      await ctx.db.patch(
        "items",
        id,
        side === "front" ? { frontSmallId: small, frontSmallOf: of } : { backSmallId: small, backSmallOf: of }
      )
    }
    return null
  },
})

// WRITE: attach a freshly cleaned-up photo to a piece that's already in the
// closet, and put it on show. The plain cut-out it was made from becomes the
// side's original — unless the side was already cleaned up, in which case
// its original stays the original (a re-clean starts from it, never from the
// previous clean-up) and the previous cleaned-up file is deleted.
export const setEnhancedPhoto = mutation({
  args: {
    device: v.string(),
    id: v.id("items"),
    side: photoSide,
    enhancedImageId: v.id("_storage"),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const owner = ownerOf(args.device)
    const found = await ctx.db.get("items", args.id)
    const item = owns(found, owner) ? found : null
    const original = item ? originalOf(item, args.side) : undefined
    if (!item || !original) {
      // The piece was deleted, or lost that photo, while the clean-up ran, so
      // there's nothing to attach it to. The new file isn't deleted here: its
      // id comes from the caller, and with more than one closet in storage a
      // caller-supplied id can't be trusted to be a file of theirs.
      return null
    }
    const previous = args.side === "front" ? item.frontEnhancedImageId : item.backEnhancedImageId
    if (previous === args.enhancedImageId) return null
    // Only one just uploaded, that nothing else has (convex/files.ts).
    await claimUploads(ctx, owner, [args.enhancedImageId])
    if (previous && previous !== original) {
      await deleteFiles(ctx, [previous])
    }
    await ctx.db.patch(
      "items",
      args.id,
      args.side === "front"
        ? {
            frontImageId: args.enhancedImageId,
            frontOriginalImageId: original,
            frontEnhancedImageId: args.enhancedImageId,
          }
        : {
            backImageId: args.enhancedImageId,
            backOriginalImageId: original,
            backEnhancedImageId: args.enhancedImageId,
          }
    )
    return null
  },
})

// WRITE: switch which version of a cleaned-up photo is on show. Both files
// are kept, so this is free to flip back and forth. One that's still being
// made is shown, or isn't, once it's there.
export const showPhotoVersion = mutation({
  args: {
    id: v.id("items"),
    side: photoSide,
    version: v.union(v.literal("ORIGINAL"), v.literal("ENHANCED")),
    device: v.string(),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const item = await ctx.db.get("items", args.id)
    if (!owns(item, ownerOf(args.device))) return null
    await showOnceMade(ctx, item._id, args.side, args.version === "ENHANCED")
    const target =
      args.side === "front"
        ? args.version === "ORIGINAL"
          ? item.frontOriginalImageId
          : item.frontEnhancedImageId
        : args.version === "ORIGINAL"
          ? item.backOriginalImageId
          : item.backEnhancedImageId
    if (!target) return null
    await ctx.db.patch(
      "items",
      args.id,
      args.side === "front" ? { frontImageId: target } : { backImageId: target }
    )
    return null
  },
})

export const saveAnalysis = internalMutation({
  args: {
    id: v.id("items"),
    silhouette: v.string(),
    material: v.string(),
    primaryColor: v.object({ hex: v.string(), name: v.string() }),
    // Only ever sent when the item had no name at analysis time (see
    // needsName in convex/analyze.ts) — left optional and only patched
    // when actually provided, so re-running analysis never overwrites a
    // name someone typed by hand, in the Add Item form or the edit menu.
    name: v.optional(v.string()),
    // Left optional and only patched when actually provided (see below) so
    // re-running analysis can't silently wipe out colors you set manually
    // via the edit menu.
    colors: v.optional(v.array(v.object({ hex: v.string(), name: v.string() }))),
    colorShade: v.optional(v.string()),
    // Only ever sent for SHOES items (see convex/analyze.ts) — left optional
    // and only patched when actually provided, so re-running analysis for a
    // non-footwear item (or an older run) can't accidentally wipe out a
    // previously-set flip flag.
    needsFlip: v.optional(v.boolean()),
    // Pants only: whether they have visible belt loops (see the schema).
    // Only patched when sent.
    beltLoops: v.optional(v.boolean()),
    // The AI's brand guess — just the brand ("Nike", "New Era"), never a
    // specific product/model (see wantsBrand in convex/analyze.ts). Only
    // ever sent for in-scope categories, and ALWAYS sent (even as "")
    // whenever it is, unlike the other optional fields here. An empty
    // string is treated as "actively clear any previous guess" (see the
    // patch below), not "leave it alone" — re-analysis reflects the LATEST
    // attempt's confidence rather than preserving a possibly-stale answer
    // from an earlier run.
    brand: v.optional(v.string()),
    // ABOUT on the piece's page (see the schema). Always sent; "" clears an
    // old one when this analysis didn't write a usable one.
    description: v.optional(v.string()),
    // Its style tags (convex/pieceTags.ts), resolved to the list. Always
    // sent by analysis; [] when none fitted.
    tags: v.optional(v.array(v.string())),
    complementaryColors: v.array(
      v.object({
        category: v.optional(v.string()),
        hex: v.string(),
        name: v.string(),
        // See the schema — strongest-first pairing tier ("EXCELLENT" |
        // "STRONG" | "GOOD"). Optional here so an older caller that doesn't
        // send it still validates.
        tier: v.optional(v.string()),
      })
    ),
    // Fragrance-only analysis (see the schema for full field notes). Sent
    // ONLY for ACCESSORIES/FRAGRANCES items and left undefined for every
    // other category, so the patch below leaves these untouched rather than
    // writing empty structures onto items they make no sense for — same
    // optional-and-only-patched-when-provided convention as needsFlip.
    // Accepts an explicit null, unlike the others here. Analysis sends null
    // when it identified the fragrance but honestly doesn't recall its
    // published note pyramid (see resolveFragranceProfile in
    // convex/analyze.ts) — that's a real answer, and it CLEARS any stored
    // notes rather than leaving an earlier, possibly-invented pyramid in
    // place. undefined still means "not in scope, don't touch".
    fragranceNotes: v.optional(
      v.union(
        v.null(),
        v.object({
          top: v.array(v.string()),
          middle: v.array(v.string()),
          base: v.array(v.string()),
        })
      )
    ),
    longevity: v.optional(v.string()),
    projectionTime: v.optional(v.string()),
    projection: v.optional(v.string()),
    whenToApply: v.optional(
      v.object({
        timeOfDay: v.array(v.string()),
        season: v.array(v.string()),
        temperature: v.array(v.string()),
        setting: v.array(v.string()),
        outfit: v.array(v.string()),
      })
    ),
  },
  handler: async (ctx, args) => {
    await ctx.db.patch(args.id, {
      silhouette: args.silhouette,
      material: args.material,
      primaryColor: args.primaryColor,
      ...(args.name !== undefined ? { name: args.name } : {}),
      ...(args.colors !== undefined ? { colors: args.colors } : {}),
      ...(args.colorShade !== undefined ? { colorShade: args.colorShade } : {}),
      ...(args.needsFlip !== undefined ? { needsFlip: args.needsFlip } : {}),
      ...(args.beltLoops !== undefined ? { beltLoops: args.beltLoops } : {}),
      // Explicitly setting a key to `undefined` in a Convex patch clears
      // that field (removes it), unlike omitting the key entirely (which
      // leaves it untouched) — args.brand || undefined turns "" into that
      // clearing `undefined`, while still only including the key at all
      // when the category was in scope (args.brand !== undefined upstream,
      // i.e. analyze.ts actually sent something).
      //
      // `productId` rides along in the same branch purely to retire the
      // deprecated field it replaced (see convex/schema.ts): any in-scope
      // item that still carries an old "Nike Air Force 1"-style value gets
      // it cleared the next time it's analyzed, so the leftover data drains
      // away on its own instead of sitting around looking current. It is
      // unconditionally cleared rather than conditionally, because there is
      // no case where keeping it is right once `brand` is authoritative.
      ...(args.brand !== undefined
        ? { brand: args.brand || undefined, productId: undefined }
        : {}),
      ...(args.description !== undefined ? { description: args.description || undefined } : {}),
      ...(args.tags !== undefined ? { tags: args.tags } : {}),
      complementaryColors: args.complementaryColors,
      // `?? undefined` is the clearing step: setting a key to undefined in a
      // Convex patch removes the field, so an explicit null from analysis
      // wipes stale notes, while omitting the key entirely (undefined arg)
      // leaves whatever's stored untouched.
      ...(args.fragranceNotes !== undefined
        ? { fragranceNotes: args.fragranceNotes ?? undefined }
        : {}),
      ...(args.longevity !== undefined ? { longevity: args.longevity } : {}),
      ...(args.projectionTime !== undefined ? { projectionTime: args.projectionTime } : {}),
      ...(args.projection !== undefined ? { projection: args.projection } : {}),
      ...(args.whenToApply !== undefined ? { whenToApply: args.whenToApply } : {}),
      analyzedAt: Date.now(),
    })
  },
})