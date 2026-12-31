import { action, internalMutation, type ActionCtx } from "./_generated/server"
import { internal } from "./_generated/api"
import type { Id } from "./_generated/dataModel"
import { v } from "convex/values"
import { ownerOf } from "./device"
import { spendAi } from "./aiBudget"

// The AI half of ENHANCE PHOTOS: turns the photo someone took of a piece into
// a clean product photo with Google's Nano Banana 3, on the Gemini API. The
// rest of the pipeline — cutting out what comes back, and the plain cut-out
// it's kept beside — runs in the browser; see app/photoPipeline.ts.
//
// It's sent the photo as it was taken, not the cut-out, since taking out the
// background can take part of the piece with it (a pale sleeve, a drawstring).
// A piece from before those photos were kept only has its cut-out, so that's
// sent, on a plain backdrop.
//
// Nano Banana 3 edits an input image from a text instruction: here, into the
// flat-lay product photo a store would show of that side of the piece
// (buildPrompt), smoothed out and squared up. It replaced FLUX.2 [klein] 9B
// on Cloudflare's free allowance, which only took photos under 512px and ran
// four steps, so what came back was a soft, made-up version of the piece.
// This gets the photo at up to 2048px and keeps its details far better.
//
// It's paid, with no free tier: about 3.4 cents a photo at 1K (the size
// asked for; Google's price list, December 2026), drawn from the Gemini API
// project's prepaid credit. When that runs out Google answers 402, the
// clean-up says so, and the piece keeps its plain cut-out. Visitors are
// rationed by the day (convex/aiBudget.ts); your own devices aren't.
//
// The Cloudflare helpers below (multipartBody, describeFailure, …) are still
// what the outfit pictures use (convex/look.ts), paused for now.
//
// Runs on the default Convex runtime — fetch, Blob, atob and btoa are all
// there, so it doesn't need "use node".
//
// Setup, once: an API key from Google AI Studio (aistudio.google.com) on a
// project with billing turned on, then
//   npx convex env set GEMINI_API_KEY <key>
export const MODEL = "gemini-nano-banana-3"
const GEMINI_URL = `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`

// A photo's enhanced step by step, so that it always finishes
// (convex/enhancements.ts), and this is what it asks Google with. enhancePhoto,
// at the end, does it all in one go for a page that waits: only ones opened
// from before. Those fetch the model's picture straight from storage, run it
// through background removal, and upload the finished cut-out on their own.
// The raw picture is only needed for that round trip, so it's deleted on a
// timer rather than relying on the browser to come back and do it — a closed
// tab would otherwise leave it in storage forever.
const RAW_OUTPUT_LIFETIME_MS = 10 * 60 * 1000

// The most the browser sends on either side (AI_INPUT_MAX_SIDE in
// app/photoMath.ts), and the most a photo's kept at as it was taken
// (TAKEN_MAX_SIDE there): bigger, since the piece is only part of that one.
// Anything bigger is turned away here, before it costs.
export const MAX_INPUT_SIDE = 1536
export const MAX_TAKEN_SIDE = 2048

// What the piece is called in the prompt, by the closet's own subcategories
// (app/page.tsx), falling back to the category. "Footwear" and the plural
// nouns are deliberate: a photo can show one shoe or two, and the prompt
// mustn't talk the model into adding the other one.
const SUBJECTS: Record<string, string> = {
  "T-SHIRTS": "t-shirt",
  "LONG SLEEVE": "long-sleeve top",
  "BUTTON UP": "button-up shirt",
  "LONG PANTS": "trousers",
  SHORTS: "shorts",
  SNEAKERS: "sneakers",
  BOOTS: "boots",
  SANDALS: "sandals",
  SLIDES: "slides",
  HOODIES: "hoodie",
  JACKETS: "jacket",
  VESTS: "vest",
  COATS: "coat",
  BELTS: "belt",
  SUNGLASSES: "sunglasses",
  HATS: "hat",
  SCARVES: "scarf",
  JEWELRY: "jewellery",
  BAGS: "bag",
  FRAGRANCES: "fragrance bottle",
}
const CATEGORY_SUBJECTS: Record<string, string> = {
  SHIRTS: "top",
  PANTS: "trousers",
  SHOES: "footwear",
  OUTERWEAR: "jacket",
  ACCESSORIES: "accessory",
}

