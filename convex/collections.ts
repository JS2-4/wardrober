import { mutation, query } from "./_generated/server"
import { ConvexError, v } from "convex/values"
import type { Id } from "./_generated/dataModel"
import { checkRoom, ownerOf, owns } from "./device"

// Collections of outfits you make and name yourself: + OTHER under
// COLLECTIONS on the outfits page, below the ones made from each outfit's
// style (app/outfits/collections.ts). You pick their outfits when you make
// one, change them from its ••• menu, or add an outfit to one from its
// card's. Only ever one device's own, like everything else.

// How long a collection's name can be.
export const LONGEST_NAME = 30

// Yours, oldest first (the order they're listed in), each with the outfits
// in it that are still there.
export const getCollections = query({
  args: { device: v.string() },
  handler: async (ctx, args) => {
    const owner = ownerOf(args.device)
    const collections = await ctx.db
      .query("collections")
      .withIndex("by_owner", (q) => q.eq("owner", owner))
      .collect()
    return await Promise.all(
      collections
        .sort((a, b) => a.createdAt - b.createdAt)
        .map(async (collection) => {
          const outfits = await Promise.all(collection.outfitIds.map((id) => ctx.db.get(id)))
          return {
            _id: collection._id,
            name: collection.name,
            createdAt: collection.createdAt,
            outfitIds: collection.outfitIds.filter((_, i) => owns(outfits[i], owner)),
          }
        })
    )
  },
})

// Makes a collection (no id), or changes one's name and outfits. A name's
// needed, and one you haven't used for another; outfits that aren't yours
// are left out.
export const saveCollection = mutation({
  args: {
    device: v.string(),
    id: v.optional(v.id("collections")),
    name: v.string(),
    outfitIds: v.array(v.id("outfits")),
  },
  returns: v.id("collections"),
  handler: async (ctx, args) => {
    const owner = ownerOf(args.device)
    const name = args.name.replace(/\s+/g, " ").trim().slice(0, LONGEST_NAME)
    if (!name) throw new ConvexError("Give the collection a name")
    if (args.id) {
      const existing = await ctx.db.get(args.id)
      if (!owns(existing, owner)) throw new ConvexError("Collection not found")
    }
    const others = await ctx.db
      .query("collections")
      .withIndex("by_owner", (q) => q.eq("owner", owner))
      .collect()
    if (others.some((other) => other._id !== args.id && other.name.toLowerCase() === name.toLowerCase())) {
      throw new ConvexError(`You already have a collection called ${name}`)
    }

    const outfitIds: Id<"outfits">[] = []
    for (const id of args.outfitIds) {
      if (outfitIds.includes(id)) continue
      if (owns(await ctx.db.get(id), owner)) outfitIds.push(id)
    }

    if (args.id) {
      await ctx.db.patch("collections", args.id, { name, outfitIds })
      return args.id
    }
    await checkRoom(ctx, "collections", owner)
    return await ctx.db.insert("collections", { name, outfitIds, createdAt: Date.now(), owner })
  },
})

// Puts an outfit in one of your collections, or takes it out: ADD TO
// COLLECTION on an outfit's card, and REMOVE FROM COLLECTION inside one.
export const setInCollection = mutation({
  args: { device: v.string(), id: v.id("collections"), outfitId: v.id("outfits"), inIt: v.boolean() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const owner = ownerOf(args.device)
    const collection = await ctx.db.get(args.id)
    if (!owns(collection, owner)) throw new ConvexError("Collection not found")
    if (!owns(await ctx.db.get(args.outfitId), owner)) throw new ConvexError("Outfit not found")
    const without = collection.outfitIds.filter((id) => id !== args.outfitId)
    await ctx.db.patch("collections", args.id, { outfitIds: args.inIt ? [...without, args.outfitId] : without })
    return null
  },
})

// Deletes one of your collections. Its outfits stay.
export const deleteCollection = mutation({
  args: { device: v.string(), id: v.id("collections") },
  returns: v.null(),
  handler: async (ctx, args) => {
    const collection = await ctx.db.get(args.id)
    if (!owns(collection, ownerOf(args.device))) return null
    await ctx.db.delete(args.id)
    return null
  },
})
