"use client"

import { useEffect } from "react"
import type { FunctionReturnType } from "convex/server"
import { api } from "@/convex/_generated/api"
import type { Id } from "@/convex/_generated/dataModel"
import { useDeviceMutation } from "@/contexts/device"
import { uploadImage } from "./photoPipeline"
import type { PieceToLay, SmallPhotoReply, SmallPhotoRequest } from "./smallPhotos.worker"

// The small pictures the grids show, so that a page of tiles doesn't download
// every piece's full photo to show it the size of a stamp:
//
// - a small copy of each piece's photo (saveSmallCopies in convex/items.ts);
// - each outfit's pieces, laid out flat, as one picture (savePictures in
//   convex/outfits.ts).
//
// The closet and the outfits page have any that are missing made, quietly,
// a little after they open: for a new piece or outfit, a photo that's
// changed, or a closet from before there were any. One at a time, by a worker
// (./smallPhotos.worker.ts). Until one's there, or if it can't be made, the
// photos themselves are shown, as they always were.

/** A piece's photo for showing small: its small copy, once it has one. */
export const smallFront = (piece: { frontSmallUrl?: string | null; frontImageUrl: string | null }) =>
  piece.frontSmallUrl ?? piece.frontImageUrl
export const smallBack = (piece: { backSmallUrl?: string | null; backImageUrl: string | null }) =>
  piece.backSmallUrl ?? piece.backImageUrl

// The page's own photos come first.
const WAIT_MS = 2500
// Saved a few at a time: each save has every page that shows them start over.
const TOGETHER = 6

type Job = {
  /** What it's a picture of. Each is tried once a visit, however often it's asked for. */
  key: string
  make: () => Promise<Blob>
  /** Uploads a few that are ready, and saves them. */
  save: (made: { job: Job; picture: Blob }[]) => Promise<void>
}

const tried = new Set<string>()
const line: Job[] = []
let working = false

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

function ask(jobs: Job[]) {
  for (const job of jobs) {
    if (tried.has(job.key)) continue
    tried.add(job.key)
    line.push(job)
  }
  if (line.length > 0 && !working) void work()
}

async function work() {
  working = true
  await wait(WAIT_MS)
  let ready: { job: Job; picture: Blob }[] = []
  while (line.length > 0) {
    const job = line.shift()!
    try {
      ready.push({ job, picture: await job.make() })
    } catch (error) {
      console.warn("Couldn't make a small picture; the photo's shown instead:", error)
    }
    // Those of a kind are saved together.
    if (ready.length > 0 && (ready.length >= TOGETHER || line[0]?.save !== ready[0].job.save)) {
      const [saving, save] = [ready, ready[0].job.save]
      ready = []
      await save(saving).catch((error) => console.warn("Couldn't save the small pictures:", error))
    }
  }
  worker?.terminate()
  worker = null
  working = false
}

let worker: Worker | null = null

// One request at a time (work, above), so the next reply is this one's.
function make(request: SmallPhotoRequest): Promise<Blob> {
  return new Promise((resolve, reject) => {
    worker ??= new Worker(new URL("./smallPhotos.worker.ts", import.meta.url), { type: "module" })
    worker.onmessage = ({ data }: MessageEvent<SmallPhotoReply>) =>
      "picture" in data ? resolve(data.picture) : reject(new Error(data.error))
    worker.onerror = (event) => {
      worker?.terminate()
      worker = null
      reject(new Error(event.message || "The worker stopped"))
    }
    worker.postMessage(request)
  })
}

async function photoAt(url: string): Promise<Blob> {
  const response = await fetch(url)
  if (!response.ok) throw new Error(`Couldn't load the photo (HTTP ${response.status})`)
  return await response.blob()
}

type Items = FunctionReturnType<typeof api.items.getAllItems>
type Outfits = FunctionReturnType<typeof api.outfits.getAllOutfits>

/** Has small copies made of any of these pieces' photos that have none. */
export function useSmallCopies(items: Items | undefined) {
  const generateUploadUrl = useDeviceMutation(api.items.generateUploadUrl)
  const saveSmallCopies = useDeviceMutation(api.items.saveSmallCopies)
  useEffect(() => {
    if (!items) return
    const missing: { id: Id<"items">; side: "front" | "back"; of: Id<"_storage">; url: string }[] = []
    for (const item of items) {
      // The demo's come with the demo.
      if (item.example) continue
      if (item.frontImageId && item.frontImageUrl && !item.frontSmallUrl) {
        missing.push({ id: item._id, side: "front", of: item.frontImageId, url: item.frontImageUrl })
      }
      // A back's only ever shown small when it goes first.
      if ((item.backFirst || !item.frontImageId) && item.backImageId && item.backImageUrl && !item.backSmallUrl) {
        missing.push({ id: item._id, side: "back", of: item.backImageId, url: item.backImageUrl })
      }
    }
    const byKey = new Map(missing.map((copy) => [`${copy.id} ${copy.side} ${copy.of}`, copy]))
    const save: Job["save"] = async (made) => {
      const copies = []
      for (const { job, picture } of made) {
        const { id, side, of } = byKey.get(job.key)!
        copies.push({ id, side, of, small: await uploadImage(generateUploadUrl, picture) })
      }
      await saveSmallCopies({ copies })
    }
    ask([...byKey].map(([key, { url }]) => ({ key, save, make: async () => await make({ task: "copy", photo: await photoAt(url) }) })))
  }, [items, generateUploadUrl, saveSmallCopies])
}

/** Has pictures made of any of these outfits that have none, once their pieces have small copies to make them from. */
export function useOutfitPictures(outfits: Pick<Outfits[number], "_id" | "pieces" | "pictureToMake">[] | undefined) {
  const generateUploadUrl = useDeviceMutation(api.items.generateUploadUrl)
  const savePictures = useDeviceMutation(api.outfits.savePictures)
  useEffect(() => {
    if (!outfits) return
    const byKey = new Map<string, { id: Id<"outfits">; of: string; pieces: Outfits[number]["pieces"] }>()
    for (const { _id, pieces, pictureToMake } of outfits) {
      const shown = pieces.filter((piece) => piece.frontImageUrl)
      if (!pictureToMake || !shown.every((piece) => piece.frontSmallUrl)) continue
      byKey.set(`${_id} ${pictureToMake}`, { id: _id, of: pictureToMake, pieces: shown })
    }
    const save: Job["save"] = async (made) => {
      const pictures = []
      for (const { job, picture } of made) {
        const { id, of } = byKey.get(job.key)!
        pictures.push({ id, of, picture: await uploadImage(generateUploadUrl, picture) })
      }
      await savePictures({ pictures })
    }
    ask(
      [...byKey].map(([key, { pieces }]) => ({
        key,
        save,
        make: async () => {
          const toLay: PieceToLay[] = []
          for (const piece of pieces) {
            toLay.push({
              id: piece._id,
              category: piece.category,
              subcategory: piece.subcategory,
              slot: piece.slot,
              flip: piece.needsFlip,
              photo: await photoAt(piece.frontSmallUrl!),
            })
          }
          return await make({ task: "lay", pieces: toLay })
        },
      }))
    )
  }, [outfits, generateUploadUrl, savePictures])
}