/** What a piece is called in a prompt: "t-shirt", "sneakers", "jacket". */
export function subjectOf(category: string, subcategory: string | undefined): string {
  return (subcategory && SUBJECTS[subcategory]) || CATEGORY_SUBJECTS[category] || "item"
}

/** Which side of the piece a photo is of: its front, or its back. */
export type PhotoSide = "FRONT" | "BACK"

// Nouns for a pair, or for something that's a pair in English: "them".
const PLURAL_SUBJECTS = new Set(["trousers", "shorts", "sneakers", "boots", "sandals", "slides", "sunglasses", "footwear"])

// How a store would show the piece on its product page, from the side the
// photo is of. Clothes are a flat lay, smoothed and squared up and seen from
// straight above (chosen over an invisible mannequin, as the closest to the
// fabric as photographed). Shoes are a side view, the toe the same way as in
// the photo: the closet's flip for shoes (needsFlip) is read off the original
// photo, and has to still be right for this one. The rest stand as they would
// on a shop's page.
function presentation(category: string, subcategory: string | undefined, side: PhotoSide): string {
  const subject = subjectOf(category, subcategory)
  const it = PLURAL_SUBJECTS.has(subject) ? "them" : "it"
  const view = side === "BACK" ? "back" : "front"
  const flatLay = `Lay ${it} out flat, seen from straight above, ${view} side up${side === "BACK" ? `, showing the back of the ${subject}` : ""}`
  if (category === "SHIRTS" || category === "OUTERWEAR") {
    const sleeves =
      subcategory === "VESTS"
        ? "the armholes neat"
        : subcategory === "T-SHIRTS"
          ? "the short sleeves laid flat and straight out"
          : "the sleeves laid flat and straight down its sides"
    const hood = subcategory === "HOODIES" ? `, the hood laid flat ${side === "BACK" ? "over the top of the back" : "above the shoulders"}` : ""
    return `${flatLay}: symmetrical, smoothed out and squared up, ${sleeves}${hood}, centred and filling most of the frame.`
  }
  if (category === "PANTS") {
    return `${flatLay}: both legs straight and side by side, the waistband level at the top, symmetrical and smoothed out, centred and filling most of the frame.`
  }
  if (category === "SHOES") {
    return side === "BACK"
      ? `Show ${it} the way a shoe store shows the back: seen from straight behind, the heel towards the camera, standing level on the sole, centred. Show exactly as many shoes as the photo does.`
      : `Show ${it} the way a shoe store does: a clean side view of the outer side, the toe pointing the same way as in the photo, standing level on the sole, centred. Show exactly as many shoes as the photo does.`
  }
  switch (subcategory) {
    case "HATS":
      return `Show it the way a hat shop does: upright, seen straight from the ${view}, centred.`
    case "SCARVES":
      return `Lay it out flat, seen from straight above, ${view} side up: folded once across its middle and smoothed out, both ends side by side at the bottom, centred.`
    case "BAGS":
      return `Show it standing upright, seen straight from the ${view}, its strap or handles arranged neatly, centred.`
    case "JEWELRY":
      return "Lay it out flat, seen from straight above, arranged neatly and symmetrically, centred."
    case "BELTS":
      // The way shops have them, and as its loading silhouette is
      // (accessories-belts.svg). Asked for as "coiled", or "rolled", it came
      // back lying flat, as a swirl seen from above: so it's said how it
      // stands, and where each part of it is.
      return [
        "Show it in the classic position belts are sold in: fastened, wound round exactly twice, and standing up on its edge, like a belt resting on a shelf, photographed from straight in front with the camera only slightly higher than the belt. As a whole it's a wide, low oval, about twice as wide as it's tall.",
        `The buckle is at the front, just left of the middle, upright and facing the camera${side === "BACK" ? " from behind" : ""}, in full view. The strap comes to it from the left, goes through it, and carries on level to the right, through its keeper loop if it has one, and its tip points right and sticks out a little past the right side of the oval.`,
        "The second turn of the strap comes round the front directly below the first, curving in one smooth band of the same width from the left side to the right, so there are two bands across the front, one above the other, close together with hardly any space between them. Above them, the inside of the back of the belt can just be seen across the top.",
        "The outer face of the strap faces the camera all the way across the front, never its thin edge. Do not lay the belt down, and do not show it from above: no flat spiral, no swirl, no snail-shell roll, no single hoop. Centred and filling most of the frame's width.",
      ].join(" ")
    case "SUNGLASSES":
      return `Show them upright, seen straight from the ${view}, with the arms open, centred.`
    case "FRAGRANCES":
      return `Show it standing upright, seen straight from the ${view}${side === "BACK" ? "" : ", the label facing the camera"}, centred.`
  }
  return `Show ${it} seen straight from the ${view}, arranged neatly, centred.`
}

