// @vitest-environment node
// Cutting a photo out with what iOS has (app/byPhone.ts), in the iPhone app:
// what's sent and what comes back, and that anything short of an answer is
// left to the model, as it is everywhere else.
import { afterEach, beforeEach, expect, test, vi } from "vitest"

const mask = vi.fn()
vi.mock("@capacitor/core", () => ({ registerPlugin: () => ({ mask }) }))

async function phone({ app = "1", has = true }: { app?: string; has?: boolean } = {}) {
  vi.resetModules()
  vi.stubEnv("NEXT_PUBLIC_IPHONE_APP", app)
  vi.stubGlobal("window", { location: { origin: "capacitor://localhost" }, wardroberCutOut: has || undefined })
  return await import("../app/byPhone")
}
beforeEach(() => {
  mask.mockReset()
  vi.spyOn(console, "warn").mockImplementation(() => {})
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
})
const photo = new Blob([new Uint8Array([255, 216, 0, 7])])
const answer = (alpha: number[], width: number, height: number) => ({ found: true, mask: Buffer.from(alpha).toString("base64"), width, height })

test("a photo goes as it is, and how much of each pixel is the piece comes back", async () => {
  const { maskByPhone } = await phone()
  mask.mockResolvedValue(answer([0, 128, 255, 3, 4, 5], 3, 2))
  const made = await maskByPhone(photo)
  expect(mask).toHaveBeenCalledWith({ photo: Buffer.from([255, 216, 0, 7]).toString("base64") })
  expect(made).toMatchObject({ width: 3, height: 2 })
  expect([...made!.alpha]).toEqual([0, 128, 255, 3, 4, 5])
})

test("only the iPhone app asks, and only where iOS can", async () => {
  for (const where of [{ app: "" }, { has: false }]) {
    const { maskByPhone, phoneCutsOut } = await phone(where)
    expect(phoneCutsOut()).toBe(false)
    expect(await maskByPhone(photo)).toBeNull()
  }
  expect(mask).not.toHaveBeenCalled()
})

test("nothing found, something wrong, or an answer that doesn't add up is left to the model", async () => {
  const { maskByPhone } = await phone()
  mask.mockResolvedValueOnce({ found: false })
  expect(await maskByPhone(photo)).toBeNull()
  mask.mockRejectedValueOnce(new Error("no memory"))
  expect(await maskByPhone(photo)).toBeNull()
  mask.mockResolvedValueOnce(answer([1, 2, 3], 3, 2))
  expect(await maskByPhone(photo)).toBeNull()
})

test("and so is one that never answers", async () => {
  const { maskByPhone } = await phone()
  vi.useFakeTimers()
  mask.mockReturnValue(new Promise(() => {}))
  const made = maskByPhone(photo)
  await vi.advanceTimersByTimeAsync(8_000)
  expect(await made).toBeNull()
})

test("however big, it's the same there and back", async () => {
  const { toBase64, fromBase64 } = await phone()
  const bytes = Uint8Array.from({ length: 200_003 }, (_, i) => (i * 7) % 256)
  const text = toBase64(bytes)
  expect(text).toBe(Buffer.from(bytes).toString("base64"))
  expect(Buffer.from(fromBase64(text)).equals(Buffer.from(bytes))).toBe(true)
})
