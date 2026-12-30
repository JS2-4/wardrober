// @vitest-environment node
// Photos enhanced while something else is on the screen (app/enhancing.ts).
import { expect, test, vi } from "vitest"
import type { Id } from "../convex/_generated/dataModel"
import { enhanceMeanwhile, enhancingNow, sayOfPhoto, stopEnhancing } from "../app/enhancing"

const photo = (name: string) => name as Id<"_storage">
const words = (error: unknown) => (error instanceof Error ? error.message : "?")
const NOT = { busy: false, error: null }

/** One that's done when it's told to be. */
function later() {
  let done!: (made: Id<"_storage">) => void
  let fail!: (error: Error) => void
  const made = new Promise<Id<"_storage">>((resolve, reject) => ([done, fail] = [resolve, reject]))
  return { make: () => made, done, fail }
}

test("it's busy until the new one's saved, and only on its own side", async () => {
  const front = later()
  let saved!: () => void
  const save = vi.fn(() => new Promise<void>((resolve) => (saved = resolve)))
  const going = enhanceMeanwhile("shirt", "front", { make: front.make, save, words })
  expect(enhancingNow("shirt", "front")).toEqual({ busy: true, error: null })
  expect(enhancingNow("shirt", "back")).toEqual(NOT)
  expect(enhancingNow("jeans", "front")).toEqual(NOT)
  front.done(photo("new"))
  await vi.waitFor(() => expect(save).toHaveBeenCalledWith("new"))
  expect(enhancingNow("shirt", "front").busy).toBe(true)
  saved()
  await going
  expect(enhancingNow("shirt", "front")).toEqual(NOT)
})

test("what went wrong is said, until it's tried again or put away", async () => {
  const save = vi.fn()
  const fails = { make: () => Promise.reject(new Error("No more today.")), save, words }
  await enhanceMeanwhile("shirt", "back", fails)
  expect(enhancingNow("shirt", "back")).toEqual({ busy: false, error: "No more today." })
  expect(save).not.toHaveBeenCalled()
  const again = later()
  const going = enhanceMeanwhile("shirt", "back", { ...again, save, words })
  expect(enhancingNow("shirt", "back")).toEqual({ busy: true, error: null })
  sayOfPhoto("shirt", "back", null)
  expect(enhancingNow("shirt", "back").busy).toBe(true)
  again.fail(new Error("Still not."))
  await going
  sayOfPhoto("shirt", "back", null)
  expect(enhancingNow("shirt", "back")).toEqual(NOT)
})

test("a photo that's been changed since doesn't get the old one's", async () => {
  const [old, next] = [later(), later()]
  const save = vi.fn(async () => {})
  const first = enhanceMeanwhile("shoes", "front", { make: old.make, save, words })
  stopEnhancing("shoes", "front")
  expect(enhancingNow("shoes", "front")).toEqual(NOT)
  const second = enhanceMeanwhile("shoes", "front", { make: next.make, save, words })
  old.done(photo("of the old one"))
  await first
  expect(save).not.toHaveBeenCalled()
  expect(enhancingNow("shoes", "front").busy).toBe(true)
  next.done(photo("of the new one"))
  await second
  expect(save.mock.calls).toEqual([["of the new one"]])
  expect(enhancingNow("shoes", "front")).toEqual(NOT)
})