// Said of a photo as it was taken: which of what's in it is the piece, and
// that all of it is, down to what a cut-out would lose.
function outOfTheRoom(subject: string, matching: boolean): string {
  const one = PLURAL_SUBJECTS.has(subject) ? "are" : "is"
  return [
    `${matching ? "The first is" : "It's"} a photo someone took at home, so there may be a room, a bed, a floor, a hanger, a person or other clothes in it too. The ${subject} ${one} the main thing in it: show only that, and nothing of what's around it, behind it or worn with it.`,
    `Show the whole of it. Look closely for its small, thin and pale parts, such as drawstrings, cords, straps, laces, chains, cuffs, hems and fastenings, and for the parts close in colour to what's behind them: leave none of them out. Where some of it is folded under, covered or past the edge of the photo, finish it plainly to match the rest.`,
    // Its front has the colours already.
    ...(matching ? [] : ["Take out any tint the room's light gave it, so that white is white, and otherwise leave its colours as they are."]),
  ].join(" ")
}

// Said of a back that's shown with its finished front, which it's to look like
// the other side of. Two photos of one piece seldom agree on its colour, or on
// how it was lying, and made apart they came back as two different pieces.
function likeItsFront(subject: string): string {
  const its = PLURAL_SUBJECTS.has(subject) ? "their" : "its"
  return [
    `There are two pictures. The first is the photo of the back of the ${subject}, and is the one to turn into the product photo. The second is the finished product photo of the front of the very same ${subject}. The two are shown together, so the back has to look like the same ${subject}, photographed in the same session.`,
    `Take from the second picture ${its} exact colours and shades, the material and ${its} texture, weight, softness and shine, any wash, fading or wear, ${its} outline, proportions, length and width, ${its} edges and trims as they'd be seen from behind, the colour of the stitching and hardware, the lighting, and how large the ${subject} appears in the frame. Wherever the two pictures disagree about any of these, go by the second.`,
    `Take from the first picture what's on the back: ${its} prints, graphics, logos, text, seams, pockets and labels, or that it's plain. Never carry over anything that's only on the front, and never show the front.`,
  ].join(" ")
}

/**
 * What the model is told: to turn the photo of one side of a piece into the
 * product photo a store would show of that side. `backdrop` is what its
 * cut-out's been put on, or null for a photo as it was taken. `matching`: it's
 * a back, and is shown the finished front too.
 */
