"use node"

import { internalAction, type ActionCtx } from "./_generated/server"
import { internal } from "./_generated/api"
import type { Id } from "./_generated/dataModel"
import { v } from "convex/values"
import { decodeBase64, describeFailure, imageType, multipartBody, subjectOf, type CloudflareReply } from "./enhance"
import { cutout, encodePng, isPng, layOut, outfitModelSketch, MAX_SIDE, type Cutout } from "./lookImages"

// An outfit's picture: a faceless white mannequin in the pose of the outfit
// builder's line drawing, wearing the outfit's own pieces, as a studio
// product photo. The outfits page shows it as the outfit's icon. Made when
// an outfit is saved (outfits.createOutfit), again on request from the
// outfit's page, and once for outfits saved before there were pictures
// (outfits.makeMissingLooks).
//
// It's Cloudflare's FLUX.2 [klein] 4B, the same model and account as ENHANCE
// PHOTOS (convex/enhance.ts), which takes up to four pictures to work from,
// each under 512px:
//
//   1. the drawing: the body and the pose
//   2. the tops, inner to outer layer (shirt, hoodie, jacket)
//   3. the pants
//   4. the footwear, with any hat, chain and bag
//
// so that the pieces most alike in shape share a picture and the pants,
// the tallest, get one of their own. Every piece is cropped out of its
// photo's transparent margin and put on white first (convex/lookImages.ts).
//
// At 768x1024 it's four 512px output tiles and four input tiles, about 125
// of the 10,000 "neurons" Workers AI gives free each day, so some 80
// pictures a day cost nothing (shared with ENHANCE PHOTOS).
const MODEL = "@cf/black-forest-labs/flux-2-klein-4b"
const WIDTH = 768
const HEIGHT = 1024

// What an outfit is made of, as outfits.forAI gives it.
type Piece = {
  slot: string
  category: string
  subcategory?: string
  frontImageId?: Id<"_storage">
}

// Where a piece goes on the mannequin, beyond what it is.
function wornAs(piece: Piece, pieces: Piece[]): string {
  const noun = (slot: string) => {
    const found = pieces.find((other) => other.slot === slot)
    return found ? subjectOf(found.category, found.subcategory) : null
  }
  const under = noun("OUTERWEAR 1")
  const over = noun("OUTERWEAR 2")
  switch (piece.slot) {
    case "SHIRT":
      return under || over ? "as the inner layer" : ""
    case "OUTERWEAR 1":
      return over ? `over the ${noun("SHIRT") ?? "top"} and under the ${over}` : "as the outer layer"
    case "OUTERWEAR 2":
      return "as the outer layer, over everything else"
    case "FOOTWEAR":
      return "on its feet"
  }
  switch (piece.subcategory) {
    case "HATS":
      return "on its head"
    case "JEWELRY":
      return "around its neck"
    case "BAGS":
      return "over its shoulder"
    case "SUNGLASSES":
      return "on its face"
    case "BELTS":
      return "around its waist"
  }
  return ""
}

// The pieces in the pictures they're shown in, in the order the pictures go.
function groups(pieces: Piece[]): Piece[][] {
  const tops = ["SHIRT", "OUTERWEAR 1", "OUTERWEAR 2"]
    .map((slot) => pieces.find((piece) => piece.slot === slot))
    .filter((piece): piece is Piece => piece !== undefined)
  const pants = pieces.filter((piece) => piece.slot === "PANTS")
  const feetAndExtras = [
    ...pieces.filter((piece) => piece.slot === "FOOTWEAR"),
    ...pieces.filter((piece) => piece.slot === "ACCESSORY"),
  ]
  return [tops, pants, feetAndExtras].filter((group) => group.length > 0)
}

/**
 * What the model is told. `shown` is each picture after the drawing, with the
 * pieces in it and where each one is ("on the left").
 */
export function lookPrompt(shown: { pieces: Piece[]; positions: string[] }[]): string {
  const all = shown.flatMap((picture) => picture.pieces)
  const pictures = shown.map((picture, i) => {
    const things = picture.pieces.map((piece, j) => {
      const where = picture.positions[j]
      return `the ${subjectOf(piece.category, piece.subcategory)}${where ? ` (${where})` : ""}`
    })
    const list = things.length === 1 ? things[0] : `${things.slice(0, -1).join(", ")} and ${things.at(-1)}`
    return `Image ${i + 2} shows ${list}.`
  })
  const worn = shown.flatMap((picture, i) =>
    picture.pieces.map((piece) => {
      const how = wornAs(piece, all)
      return `the ${subjectOf(piece.category, piece.subcategory)} from image ${i + 2}${how ? `, ${how}` : ""}`
    })
  )
  const hasHat = all.some((piece) => piece.subcategory === "HATS")
  const hasBag = all.some((piece) => piece.subcategory === "BAGS")
  return [
    "Image 1 is a pencil sketch of a standing figure. It only shows the pose and the body's proportions.",
    ...pictures,
    "Make a full-length studio product photo of a faceless, matte white mannequin standing in exactly the pose of the figure in image 1, with the same proportions,",
    `wearing ${worn.join("; ")}.`,
    // Fidelity at length, as for ENHANCE PHOTOS: the picture is only any use
    // if every piece in it is still recognisably yours.
    "Every piece must look exactly as in its photo: the same colours, fabric and texture, prints, graphics, logos, text, stitching and details, worn naturally with realistic folds.",
    `Ignore the clothes, cap and bag drawn in the sketch: the mannequin wears only the pieces listed${hasHat ? "" : ", its head is bare"}${hasBag ? "" : ", and it carries no bag"}.`,
    "Show the whole mannequin from head to feet, centred, on a plain pure white background in soft, even studio lighting.",
    "No face, no hair, no skin, no props, no other people, and no captions or watermarks.",
  ].join(" ")
}

