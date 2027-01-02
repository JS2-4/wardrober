import { layOut, photoAt } from "../smallPhotos"
import { drawWatermark } from "../watermark"
import { postTitle, type Post } from "./Post"

// A post of your own as one picture, to save or send somewhere else (SAVE
// IMAGE, ./ShareProfile.tsx), the same shape as it is here. An outfit with a
// selfie in it is the selfie, with the outfit on a card in its corner, as in
// the app (../outfits/SelfieCover.tsx), and Wardrober's mark and name along the
// foot of that. Without one, it's the outfit laid out flat, or the piece's
// photo, with those under it. At the bottom left, the day it was worn, where
// that's known. In the light or the dark, as the app is.

const WIDE = 1080
const TALL = 1350
const QUALITY = 0.93
// The card: how wide, how far in from the corner, and what's round the outfit.
const CARD = { width: 328, in: 24, corner: 26, side: 18, top: 16, foot: 74 }
// Under a picture with no selfie, for the mark and the name.
const FOOT = 128
// How strong those and the day are: a little less than the clothes.
const FAINT = 0.85

type Ink = { dark: boolean; paper: string; ground: string; text: string; line: string }
const inkOf = (dark: boolean): Ink =>
  dark
    ? { dark, paper: "#141414", ground: "#191919", text: "#FFFFFF", line: "rgba(255, 255, 255, 0.15)" }
    : { dark, paper: "#FFFFFF", ground: "#F3F3F3", text: "#000000", line: "rgba(0, 0, 0, 0.12)" }

const pictureAt = async (url: string) => await createImageBitmap(await photoAt(url))

type Box = { x: number; y: number; width: number; height: number }

/** All of a picture, in the middle of a box, or as much as fills it. */
function place(picture: ImageBitmap, box: Box, fills: boolean): Box {
  const [across, down] = [box.width / picture.width, box.height / picture.height]
  const scale = fills ? Math.max(across, down) : Math.min(across, down)
  const [width, height] = [picture.width * scale, picture.height * scale]
  return { x: box.x + (box.width - width) / 2, y: box.y + (box.height - height) / 2, width, height }
}

/** Clothes, with what's round them in the app (.flat-lay-piece, app/globals.css). `pixel`: what one of its there comes to here. */
function drawClothes(context: CanvasRenderingContext2D, picture: ImageBitmap, box: Box, { dark }: Ink, pixel: number, flip = false) {
  const at = place(picture, box, false)
  context.save()
  if (flip) {
    context.translate(2 * at.x + at.width, 0)
    context.scale(-1, 1)
  }
  const draw = () => context.drawImage(picture, at.x, at.y, at.width, at.height)
  context.shadowOffsetY = 3 * pixel
  context.shadowBlur = (dark ? 12 : 10) * pixel
  context.shadowColor = `rgba(0, 0, 0, ${dark ? 0.7 : 0.14})`
  draw()
  if (dark) {
    context.shadowOffsetY = 0
    context.shadowBlur = 1.2 * pixel
    context.shadowColor = "rgba(255, 255, 255, 0.4)"
    draw()
  }
  context.restore()
}

// What the name's set in (app/layout.tsx), and the app's own behind it.
const FACE = () => `500 25px ${getComputedStyle(document.documentElement).getPropertyValue("--font-geist-sans") || "Geist"}, Arial, Helvetica, sans-serif`

/** How bright a part of a picture is, 0 to 1. */
function brightness(pixels: Uint8ClampedArray): number {
  let sum = 0
  for (let i = 0; i < pixels.length; i += 4) sum += 0.2126 * pixels[i] + 0.7152 * pixels[i + 1] + 0.0722 * pixels[i + 2]
  return sum / (pixels.length / 4) / 255
}

