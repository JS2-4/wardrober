"use node"

import { internalAction } from "./_generated/server"
import { internal } from "./_generated/api"
import { v } from "convex/values"
import { decodePng, isPng, lightness } from "./lookImages"

// The closet's COLOR sort goes by how light each piece's photo actually is,
// lightest first, rather than by the colour names AI gave it, so a closet
// reads white to black down each type. Measured on the server from the photo
// on the tile, once per photo (measureTones in convex/items.ts asks for the
// pieces that need it).
export const measureTone = internalAction({
  args: { id: v.id("items"), photo: v.id("_storage") },
  returns: v.null(),
  handler: async (ctx, args) => {
    const blob = await ctx.storage.get(args.photo)
    // Every photo the closet makes is a PNG; one that isn't, or is gone, is
    // marked measured without a tone, so it isn't asked about again.
    const bytes = blob ? new Uint8Array(await blob.arrayBuffer()) : null
    let tone: number | null = null
    if (bytes && isPng(bytes)) {
      try {
        tone = lightness(decodePng(bytes))
      } catch (error) {
        console.warn("Couldn't measure a photo's tone:", error)
      }
    }
    await ctx.runMutation(internal.items.saveTone, { id: args.id, photo: args.photo, tone: tone ?? undefined })
    return null
  },
})