// Cloudflare's answer, tried twice when the trouble is on its side (5xx, or
// no answer at all), since a picture made in the background has nobody
// waiting to press TRY AGAIN.
async function askCloudflare(accountId: string, token: string, body: Uint8Array<ArrayBuffer>, contentType: string) {
  let last = ""
  for (let attempt = 1; attempt <= 2; attempt++) {
    let response: Response
    try {
      response = await fetch(
        `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(accountId)}/ai/run/${MODEL}`,
        {
          method: "POST",
          headers: { Authorization: `Bearer ${token}`, "Content-Type": contentType },
          body,
          signal: AbortSignal.timeout(120_000),
        }
      )
    } catch (error) {
      last = `Couldn't reach Cloudflare (${error instanceof Error ? error.message : String(error)})`
      continue
    }
    const text = await response.text()
    let reply: CloudflareReply | null = null
    try {
      reply = JSON.parse(text) as CloudflareReply
    } catch {
      reply = null
    }
    if (response.ok && reply && reply.success !== false) {
      const image = reply.result?.image
      if (typeof image !== "string" || image.length === 0) throw new Error("Cloudflare answered without a picture")
      return decodeBase64(image)
    }
    last = describeFailure(response.status, reply, text, "outfit picture")
    if (response.status < 500) break
  }
  throw new Error(last)
}

async function makePicture(ctx: ActionCtx, id: Id<"outfits">): Promise<Id<"_storage"> | null> {
  const accountId = process.env.CLOUDFLARE_ACCOUNT_ID
  const token = process.env.CLOUDFLARE_API_TOKEN
  if (!accountId || !token) {
    throw new Error(
      "Outfit pictures aren't set up yet. Run: npx convex env set CLOUDFLARE_ACCOUNT_ID <id> and npx convex env set CLOUDFLARE_API_TOKEN <token>"
    )
  }

  const outfit = await ctx.runQuery(internal.outfits.forAI, { id })
  // Deleted since: nothing to do, and nothing to say.
  if (!outfit) return null

  // Each piece's photo, cropped to the piece. A piece with no photo, or one
  // that can't be read, is left out rather than failing the whole picture.
  const ready: { piece: Piece; cut: Cutout }[] = []
  for (const piece of outfit.pieces) {
    // A fragrance is in some older outfits, and isn't something you wear.
    if (!piece.frontImageId || piece.subcategory === "FRAGRANCES") continue
    const blob = await ctx.storage.get(piece.frontImageId)
    if (!blob) continue
    const bytes = new Uint8Array(await blob.arrayBuffer())
    if (!isPng(bytes)) continue
    const cut = cutout(bytes)
    if (cut) ready.push({ piece, cut })
  }
  if (ready.length === 0) throw new Error("None of this outfit's pieces has a photo to make its picture from")

  const shown = groups(ready.map(({ piece }) => piece)).map((pieces) => {
    const { image, positions } = layOut(pieces.map((piece) => ready.find((entry) => entry.piece === piece)!.cut))
    return { pieces, positions, png: encodePng(image), width: image.width, height: image.height }
  })
  const sketch = outfitModelSketch()
  for (const picture of [sketch, ...shown]) {
    if (picture.width > MAX_SIDE || picture.height > MAX_SIDE) throw new Error("A picture for the model came out too big")
  }

  const { body, contentType } = multipartBody(
    { prompt: lookPrompt(shown), width: String(WIDTH), height: String(HEIGHT) },
    [
      { name: "input_image_0", filename: "pose.png", type: "image/png", bytes: encodePng(sketch) },
      ...shown.map((picture, i) => ({
        name: `input_image_${i + 1}`,
        filename: `pieces-${i + 1}.png`,
        type: "image/png",
        bytes: picture.png,
      })),
    ]
  )
  const bytes = await askCloudflare(accountId, token, body, contentType)
  return await ctx.storage.store(new Blob([bytes], { type: imageType(bytes) }))
}

export const makeLook = internalAction({
  args: { id: v.id("outfits") },
  returns: v.null(),
  handler: async (ctx, args): Promise<null> => {
    let storageId: Id<"_storage"> | null
    try {
      storageId = await makePicture(ctx, args.id)
    } catch (error) {
      console.error(error)
      await ctx.runMutation(internal.outfits.lookFailed, {
        id: args.id,
        error: error instanceof Error ? error.message : String(error),
      })
      return null
    }
    if (storageId) await ctx.runMutation(internal.outfits.saveLook, { id: args.id, storageId })
    return null
  },
})