export function buildPrompt(
  category: string,
  subcategory: string | undefined,
  backdrop: "WHITE" | "GREY" | null,
  side: PhotoSide = "FRONT",
  matching = false
): string {
  const subject = subjectOf(category, subcategory)
  return [
    `Turn this photo into the product photo an online store would show of the same ${subject} on its product page.`,
    ...(matching ? [likeItsFront(subject)] : []),
    ...(backdrop ? [] : [outOfTheRoom(subject, matching)]),
    presentation(category, subcategory, side),
    // Fidelity first and at length: the closet reads its colour names and
    // its outfit suggestions off this picture, and the photo is only useful
    // if it's still recognisably YOUR piece. It's only laid out differently.
    matching
      ? `Keep every detail of the back of the ${subject} exactly as in the first picture, only arranged differently, in the second one's colours and material: the same`
      : `Keep every detail of the ${subject} exactly as in the photo, only arranged differently: the same colours, fabric and texture,`,
    "prints, graphics, logos, text, labels, stitching, buttons, zips, pockets and proportions. Add nothing it doesn't have.",
    "Smooth out wrinkles and creases, remove lint, dust and stray threads,",
    "and light it with soft, even studio lighting.",
    // The backdrop the browser put the piece on, chosen for contrast with it
    // so the background removal afterwards can find the edges. From the photo
    // as it was taken, it's the model's to choose, by the same rule
    // (chooseBackdrop in app/photoMath.ts).
    backdrop === null
      ? `Put it on a plain, flat, evenly lit background of a single colour, the same right up to every edge: pure white (#FFFFFF), unless the ${subject} is itself mostly white, cream or very pale, and then mid-grey (#8C8C8C), so that its outline is easy to see.`
      : backdrop === "GREY"
        ? "Keep the plain flat mid-grey background exactly as it is."
        : "Keep the plain pure white background exactly as it is.",
    "Nothing else in frame: no shadow, no hanger, no mannequin, no person, no hands, no props, no text.",
  ].join(" ")
}

// The product photo's shape, the same for every photo of a kind of piece
// rather than the photo's own, as the piece is laid out anew: square, or
// wider for shoes, seen side on, and for belts. At 1K, the cheapest size.
export function aspectFor(category: string, subcategory?: string): "1:1" | "4:3" {
  return category === "SHOES" || (category === "ACCESSORIES" && subcategory === "BELTS") ? "4:3" : "1:1"
}
const IMAGE_SIZE = "1K"

// Width and height of a PNG or JPEG, read from its header. Lets an oversized
// input fail here with a clear reason instead of as an opaque model error.
export function imageSize(bytes: Uint8Array): { width: number; height: number } | null {
  // PNG: the IHDR chunk is always first, at a fixed offset.
  if (bytes.length >= 24 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
    return { width: view.getUint32(16), height: view.getUint32(20) }
  }
  // JPEG: walk the segments to the first start-of-frame marker.
  if (bytes.length >= 4 && bytes[0] === 0xff && bytes[1] === 0xd8) {
    let i = 2
    while (i + 9 < bytes.length) {
      if (bytes[i] !== 0xff) return null
      const marker = bytes[i + 1]
      const length = (bytes[i + 2] << 8) | bytes[i + 3]
      const isFrame = marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc
      if (isFrame) {
        return { height: (bytes[i + 5] << 8) | bytes[i + 6], width: (bytes[i + 7] << 8) | bytes[i + 8] }
      }
      i += 2 + length
    }
  }
  return null
}

export function imageType(bytes: Uint8Array): string {
  if (bytes[0] === 0x89 && bytes[1] === 0x50) return "image/png"
  if (bytes[0] === 0xff && bytes[1] === 0xd8) return "image/jpeg"
  if (bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[8] === 0x57 && bytes[9] === 0x45) return "image/webp"
  return "application/octet-stream"
}

// ---- Cloudflare (the outfit pictures, convex/look.ts) ------------------------

