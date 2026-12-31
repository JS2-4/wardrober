"use client"

import { useEffect, useEffectEvent, useRef, useState } from "react"
import { useConvex } from "convex/react"
import { api } from "@/convex/_generated/api"
import type { Id } from "@/convex/_generated/dataModel"
import { useDevice, useDeviceMutation, useDeviceResult } from "@/contexts/device"
import { couldntCutOut, dropFile, fileOf, isAwaited, putCutOuts } from "@/app/cutOuts"
import { holdPhoto, putBare, putJobs } from "@/app/enhancing"
import { CantUse, cutOutPhoto, finishedPhoto, photoAt, photoForAi, reasonOf, uploadImage } from "@/app/photoPipeline"
import { useAiAction } from "./AiPermission"

// Sees every photo that's being enhanced through (convex/enhancements.ts),
// and the plain cut-out of each that was saved without one
// (convex/cutOuts.ts), whatever page is up: there from the start, in
// app/layout.tsx. The server has Google make the picture; what takes a browser
// is done here, one at a time, since a phone hasn't the memory for two, for
// whichever of the closet's browsers asked: cutting out the photo that was
// taken, and what comes back. One that's interrupted, by the phone being
// locked, say, or the line going, is gone on with when it's back, and one that
// was left by closing the app when it's next opened.

// This page, of whatever others there are.
const ME = Math.random().toString(36).slice(2)
// As the server has it (CLAIM_MS, convex/enhancements.ts).
const CLAIMED_MS = 90_000
// A part that takes longer than this has been lost: a phone can stop a page's
// work without saying so.
const LOST_MS = 150_000
// Tries, at what isn't only the line, and how long before another cut-out's
// tried after those.
const MOST_TRIES = 3
const LATER_MS = 5 * 60_000
// How long the browser that added a photo has to cut it out before another can.
const ITS_OWN_MS = 180_000

const within = <T,>(work: Promise<T>, ms: number): Promise<T> =>
  Promise.race([work, new Promise<never>((_, reject) => setTimeout(() => reject(new Error("It took too long")), ms))])

/** Whether something went wrong only because there was no line, so it's worth going on trying. */
const onlyTheLine = (error: unknown) =>
  !navigator.onLine || document.hidden || /failed to fetch|load failed|network|connection|HTTP 5\d\d|starting up/i.test(error instanceof Error ? error.message : String(error))

