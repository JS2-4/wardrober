"use client"

import { useEffect, useEffectEvent, useRef, useState } from "react"
import { useConvex } from "convex/react"
import { api } from "@/convex/_generated/api"
import { useDevice, useDeviceMutation, useDeviceResult } from "@/contexts/device"
import { holdPhoto, putJobs } from "@/app/enhancing"
import { CantUse, finishedPhoto, photoForAi, reasonOf, uploadImage } from "@/app/photoPipeline"

// Sees every photo that's being enhanced through (convex/enhancements.ts),
// whatever page is up: there from the start, in app/layout.tsx. The server has
// Google make the picture; what takes a browser is done here, one at a time,
// for whichever of the closet's browsers asked: readying the photo that's
// sent, and cutting out what comes back. One that's interrupted, by the phone
// being locked, say, or the line going, is gone on with when it's back, and
// one that was left by closing the app when it's next opened.

// This page, of whatever others there are.
const ME = Math.random().toString(36).slice(2)
// As the server has it (CLAIM_MS, convex/enhancements.ts).
const CLAIMED_MS = 90_000
// A part that takes longer than this has been lost: a phone can stop a page's
// work without saying so.
const LOST_MS = 150_000
// Tries, at what isn't only the line.
const MOST_TRIES = 3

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
  const claim = useDeviceMutation(api.enhancements.claim)
  const send = useDeviceMutation(api.enhancements.send)
  const finish = useDeviceMutation(api.enhancements.finish)
  const giveUp = useDeviceMutation(api.enhancements.giveUp)
  const generateUploadUrl = useDeviceMutation(api.items.generateUploadUrl)
  useEffect(() => putJobs(jobs ?? []), [jobs])

  const working = useRef(false)
  const tries = useRef(new Map<string, number>())
  const waits = useRef(new Map<string, number>())
  const [turn, setTurn] = useState(0)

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
          if ((await finish({ job: job._id, photo: saved })) && device) {
            const piece = await convex.query(api.items.getItem, { device, id: job.item }).catch(() => null)
            await loaded(job.side === "front" ? piece?.frontImageUrl : piece?.backImageUrl)
          }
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
    if (working.current || !jobs) return null
    const mine = jobs.filter((job) => job.photoUrl && (job.step === "asked" || job.step === "made"))
    // When each can be started on: this one's own wait, and another's claim.
    const from = (job: (typeof mine)[number]) =>
      Math.max(waits.current.get(`${job._id} ${job.step}`) ?? 0, job.by && job.by !== ME ? (job.since ?? 0) + CLAIMED_MS + 500 : 0)
    const job = mine.toSorted((a, b) => from(a) - from(b))[0]
    if (!job) return null
    const ms = from(job) - Date.now()
    if (ms > 0) return ms
    void work(job)
    return null
  })

  // On to the next, now or when there's one that can be.
  useEffect(() => {
    const ms = next()
    if (ms === null) return
    const timer = setTimeout(() => setTurn((was) => was + 1), Math.min(ms, 30_000))
    return () => clearTimeout(timer)
  }, [jobs, turn])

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