// multipart/form-data, built by hand. Cloudflare requires multipart for
// FLUX.2 [klein] even with no image, and the image parts must be named input_image_0,
// input_image_1 and so on. Encoding it here rather than handing fetch a
// FormData keeps the exact bytes on the wire under this file's control, and
// testable outside Convex.
export function multipartBody(
  fields: Record<string, string>,
  files: { name: string; filename: string; type: string; bytes: Uint8Array }[]
): { body: Uint8Array<ArrayBuffer>; contentType: string } {
  const boundary = `----wardrober${Math.random().toString(16).slice(2)}${Math.random().toString(16).slice(2)}`
  const encoder = new TextEncoder()
  const parts: Uint8Array[] = []
  for (const [name, value] of Object.entries(fields)) {
    parts.push(encoder.encode(`--${boundary}\r\nContent-Disposition: form-data; name="${name}"\r\n\r\n${value}\r\n`))
  }
  for (const file of files) {
    parts.push(
      encoder.encode(
        `--${boundary}\r\nContent-Disposition: form-data; name="${file.name}"; filename="${file.filename}"\r\nContent-Type: ${file.type}\r\n\r\n`
      )
    )
    parts.push(file.bytes)
    parts.push(encoder.encode("\r\n"))
  }
  parts.push(encoder.encode(`--${boundary}--\r\n`))

  const body = new Uint8Array(parts.reduce((total, part) => total + part.length, 0))
  let offset = 0
  for (const part of parts) {
    body.set(part, offset)
    offset += part.length
  }
  return { body, contentType: `multipart/form-data; boundary=${boundary}` }
}

export type CloudflareReply = {
  success?: boolean
  result?: { image?: unknown }
  errors?: { code?: number; message?: string }[]
}

/** What a failure because the day's free allowance is spent says. */
export const ALLOWANCE_USED = "Today's free Cloudflare allowance is used up — it resets at midnight UTC."

// Turns Cloudflare's failures into something worth reading in the app. The
// two that matter in practice are a token that's wrong and a day's free
// allowance that's spent — the second isn't an error so much as a wait.
export function describeFailure(
  status: number,
  reply: CloudflareReply | null,
  text: string,
  what = "photo clean-up"
): string {
  const message = reply?.errors?.find((error) => error.message)?.message ?? ""
  if (status === 401 || status === 403 || /authenticat|unauthori[sz]ed|invalid.*token/i.test(message)) {
    return `Cloudflare didn't accept the API token (HTTP ${status}). Check that CLOUDFLARE_API_TOKEN has Workers AI permission and CLOUDFLARE_ACCOUNT_ID is the account it was made in.`
  }
  if (status === 429 || /neuron|allocation|quota|rate limit/i.test(message)) return ALLOWANCE_USED
  const detail = message || text.slice(0, 200) || "no details"
  return `Cloudflare ${what} failed (HTTP ${status}): ${detail}`
}

export function decodeBase64(base64: string): Uint8Array<ArrayBuffer> {
  const binary = atob(base64.replace(/^data:[^,]*,/, ""))
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
  return bytes
}

// ---- The Gemini API ---------------------------------------------------------

export function encodeBase64(bytes: Uint8Array): string {
  let binary = ""
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  }
  return btoa(binary)
}

/**
 * What's sent: the instruction, then the photo, asking for a picture back at
 * the size and shape wanted. Without `imageConfig`, Google picks those; the
 * request is tried that way too if it ever turns the field down. `images` are
 * in the order the instruction speaks of them.
 */
export function geminiRequest(prompt: string, images: Uint8Array[], aspectRatio: string, withImageConfig = true) {
  return {
    contents: [{ role: "user", parts: [{ text: prompt }, ...images.map((image) => ({ inline_data: { mime_type: imageType(image), data: encodeBase64(image) } }))] }],
    generationConfig: {
      responseModalities: ["TEXT", "IMAGE"],
      ...(withImageConfig ? { imageConfig: { aspectRatio, imageSize: IMAGE_SIZE } } : {}),
    },
  }
}

