// @vitest-environment node
// NEW RECOVERY CODE in the browser (contexts/device.ts): however a change is
// cut short, the browser ends up with the key its closet is under.
import { beforeEach, describe, expect, test, vi } from "vitest"

const OLD = "A".repeat(25)
const KEY = "wardroberDevice"
const NEXT = "wardroberNextKey"

const stored = new Map<string, string>()
let device: typeof import("../contexts/device")

beforeEach(async () => {
  stored.clear()
  stored.set(KEY, OLD)
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => stored.get(key) ?? null,
    setItem: (key: string, value: string) => void stored.set(key, value),
    removeItem: (key: string) => void stored.delete(key),
  })
  vi.stubGlobal("window", new EventTarget())
  vi.resetModules()
  device = await import("../contexts/device")
})

const closetUnder = (...keys: string[]) => async (key: string) => keys.includes(key)

describe("a change of key", () => {
  test("is written down before it starts, and tidied away once it's done", () => {
    const key = device.startKeyChange()
    expect(key).toMatch(/^[0-9A-HJKMNP-TV-Z]{25}$/)
    expect(device.keyOnItsWay()?.key).toBe(key)
    expect(stored.get(KEY)).toBe(OLD)
    device.finishKeyChange(key)
    expect(stored.get(KEY)).toBe(key)
    expect(device.keyOnItsWay()).toBeNull()
  })

  test("that went through, but whose page never heard, is picked up", async () => {
    const key = device.startKeyChange()
    await device.settleKeyChange(closetUnder(key), OLD)
    expect(stored.get(KEY)).toBe(key)
    expect(stored.has(NEXT)).toBe(false)
  })

  test("that hasn't gone through yet is left alone, then dropped", async () => {
    const key = device.startKeyChange()
    await device.settleKeyChange(closetUnder(OLD), OLD)
    expect(device.keyOnItsWay()?.key).toBe(key)
    stored.set(NEXT, `${key}.${Date.now() - 10 * 60 * 1000}`)
    await device.settleKeyChange(closetUnder(OLD), OLD)
    expect(device.keyOnItsWay()).toBeNull()
    expect(stored.get(KEY)).toBe(OLD)
  })

  test("isn't dropped while neither key opens anything", async () => {
    const key = device.startKeyChange()
    stored.set(NEXT, `${key}.0`)
    await device.settleKeyChange(closetUnder(), OLD)
    expect(device.keyOnItsWay()?.key).toBe(key)
  })

  test("tried again goes to the same key", () => {
    expect(device.startKeyChange()).toBe(device.startKeyChange())
  })

  test("doesn't start in a browser that won't write it down", () => {
    vi.stubGlobal("localStorage", {
      getItem: () => null,
      setItem: () => {
        throw new Error("QuotaExceeded")
      },
    })
    expect(() => device.startKeyChange()).toThrow()
  })
})