/** The day it was worn, from the left, spaced out as the name is: a letter at a time, since not every phone can be asked to. */
function drawDay(context: CanvasRenderingContext2D, said: string, { x, y, color, onPhoto = false }: { x: number; y: number; color: string; onPhoto?: boolean }) {
  context.save()
  context.globalAlpha = FAINT
  context.font = FACE()
  context.textBaseline = "alphabetic"
  context.fillStyle = color
  const write = () => {
    let at = x
    for (const letter of said) {
      context.fillText(letter, at, y + 9)
      at += context.measureText(letter).width + 3.4
    }
  }
  // On a photo it's black on a pale floor and white on any other, with a soft
  // shade of the other round it, for what's in between.
  if (onPhoto) {
    const wide = [...said].reduce((sum, letter) => sum + context.measureText(letter).width + 3.4, 0)
    const pale = brightness(context.getImageData(x, y - 14, Math.ceil(wide), 28).data) > 0.66
    context.fillStyle = pale ? "#111111" : "#FFFFFF"
    context.shadowColor = pale ? "rgba(255, 255, 255, 0.6)" : "rgba(0, 0, 0, 0.5)"
    context.shadowBlur = pale ? 10 : 14
  }
  write()
  context.restore()
}

/** `day`: when it was worn, "JAN 2, 2027". */
export async function makePostPicture(post: Post, { dark, day }: { dark: boolean; day: string | null }): Promise<File> {
  const ink = inkOf(dark)
  if (day) await document.fonts?.load(FACE(), day).catch(() => {})
  const canvas = document.createElement("canvas")
  canvas.width = WIDE
  canvas.height = TALL
  const context = canvas.getContext("2d")
  if (!context) throw new Error("This browser can't draw a picture")
  context.imageSmoothingQuality = "high"
  context.fillStyle = ink.ground
  context.fillRect(0, 0, WIDE, TALL)

  // Under a picture with no selfie: with a day, one at either side.
  const drawFoot = () => {
    const y = TALL - FOOT / 2 - 4
    drawWatermark(context, { y, color: ink.text, alpha: FAINT, ...(day ? { x: WIDE - 56, tall: 24, from: "right" } : { x: WIDE / 2, tall: 26 }) })
    if (day) drawDay(context, day, { x: 56, y, color: ink.text })
  }

  if (post.kind === "OUTFIT") {
    const [selfie, clothes] = await Promise.all([
      post.selfieUrl ? pictureAt(post.selfieUrl) : null,
      // Its pieces, till there's a picture of them all.
      post.pictureUrl ? pictureAt(post.pictureUrl) : layOut(post.pieces).then((made) => createImageBitmap(made)),
    ])
    if (selfie) {
      const at = place(selfie, { x: 0, y: 0, width: WIDE, height: TALL }, true)
      context.drawImage(selfie, at.x, at.y, at.width, at.height)
      const laid = { width: CARD.width - 2 * CARD.side, height: (CARD.width - 2 * CARD.side) * 1.25 }
      const height = CARD.top + laid.height + CARD.foot
      const card = { x: WIDE - CARD.in - CARD.width, y: TALL - CARD.in - height }
      context.beginPath()
      context.roundRect(card.x, card.y, CARD.width, height, CARD.corner)
      context.fillStyle = ink.paper
      context.fill()
      context.strokeStyle = ink.line
      context.lineWidth = 2
      context.stroke()
      drawClothes(context, clothes, { x: card.x + CARD.side, y: card.y + CARD.top, ...laid }, ink, CARD.width / 115)
      const line = card.y + height - CARD.foot / 2 - 2
      drawWatermark(context, { x: card.x + CARD.width / 2, y: line, tall: 18, color: ink.text, alpha: FAINT })
      if (day) drawDay(context, day, { x: 44, y: line, color: "#FFFFFF", onPhoto: true })
      selfie.close()
    } else {
      const height = TALL - FOOT - 12
      drawClothes(context, clothes, { x: (WIDE - height * 0.8) / 2, y: 12, width: height * 0.8, height }, ink, WIDE / 400)
      drawFoot()
    }
    clothes.close()
  } else {
    const front = post.frontImageUrl && !(post.backFirst && post.backImageUrl)
    const photo = await pictureAt((front ? post.frontImageUrl : post.backImageUrl)!)
    drawClothes(context, photo, { x: 40, y: 40, width: WIDE - 80, height: TALL - FOOT - 48 }, ink, WIDE / 400, !!front && post.needsFlip)
    drawFoot()
    photo.close()
  }

  const made = await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/jpeg", QUALITY))
  // An iPhone keeps a canvas a while after it's let go of, unless it's emptied.
  canvas.width = canvas.height = 0
  if (!made) throw new Error("The picture couldn't be made")
  const name = postTitle(post).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-+|-+$/g, "").slice(0, 60)
  return new File([made], `wardrober${name ? `-${name}` : ""}.jpg`, { type: "image/jpeg" })
}
