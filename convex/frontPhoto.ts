"use node"

import { internalAction } from "./_generated/server"
import { v } from "convex/values"
import { decodePng, encodePng, lightness } from "./lookImages"

// A piece's finished front photo, as it's shown to Google beside the photo of
// its back, for the two to match (convex/enhancements.ts). It's a cut-out,
// and see-through is anyone's guess to a model, black as like as not: so it's
// put on the kind of backdrop it was made on, white, or mid-grey for a piece
// that white would swallow. By way of storage, since it can be more than one
// function may hand another; whoever asks deletes it.

const [WHITE, GREY] = [255, 0x8c]
/** How light a piece is to go on grey, 0 to 100. */
const PALE = 82

export const onBackdrop = internalAction({
  args: { photo: v.id("_storage") },
  returns: v.union(v.id("_storage"), v.null()),
  handler: async (ctx, args) => {
    const file = await ctx.storage.get(args.photo)
    if (!file) return null
    const { width, height, data } = decodePng(new Uint8Array(await file.arrayBuffer()))
    const behind = (lightness({ width, height, data }) ?? 0) > PALE ? GREY : WHITE
    const flat = new Uint8Array(width * height * 3)
    for (let i = 0, at = 0; i < data.length; i += 4) {
      const alpha = data[i + 3] / 255
      for (let c = 0; c < 3; c++) flat[at++] = Math.round(data[i + c] * alpha + behind * (1 - alpha))
    }
    return await ctx.storage.store(new Blob([new Uint8Array(encodePng({ width, height, data: flat }))], { type: "image/png" }))
  },
})
