"use node"

import { internalAction, type ActionCtx } from "./_generated/server"
import { internal } from "./_generated/api"
import type { Id } from "./_generated/dataModel"
import { v } from "convex/values"
import { decodeBase64, describeFailure, imageType, multipartBody, subjectOf, type CloudflareReply } from "./enhance"
import {
  cutout,
  encodePng,
  isPng,
  layOut,
  lookStyleExample,
  outfitModelSketch,
  MAX_SIDE,
  type Accessories,
  type Cutout,
} from "./lookImages"
import { cloudflareKeys, LOOK_NOT_SET_UP } from "./outfits"

// An outfit's picture: the outfit builder's model, in its exact stance,
// wearing the outfit's own pieces, in greys, drawn the way the builder draws
// its model in the dark (white lines with a soft glow, on black). The model
// wears what the outfit has and nothing else: the drawing it's posed on
// leaves off any hat, bag or chain the outfit doesn't have.
// The outfits page shows it as the outfit's icon. Made when an outfit is
// saved (outfits.createOutfit), again on request from the outfit's page, and
// once for outfits saved before there were pictures or whose picture is of an
// older kind (outfits.makeMissingLooks).
//
// It's Cloudflare's FLUX.2 [klein] 4B, the same model and account as ENHANCE
// PHOTOS (convex/enhance.ts), which takes up to four pictures to work from,
// each under 512px:
//
//   1. the builder's drawing as it shows in the dark: the figure, its stance,
//      and where it stands in the picture
//   2. an example of the finished drawing: the outfits mockup's figure
//      (public/outfit-model/look-style.png), whole and the size it is in
//      the mockup, with its cap taken off so the cap isn't copied too. Cut
//      off below the cap instead (headless, and enlarged to fill the
//      frame), it stopped being followed, and the pictures came out flat
//      whatever they were told
//   3. the clothes: shirt, hoodie, jacket and pants
//   4. the footwear, with any hat, chain and bag
//
// Every piece is cropped out of its photo's transparent margin and put on
// white first (convex/lookImages.ts).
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
// At 512x1024 it's two 512px output tiles and four input tiles, about 75 of
// the 10,000 "neurons" Workers AI gives free each day, so well over 100
// pictures a day cost nothing (shared with ENHANCE PHOTOS).
const MODEL = "@cf/black-forest-labs/flux-2-klein-4b"
const WIDTH = 512
const HEIGHT = 1024
// The drawing's canvas: the picture's shape, under 512px.
const POSE_WIDTH = 255
const POSE_HEIGHT = 510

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

// What a piece is, in a few words beyond its photo: "sleeveless, black
// nylon, boxy, cropped". Each photo is small in its picture of pieces, and
// the drawing is always in a sleeved jacket, the style example in another:
// told only "the vest", the model could draw either of those instead. Two
// colours and the first two words of the cut at most, as the prompt's near
// as long as the model reads.
function described(piece: Piece): string {
  const fabric = [(piece.colors ?? []).slice(0, 2).join(" and "), piece.material].filter(Boolean).join(" ")
  const cut = (piece.silhouette ?? "").split(",").slice(0, 2).join(",")
  return [piece.subcategory === "VESTS" ? "sleeveless" : "", fabric, cut]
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

// Which of the drawing's accessories the outfit has: a hat, a bag (the
// drawing's slung over the shoulder) and a chain.
function accessoriesOf(pieces: Piece[]): Accessories {
  const has = (subcategory: string) => pieces.some((piece) => piece.subcategory === subcategory)
  return { hat: has("HATS"), bag: has("BAGS"), chain: has("JEWELRY") }
}

// The pieces in the pictures they're shown in, after the drawing and the
// example: the clothes, inner layer to outer and then the pants; then the
// footwear and any accessories.
function groups(pieces: Piece[]): Piece[][] {
  const clothes = ["SHIRT", "OUTERWEAR 1", "OUTERWEAR 2", "PANTS"].flatMap((slot) =>
    pieces.filter((piece) => piece.slot === slot)
  )
  const feetAndExtras = [
    ...pieces.filter((piece) => piece.slot === "FOOTWEAR"),
    ...pieces.filter((piece) => piece.slot === "ACCESSORY"),
  ]
  return [clothes, feetAndExtras].filter((group) => group.length > 0)
}

// The number the first picture of pieces goes by in the prompt: images 1 and
// 2 are the drawing and the example.
const FIRST_PIECES = 3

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
    "Image 1 is a line drawing of a standing figure, in glowing white lines on black.",
    "Image 2 is an example of the finished drawing style.",
    ...pictures,
    // An edit of the drawing, so the drawing is the layout: see the top of
    // this file. Every part of the stance named, as the model kept the
    // general idea and lost the rest when it was only asked for "the pose".
    "Redraw image 1 as a finished illustration in the style of image 2.",
    "Keep the figure from image 1 exactly as it is drawn: the same faceless figure, pose, leg and foot positions, arm and hand positions, head angle and proportions, at the same size and in the same place in the picture.",
    `Dress it in ${worn.join("; ")}.`,
    "Take only the drawing style from image 2, not its figure, pose or clothes.",
    // Fidelity at length, as for ENHANCE PHOTOS: the picture is only any use
    // if every piece in it is still recognisably yours.
    "Draw every piece with the shape, cut, fit, folds, details, graphics and logos it has in its photo, in the style of image 2:",
    // Image 2's own greys, word for word as the grey pictures (LOOK_VERSION 2
    // in convex/outfits.ts) had them, which is the look that's wanted.
    "monochrome, in charcoal and grey tones, lighter pieces in lighter greys, with thin, softly glowing white outlines and contour lines and a soft white rim light.",
    `Replace the clothes drawn in image 1: the figure wears the pieces listed and nothing else${layersLeftOff(all)}${hasHat ? "" : ", its head is bare"}${hasBag ? "" : ", and it carries no bag, its raised hand holding nothing"}.`,
    "Pure black background with nothing else in the picture.",
    "No colour, no face, no hair, no captions, labels or watermarks.",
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
  const pose = outfitModelSketch(POSE_WIDTH, POSE_HEIGHT, accessoriesOf(ready.map(({ piece }) => piece)))
  for (const picture of [pose, ...shown]) {
    if (picture.width > MAX_SIDE || picture.height > MAX_SIDE) throw new Error("A picture for the model came out too big")
  }

  const { body, contentType } = multipartBody(
    { prompt: lookPrompt(shown), width: String(WIDTH), height: String(HEIGHT) },
    [
      { name: "input_image_0", filename: "pose.png", type: "image/png", bytes: encodePng(pose) },
      { name: "input_image_1", filename: "style.png", type: "image/png", bytes: lookStyleExample() },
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