export function Enhancements() {
  const convex = useConvex()
  const device = useDevice()
  // An error is a server that doesn't have them yet.
  const { data: jobs } = useDeviceResult(api.enhancements.mine)
  const { data: cutOuts, error: noCutOuts } = useDeviceResult(api.cutOuts.mine)
  const claimCutOut = useDeviceMutation(api.cutOuts.claim)
  const cutOutDone = useDeviceMutation(api.cutOuts.done)
  const analyzeItem = useAiAction(api.analyze.analyzeItem, "own")
  const claim = useDeviceMutation(api.enhancements.claim)
  const send = useDeviceMutation(api.enhancements.send)
  const finish = useDeviceMutation(api.enhancements.finish)
  const giveUp = useDeviceMutation(api.enhancements.giveUp)
  const generateUploadUrl = useDeviceMutation(api.items.generateUploadUrl)
  useEffect(() => putJobs(jobs ?? []), [jobs])
  useEffect(() => {
    putBare((cutOuts ?? []).filter(({ bare }) => bare))
    putCutOuts(noCutOuts ? null : (cutOuts ?? null))
  }, [cutOuts, noCutOuts])

  const working = useRef(false)
  const tries = useRef(new Map<string, number>())
  const waits = useRef(new Map<string, number>())
  // When this browser last said it was at a piece's cut-outs.
  const claimed = useRef(new Map<string, number>())
  const [turn, setTurn] = useState(0)

  // Has what's just gone on a piece loaded before its silhouette goes.
  const showing = async (piece: Id<"items">, side: "front" | "back") => {
    if (!device) return
    const now = await convex.query(api.items.getItem, { device, id: piece }).catch(() => null)
    await loaded(side === "front" ? now?.frontImageUrl : now?.backImageUrl)
  }

  const cutOut = useEffectEvent(async (one: NonNullable<typeof cutOuts>[number]) => {
    const key = `${one.photo}`
    working.current = true
    try {
      const now = await claimCutOut({ id: one.item, since: one.since })
      if (now === null) waits.current.set(key, Date.now() + 3000)
      else {
        claimed.current.set(one.item, now)
        const file = fileOf(one.photo) ?? (await within(photoAt(one.photoUrl!), LOST_MS))
        const kind = { category: one.category, subcategory: one.subcategory ?? undefined, generateUploadUrl }
        const photo = await within(cutOutPhoto(file, kind), LOST_MS)
        // With whatever added it gone, what it'd have done next is done here.
        const left = one.side === "front" && !one.described && !isAwaited(one.item, one.side)
        const letGo = one.bare ? holdPhoto(one.item, one.side) : () => {}
        try {
          const enhancing = jobs?.some((job) => job.item === one.item && job.side === one.side && !job.aside && job.step !== "failed")
          if ((await cutOutDone({ id: one.item, side: one.side, of: one.photo, photo })) && one.bare && !enhancing) await showing(one.item, one.side)
        } finally {
          letGo()
        }
        dropFile(one.photo)
        if (left) void analyzeItem({ id: one.item }).catch(() => {})
      }
      tries.current.delete(key)
    } catch (error) {
      const tried = (tries.current.get(key) ?? 0) + 1
      const line = onlyTheLine(error)
      tries.current.set(key, line ? tried - 1 : tried)
      if (line || tried < MOST_TRIES) waits.current.set(key, Date.now() + Math.min(30_000, 1000 * 2 ** tried))
      else {
        console.error("A photo's background couldn't be taken out:", error)
        tries.current.delete(key)
        waits.current.set(key, Date.now() + LATER_MS)
        couldntCutOut(one.item, one.side)
      }
    } finally {
      working.current = false
      setTurn((was) => was + 1)
    }
  })

  const work = useEffectEvent(async (job: NonNullable<typeof jobs>[number]) => {
    const key = `${job._id} ${job.step}`
    working.current = true
    try {
      if (!(await claim({ job: job._id, by: ME }))) waits.current.set(key, Date.now() + 5000)
      else if (job.step === "asked") {
        const { blob, backdrop, shape } = await within(photoForAi(job.photoUrl!), LOST_MS)
        const input = await within(uploadImage(generateUploadUrl, blob), LOST_MS)
        await send({ job: job._id, input, backdrop, shape })
      } else {
        const kind = { category: job.category, subcategory: job.subcategory ?? undefined }
        const photo = await within(finishedPhoto(job.photoUrl!, job.shape, kind), LOST_MS)
        const saved = await within(uploadImage(generateUploadUrl, photo), LOST_MS)
        // The silhouette stays till the new one's here to be shown.
        const letGo = job.aside ? () => {} : holdPhoto(job.item, job.side)
        try {
          if (await finish({ job: job._id, photo: saved })) await showing(job.item, job.side)
        } finally {
          letGo()
        }
      }
      tries.current.delete(key)
    } catch (error) {
      const tried = (tries.current.get(key) ?? 0) + 1
      tries.current.set(key, tried)
      if (!(error instanceof CantUse) && (onlyTheLine(error) || tried < MOST_TRIES)) {
        waits.current.set(key, Date.now() + Math.min(30_000, 1000 * 2 ** tried))
      } else {
        console.error("A photo couldn't be enhanced:", error)
        await giveUp({ job: job._id, why: reasonOf(error) }).catch(() => {})
        waits.current.set(key, Date.now() + 30_000)
      }
    } finally {
      working.current = false
      setTurn((was) => was + 1)
    }
  })

  const next = useEffectEvent((): number | null => {
    if (working.current) return null
    // When each can be started on: this one's own wait, and another's claim.
    // What Google's made is first, as that's what's to be shown.
    const all = [
      ...(jobs ?? [])
        .filter((job) => job.photoUrl && (job.step === "asked" || job.step === "made"))
        .map((job) => ({
          from: Math.max(waits.current.get(`${job._id} ${job.step}`) ?? 0, job.by && job.by !== ME ? (job.since ?? 0) + CLAIMED_MS + 500 : 0),
          start: () => work(job),
        })),
      ...(cutOuts ?? [])
        .filter((one) => one.photoUrl)
        .map((one) => ({
          from: Math.max(waits.current.get(one.photo) ?? 0, fileOf(one.photo) || claimed.current.get(one.item) === one.since ? 0 : one.since + ITS_OWN_MS),
          start: () => cutOut(one),
        })),
    ]
    if (all.length === 0) return null
    const now = Date.now()
    const ready = all.find(({ from }) => from <= now)
    if (!ready) return Math.min(...all.map(({ from }) => from)) - now
    void ready.start()
    return null
  })

  // On to the next, now or when there's one that can be.
  useEffect(() => {
    const ms = next()
    if (ms === null) return
    const timer = setTimeout(() => setTurn((was) => was + 1), Math.min(ms, 30_000))
    return () => clearTimeout(timer)
  }, [jobs, cutOuts, turn])

  // Back in front, or back on line: straight away.
  useEffect(() => {
    const again = () => {
      if (document.hidden) return
      waits.current.clear()
      setTurn((was) => was + 1)
    }
    document.addEventListener("visibilitychange", again)
    window.addEventListener("online", again)
    return () => {
      document.removeEventListener("visibilitychange", again)
      window.removeEventListener("online", again)
    }
  }, [])
  return null
}

/** Has a photo loaded, or tried to be, and not for ever. */
async function loaded(url: string | null | undefined) {
  if (!url) return
  const image = new Image()
  image.src = url
  await Promise.race([image.decode().catch(() => {}), new Promise((resolve) => setTimeout(resolve, 8000))])
}
