// @vitest-environment node
// Cutting photos out (app/photoPipeline.ts): started on as they're picked, one
// at a time, those that are saved ahead of those that aren't, and let go of
// when they're taken out of the form.
import { afterEach, beforeEach, expect, test, vi } from "vitest"

let { cutOutPhoto, dropCutOut, finishedPhoto, keepCutOut, startCutOut } = await import("../app/photoPipeline")

type Task = { task: string; file: Blob; cutout?: Blob; category?: string }
// The workers there are, each with what it was asked, and whether it's been stopped.
let workers: { asked: Task; stopped: boolean; answer: (reply: object) => Promise<void> }[] = []
const names = new Map<Blob, string>()
const photo = (name: string) => {
  const file = new Blob([name])
  names.set(file, name)
  return file
}
const settle = async () => {
  for (let i = 0; i < 20; i++) await Promise.resolve()
}
const going = () => workers.filter(({ stopped }) => !stopped).map(({ asked }) => `${asked.task} ${names.get(asked.file) ?? "?"}`)

beforeEach(async () => {
  // With nothing in the line from the test before.
  vi.resetModules()
  ;({ cutOutPhoto, dropCutOut, finishedPhoto, keepCutOut, startCutOut } = await import("../app/photoPipeline"))
  vi.useFakeTimers()
  workers = []
  vi.stubGlobal("window", { location: { origin: "https://wardrober.app" } })
  vi.stubGlobal(
    "Worker",
    class {
      onmessage: ((event: { data: object }) => void) | null = null
      mine!: (typeof workers)[number]
      postMessage(asked: Task) {
        this.mine = {
          asked,
          stopped: false,
          answer: async (data) => {
            this.onmessage?.({ data })
            await settle()
          },
        }
        workers.push(this.mine)
      }
      terminate() {
        this.mine.stopped = true
      }
    }
  )
  // Here at once. A real Response is read in its own time, which on a busy
  // computer can be after these have looked.
  const made = new Blob(["made"])
  vi.stubGlobal("fetch", async () => ({ ok: true, status: 200, json: async () => ({ storageId: "saved" }), blob: async () => made }))
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

const kind = { category: "SHIRTS", subcategory: "T-SHIRTS", generateUploadUrl: async () => "upload" }

test("a photo's cut out while the form's filled in, and saving it only finishes it off, as what it's said to be by then", async () => {
  const shirt = photo("shirt")
  startCutOut(shirt)
  startCutOut(shirt)
  expect(going()).toEqual(["cut shirt"])
  const cutout = new Blob(["cut"])
  await workers[0].answer({ blob: cutout })
  const saved = cutOutPhoto(shirt, kind)
  await settle()
  expect(workers).toHaveLength(2)
  expect(workers[1].asked).toMatchObject({ task: "process", file: shirt, cutout, category: "SHIRTS" })
  await workers[1].answer({ blob: new Blob(["done"]) })
  expect(await saved).toBe("saved")
})

test("one that's saved before it's done is waited for, not started over", async () => {
  const shirt = photo("shirt")
  startCutOut(shirt)
  const saved = cutOutPhoto(shirt, kind)
  await settle()
  expect(going()).toEqual(["cut shirt"])
  await workers[0].answer({ blob: new Blob(["cut"]) })
  expect(going()).toEqual(["process shirt"])
  await workers[1].answer({ blob: new Blob(["done"]) })
  expect(await saved).toBe("saved")
})

test("one at a time, and what's saved goes ahead of what's only been picked", async () => {
  const [front, back, other] = ["front", "back", "other"].map(photo)
  startCutOut(front)
  startCutOut(back)
  void cutOutPhoto(other, kind)
  void finishedPhoto("https://photos/made", null, kind).catch(() => {})
  await settle()
  expect(going()).toEqual(["cut front"])
  await workers[0].answer({ blob: new Blob(["cut"]) })
  expect(going()).toEqual(["cut other"])
  await workers[1].answer({ blob: new Blob(["cut"]) })
  expect(going()).toEqual(["process other", "finish ?"])
  await workers[3].answer({ blob: new Blob(["done"]), shape: { coverage: 1, aspect: 1 } })
  expect(going()).toEqual(["process other", "cut back"])
})

test("taken out of the form, it's let go of, and the next starts; once it's saved, it isn't", async () => {
  const [first, second, third] = ["first", "second", "third"].map(photo)
  startCutOut(first)
  startCutOut(second)
  startCutOut(third)
  dropCutOut(first)
  await settle()
  expect(going()).toEqual(["cut second"])
  keepCutOut(second)
  dropCutOut(second)
  dropCutOut(third)
  await settle()
  expect(going()).toEqual(["cut second"])
  await workers[1].answer({ blob: new Blob(["cut"]) })
  expect(going()).toEqual([])
  // Picked again, it's started on again.
  startCutOut(third)
  await settle()
  expect(going()).toEqual(["cut third"])
})

test("one that goes wrong is tried again when it's saved, and one that's lost doesn't hold up the rest", async () => {
  const [shirt, pants] = ["shirt", "pants"].map(photo)
  startCutOut(shirt)
  await workers[0].answer({ error: "no memory" })
  startCutOut(shirt)
  startCutOut(pants)
  await settle()
  expect(going()).toEqual(["cut shirt"])
  await vi.advanceTimersByTimeAsync(150_000)
  await settle()
  expect(going()).toEqual(["cut pants"])
  void cutOutPhoto(shirt, kind)
  await settle()
  await workers[2].answer({ blob: new Blob(["cut"]) })
  expect(going()).toEqual(["cut shirt"])
})

test("in the iPhone app, a made picture iOS can't cut out cleanly is done again by the model", async () => {
  vi.resetModules()
  vi.stubEnv("NEXT_PUBLIC_IPHONE_APP", "1")
  vi.stubGlobal("window", { location: { origin: "capacitor://localhost" }, wardroberCutOut: true })
  const { finishedPhoto: finish } = await import("../app/photoPipeline")
  const shape = { coverage: 1, aspect: 1 }
  const good = new Blob(["good"])
  const made = finish("https://photos/made", null, kind)
  await vi.advanceTimersByTimeAsync(0)
  expect(workers[0].asked).toMatchObject({ task: "finish", byPhone: true })
  await workers[0].answer({ blob: new Blob(["bad"]), shape, clean: false, byPhone: true })
  expect(workers[1].asked).toMatchObject({ task: "finish", byPhone: false })
  await workers[1].answer({ blob: good, shape, clean: true, byPhone: false })
  expect(await made).toBe(good)
  // Done by the model already, there's no more to try.
  const other = finish("https://photos/made", null, kind)
  const refused = expect(other).rejects.toThrow("didn't cut out cleanly")
  await vi.advanceTimersByTimeAsync(0)
  await workers[2].answer({ blob: new Blob(["bad"]), shape, clean: false, byPhone: false })
  await refused
  expect(workers).toHaveLength(3)
  vi.unstubAllEnvs()
})