type GeminiPart = {
  text?: string
  thought?: boolean
  inlineData?: { mimeType?: string; data?: string }
  inline_data?: { mime_type?: string; data?: string }
}
export type GeminiReply = {
  candidates?: { content?: { parts?: GeminiPart[] }; finishReason?: string }[]
  promptFeedback?: { blockReason?: string }
  error?: { code?: number; message?: string; status?: string }
}

/** The picture in a reply: the first image part that isn't the model thinking. */
export function imageFromReply(reply: GeminiReply): Uint8Array | null {
  for (const candidate of reply.candidates ?? []) {
    for (const part of candidate.content?.parts ?? []) {
      if (part.thought) continue
      const data = part.inlineData?.data ?? part.inline_data?.data
      if (data) return decodeBase64(data)
    }
  }
  return null
}

/** Why a reply that came back fine has no picture in it. */
export function whyNoImage(reply: GeminiReply): string {
  const blocked = reply.promptFeedback?.blockReason
  const finish = reply.candidates?.[0]?.finishReason
  if (blocked || (finish && /SAFETY|PROHIBITED|BLOCK|RECITATION/.test(finish))) {
    return `Google's model wouldn't edit this photo (${blocked ?? finish}), so the plain cut-out was kept.`
  }
  return `Google's model answered without a picture${finish ? ` (${finish})` : ""}.`
}

const NOT_SET_UP = "Photo clean-up isn't set up yet. Make an API key in Google AI Studio, then run: npx convex env set GEMINI_API_KEY <key>"
const TOO_FAST = "Google's limit on photo clean-ups for now is reached. Try again in a minute."

/** What a failure because the prepaid credit has run out says. */
export const CREDIT_USED = "The photo clean-up's prepaid Gemini credit has run out. Top it up on the billing page in Google AI Studio."

// Turns the Gemini API's failures into something worth reading in the app.
// The ones that matter in practice: a key that's wrong, a project without
// billing (Nano Banana 3 has no free tier, so that reads as a quota of 0),
// prepaid credit that's run out, and being asked too fast.
export function describeGeminiFailure(status: number, reply: GeminiReply | null, text: string): string {
  const message = reply?.error?.message ?? ""
  if (/API[_ ]?key[^.]*(not valid|invalid|expired)|API_KEY_INVALID/i.test(message) || status === 401) {
    return "Google didn't accept the API key. Check GEMINI_API_KEY: make one in Google AI Studio and set it with npx convex env set GEMINI_API_KEY <key>."
  }
  if (status === 402 || /prepa(y|id)|credit balance|insufficient (funds|balance)/i.test(message)) return CREDIT_USED
  if (status === 429 && /limit:\s*0\b|free[_ ]?tier/i.test(message)) {
    return "Nano Banana 3 needs a paid Gemini API project. Turn on billing for the key's project in Google AI Studio."
  }
  if (status === 429) return TOO_FAST
  if (status === 403) return `Google turned the request away (HTTP 403): ${message || "permission denied"}`
  if (status === 404) return `Google doesn't offer the model ${MODEL} to this key (HTTP 404).`
  const detail = message || text.slice(0, 200) || "no details"
  return `Gemini photo clean-up failed (HTTP ${status}): ${detail}`
}

// A request Google turned down only for a field it doesn't know (the
// picture's size and shape): worth asking again without it.
function unknownField(status: number, reply: GeminiReply | null): boolean {
  return status === 400 && /Unknown name|Cannot find field|image_?config|aspect_?ratio|image_?size/i.test(reply?.error?.message ?? "")
}

type Asked = { category: string; subcategory?: string; backdrop: "WHITE" | "GREY" | null; side: PhotoSide }

/**
 * Has Google make the product photo, and puts it in storage: `raw`. Or `why`
 * not, and whether they were only too `busy`, so it's worth asking again.
 * `front` is a back's finished front, to match.
 */
