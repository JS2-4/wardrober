"use node"

import { internalAction, type ActionCtx } from "./_generated/server"
import { internal } from "./_generated/api"
import type { Id } from "./_generated/dataModel"
import { v } from "convex/values"
import { decodeBase64, describeFailure, imageType, multipartBody, subjectOf, type CloudflareReply } from "./enhance"
import { cutout, encodePng, isPng, layOut, outfitModelSketch, MAX_SIDE, type Accessories, type Cutout } from "./lookImages"
import { cloudflareKeys, LOOK_NOT_SET_UP } from "./outfits"
import { messageOf, spendAi } from "./aiBudget"

// An outfit's picture: the outfit builder's model, in its exact stance,
// wearing the outfit's own pieces, as a line drawing like the builder's own
// in the dark (thin white lines with a soft glow, on black). The model
// wears what the outfit has and nothing else: the drawing it's posed on
// leaves off any hat, bag or chain the outfit doesn't have.
// The outfits page shows it as the outfit's icon. Made when an outfit is
// saved (outfits.createOutfit), again on request from the outfit's page, and
// once for outfits saved before there were pictures or whose picture is of an
// older kind (outfits.makeMissingLooks).
//
// It's Cloudflare's FLUX.2 [klein] 9B, the same model and account as ENHANCE
// PHOTOS (convex/enhance.ts). It takes up to four pictures to work from,
// each under 512px:
//
//   1. the builder's drawing as it shows in the dark: the figure, its stance,
//      and where it stands in the picture. The only figure the model's
//      shown, so that it's the same figure in every outfit's picture: there
//      was a second, an example of the finished look from the outfits mockup,
//      but it stood differently (both hands in its pockets), and the model
//      mixed the two, once into a figure with three arms
//   2. the top half: shirt, hoodie and jacket
//   3. the pants and footwear
//   4. any hat, chain and bag
//
// Every piece is cropped out of its photo's transparent margin and put on
// white first (convex/lookImages.ts).
//
// Every outfit's picture is made from the same seed, so that the model
// comes out the same way from one to the next, except a REGENERATE of a
// picture that's already the latest kind: that's for a different one.
//
// The drawing goes on a canvas the same shape as the picture asked for, and
// the model is told to redraw it rather than to draw something like it: an
// edit keeps the layout of the picture it starts from, where a new picture
// only borrows from it, and the stance drifted.
//
// The picture is white on black, and the pages blend it into theirs
// (LOOK_BLEND in components/OutfitModel.tsx), so it has no background of its
// own in either theme.
//
// The 9B is priced by the megapixel, the first one (1024x1024) at about
// 1,364 of the 10,000 "neurons" Workers AI gives free each day, whatever
// the picture's size up to that, and the pictures it's given at about 182 a
// megapixel. So the picture's as big as fits in the first megapixel at its
// shape, 704x1408, and costs about 1,500 neurons: about six a day for
// nothing, shared with ENHANCE PHOTOS. One that's turned away for the day
// is asked for again after midnight UTC (outfits.makeMissingLooks). The 4B
// was about 75 a picture, but drew a rougher figure.
const MODEL = "@cf/black-forest-labs/flux-2-klein-9b"
const WIDTH = 704
const HEIGHT = 1408
// The drawing's canvas: the picture's shape, under 512px.
const POSE_WIDTH = 255
const POSE_HEIGHT = 510
// The seed every outfit's picture is made from (see above).
export const LOOK_SEED = 20261208

// What an outfit is made of, as outfits.forAI gives it.
type Piece = {
  slot: string
  category: string
  subcategory?: string
  frontImageId?: Id<"_storage">
  // What analysis found: colour names (most prominent first), the fabric
  // ("nylon") and the cut ("boxy, cropped").
  colors?: string[]
  material?: string
  silhouette?: string
}

// What a piece is, in a few words beyond its photo: "sleeveless, nylon,
// boxy, cropped". Each photo is small in its picture of pieces, and the
// drawing is always in a sleeved jacket: told only "the vest", the model
// could draw that instead. Not its colours, as the picture's a line drawing
// with nothing filled in; and the first two words of the cut at most, as the
// prompt's near as long as the model reads.
function described(piece: Piece): string {
  const cut = (piece.silhouette ?? "").split(",").slice(0, 2).join(",")
  return [piece.subcategory === "VESTS" ? "sleeveless" : "", piece.material ?? "", cut]
    .map((part) => part.trim().toLowerCase())
    .filter(Boolean)
    .join(", ")
}

// Which of the drawing's own layers the outfit hasn't got. The drawing is
// always in a hoodie with a jacket over it, and like the cap, what's drawn
// tends to be drawn again unless it's ruled out by name.
function layersLeftOff(pieces: Piece[]): string {
  const layers = pieces.filter((piece) => piece.slot === "OUTERWEAR 1" || piece.slot === "OUTERWEAR 2")
  const hooded = layers.some((piece) => piece.subcategory === "HOODIES")
  if (layers.length === 0) {
    const shirt = pieces.find((piece) => piece.slot === "SHIRT")
    return `, with no hoodie or jacket over the ${shirt ? subjectOf(shirt.category, shirt.subcategory) : "top"}`
  }
  if (layers.length === 1) {
    return hooded ? ", with no jacket over the hoodie" : `, with no hoodie under the ${subjectOf(layers[0].category, layers[0].subcategory)}`
  }
  return hooded ? "" : ", with no hood"
}

// Where a piece goes on the figure, beyond what it is.
function wornAs(piece: Piece, pieces: Piece[]): string {
  const noun = (slot: string) => {
    const found = pieces.find((other) => other.slot === slot)
    return found ? subjectOf(found.category, found.subcategory) : null
  }
  const base = noun("LONG SLEEVE")
  const under = noun("OUTERWEAR 1")
  const over = noun("OUTERWEAR 2")
  switch (piece.slot) {
    case "SHIRT":
      return [base ? "over the long-sleeved top" : "", under || over ? "as the inner layer" : ""].filter(Boolean).join(", ")
    case "LONG SLEEVE":
      return `under the ${noun("SHIRT") ?? "top"}, with its sleeves showing`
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
    case "SCARVES":
      return "around its neck"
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

// Which of the drawing's accessories the outfit has: a hat, a bag (the
// drawing's slung over the shoulder) and a chain.
function accessoriesOf(pieces: Piece[]): Accessories {
  const has = (subcategory: string) => pieces.some((piece) => piece.subcategory === subcategory)
  return { hat: has("HATS"), bag: has("BAGS"), chain: has("JEWELRY") }
}

// The pieces in the pictures they're shown in, after the drawing: the top
// half, inner layer to outer; the pants and footwear; any accessories. Three
// pictures, so each piece is bigger in its picture than in two.
function groups(pieces: Piece[]): Piece[][] {
  const inSlots = (slots: string[]) => slots.flatMap((slot) => pieces.filter((piece) => piece.slot === slot))
  return [inSlots(["LONG SLEEVE", "SHIRT", "OUTERWEAR 1", "OUTERWEAR 2"]), inSlots(["PANTS", "FOOTWEAR"]), inSlots(["ACCESSORY"])].filter(
    (group) => group.length > 0
  )
}

// The number the first picture of pieces goes by in the prompt: image 1 is
// the drawing.
const FIRST_PIECES = 2

/**
 * What the model is told. `shown` is each picture of pieces, with the pieces
 * in it and where each one is ("top left").
 */
export function lookPrompt(shown: { pieces: Piece[]; positions: string[] }[]): string {
  const all = shown.flatMap((picture) => picture.pieces)
  const pictures = shown.map((picture, i) => {
    const things = picture.pieces.map((piece, j) => {
      const where = picture.positions[j]
      return `the ${subjectOf(piece.category, piece.subcategory)}${where ? ` (${where})` : ""}`
    })
    const list = things.length === 1 ? things[0] : `${things.slice(0, -1).join(", ")} and ${things.at(-1)}`
    return `Image ${i + FIRST_PIECES} shows ${list}.`
  })
  const worn = shown.flatMap((picture, i) =>
    picture.pieces.map((piece) => {
      const what = described(piece)
      const how = wornAs(piece, all)
      return `the ${subjectOf(piece.category, piece.subcategory)}${what ? ` (${what})` : ""} from image ${i + FIRST_PIECES}${how ? `, ${how}` : ""}`
    })
  )
  const { hat: hasHat, bag: hasBag } = accessoriesOf(all)
  return [
    "Image 1 is a line drawing of a standing figure: thin, even white lines with a soft glow, on black, with nothing filled in.",
    ...pictures,
    // An edit of the drawing, so the drawing is the layout: see the top of
    // this file. And drawn the way the drawing is, as what's wanted is the
    // outfit builder's own model with the outfit on: told to finish it as
    // an illustration, shaded in greys, the model drew it in pencil, which
    // looked like a cartoon next to the builder's.
    "Redraw image 1 as the same line drawing, in exactly the same style: clean outlines only, in thin, even, softly glowing white lines as fine as image 1's, on a pure black background.",
    "No shading, no fills, no grey tones, no hatching and no texture: inside the lines everything stays black, as in image 1.",
    // Every part of the stance named, as the model kept the general idea and
    // lost the rest when it was only asked for "the pose".
    "Keep the figure from image 1 exactly as it is drawn: the same faceless figure, pose, leg and foot positions, arm and hand positions, head angle and proportions, at the same size and in the same place in the picture.",
    // Its limbs counted out, after a picture with a third arm: in the picture,
    // the left hand is the raised one.
    "It has two arms and two legs, no more: the hand on the left of the picture is raised to the chest, and the other is in the trouser pocket on the right of the picture.",
    "Its head stays exactly as image 1 draws it: an empty outline, black inside, with no face, ears or hair.",
    `Dress it in ${worn.join("; ")}.`,
    // Fidelity at length, as for ENHANCE PHOTOS: the picture is only any use
    // if every piece in it is still recognisably yours.
    "Draw every piece as outlines in the same white lines, with the shape, cut, fit, length, seams, pockets, folds, stripes, graphics and logos it has in its photo, the way image 1 draws its clothes.",
    `Replace the clothes drawn in image 1: the figure wears the pieces listed and nothing else${layersLeftOff(all)}${hasHat ? "" : ", its head is bare"}${hasBag ? "" : ", and it carries no bag, its raised hand holding nothing"}.`,
    "Nothing else in the picture: no colour, no captions, labels or watermarks.",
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

async function makePicture(ctx: ActionCtx, id: Id<"outfits">, reroll: boolean): Promise<Id<"_storage"> | null> {
  const keys = cloudflareKeys()
  if (!keys) throw new Error(LOOK_NOT_SET_UP)
  const { accountId, token } = keys

  const outfit = await ctx.runQuery(internal.outfits.forAI, { id })
  // Deleted since: nothing to do, and nothing to say.
  if (!outfit) return null

  // Each piece's photo, cropped to the piece. A piece with no photo, or one
  // that can't be read, is left out rather than failing the whole picture.
  const ready: { piece: Piece; cut: Cutout }[] = []
  for (const piece of outfit.pieces) {
    // A fragrance can be in an outfit (the builder's ACCESSORIES), but
    // there's nothing of it to see on the figure.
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
  const pose = outfitModelSketch(POSE_WIDTH, POSE_HEIGHT, accessoriesOf(ready.map(({ piece }) => piece)))
  for (const picture of [pose, ...shown]) {
    if (picture.width > MAX_SIDE || picture.height > MAX_SIDE) throw new Error("A picture for the model came out too big")
  }

  // One of the outfit's device's pictures for the day (convex/aiBudget.ts),
  // spent only once there's a picture to ask for.
  await spendAi(ctx, outfit.owner, "image")

  const seed = reroll ? Math.floor(Math.random() * 2 ** 31) : LOOK_SEED
  const { body, contentType } = multipartBody(
    { prompt: lookPrompt(shown), width: String(WIDTH), height: String(HEIGHT), seed: String(seed) },
    [
      { name: "input_image_0", filename: "pose.png", type: "image/png", bytes: encodePng(pose) },
      ...shown.map((picture, i) => ({
        name: `input_image_${i + FIRST_PIECES - 1}`,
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
  // reroll: a different picture of the same outfit, from a random seed.
  args: { id: v.id("outfits"), reroll: v.optional(v.boolean()) },
  returns: v.null(),
  handler: async (ctx, args): Promise<null> => {
    let storageId: Id<"_storage"> | null
    try {
      storageId = await makePicture(ctx, args.id, args.reroll ?? false)
    } catch (error) {
      console.error(error)
      await ctx.runMutation(internal.outfits.lookFailed, { id: args.id, error: messageOf(error) })
      return null
    }
    if (storageId) await ctx.runMutation(internal.outfits.saveLook, { id: args.id, storageId })
    return null
  },
})