export async function makeProductPhoto(ctx: ActionCtx, photo: Uint8Array, { category, subcategory, backdrop, side }: Asked, front?: Uint8Array | null): Promise<{ raw: Id<"_storage"> } | { why: string; busy: boolean }> {
  const key = process.env.GEMINI_API_KEY
  if (!key) return { why: NOT_SET_UP, busy: false }
  const prompt = buildPrompt(category, subcategory, backdrop, side, !!front)
  const images = front ? [photo, front] : [photo]
  const ask = async (withImageConfig: boolean) => {
    const response = await fetch(GEMINI_URL, {
      method: "POST",
      headers: { "x-goog-api-key": key, "Content-Type": "application/json" },
      body: JSON.stringify(geminiRequest(prompt, images, aspectFor(category, subcategory), withImageConfig)),
    })
    const text = await response.text()
    let reply: GeminiReply | null = null
    try {
      reply = JSON.parse(text) as GeminiReply
    } catch {
      reply = null
    }
    return { response, text, reply }
  }

  let answer: Awaited<ReturnType<typeof ask>>
  try {
    answer = await ask(true)
    if (unknownField(answer.response.status, answer.reply)) answer = await ask(false)
  } catch {
    return { why: "Google didn't answer. Try again.", busy: true }
  }
  const { response, text, reply } = answer
  if (!response.ok || !reply) {
    const why = describeGeminiFailure(response.status, reply, text)
    return { why, busy: response.status >= 500 || (response.status === 429 && why === TOO_FAST) }
  }
  const bytes = imageFromReply(reply)
  if (!bytes || bytes.length === 0) return { why: whyNoImage(reply), busy: false }
  return { raw: await ctx.storage.store(new Blob([new Uint8Array(bytes)], { type: imageType(bytes) })) }
}

export const enhancePhoto = action({
  args: {
    device: v.string(),
    // The cut-out on its backdrop, up to 1024px on either side, as JPEG or
    // PNG. Convex byte values must stay under 1MB, which the browser sees to.
    image: v.bytes(),
    // The size the photo used to be redrawn at. Unused now; still taken,
    // from pages open from before.
    width: v.optional(v.number()),
    height: v.optional(v.number()),
    backdrop: v.union(v.literal("WHITE"), v.literal("GREY")),
    category: v.string(),
    subcategory: v.optional(v.string()),
    // Which side of the piece the photo is of; the front if it isn't said.
    side: v.optional(v.union(v.literal("FRONT"), v.literal("BACK"))),
  },
  returns: v.object({ url: v.string() }),
  handler: async (ctx, args): Promise<{ url: string }> => {
    // Only a device's own key may ask (ownerOf throws for anything else).
    const owner = ownerOf(args.device)
    if (!process.env.GEMINI_API_KEY) throw new Error(NOT_SET_UP)

    const input = new Uint8Array(args.image)
    const size = imageSize(input)
    if (!size) throw new Error("The photo sent for clean-up isn't a PNG or JPEG")
    if (size.width > MAX_INPUT_SIDE || size.height > MAX_INPUT_SIDE) {
      throw new Error(`The photo sent for clean-up is ${size.width}×${size.height}; it should be at most ${MAX_INPUT_SIDE}px on each side`)
    }

    // One of this closet's photos for the day (convex/aiBudget.ts).
    await spendAi(ctx, owner, "enhance")

    const made = await makeProductPhoto(ctx, input, { ...args, side: args.side ?? "FRONT" })
    if ("why" in made) throw new Error(made.why)
    const storageId = made.raw
    await ctx.scheduler.runAfter(RAW_OUTPUT_LIFETIME_MS, internal.enhance.discardRawOutput, {
      storageId,
    })
    const url = await ctx.storage.getUrl(storageId)
    if (!url) throw new Error("Couldn't read back the cleaned-up photo")
    return { url }
  },
})

export const discardRawOutput = internalMutation({
  args: { storageId: v.id("_storage") },
  returns: v.null(),
  handler: async (ctx, args) => {
    const file = await ctx.db.system.get("_storage", args.storageId)
    if (file) await ctx.storage.delete(args.storageId)
    return null
  },
})
