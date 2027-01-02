import { afterEach, describe, expect, test, vi } from "vitest"
import { mainPieces, weekOf, weekTitle } from "../app/feed/week"

describe("a week of your outfits", () => {
  afterEach(() => void vi.useRealTimers())

  test("goes from Sunday to Saturday, across a year and a change of the clocks", () => {
    expect(weekOf("2027-01-01").days).toEqual(["2026-12-27", "2026-12-28", "2026-12-29", "2026-12-30", "2026-12-31", "2027-01-01", "2027-01-02"])
    expect(weekOf("2026-12-27").name).toBe("2026-12-27")
    expect(weekOf("2027-01-02").name).toBe("2026-12-27")
    expect(weekOf("2027-01-03", -1).name).toBe("2026-12-27")
    expect(weekOf("2027-03-14", 1).name).toBe("2027-03-21")
    for (const day of ["2027-03-14", "2027-11-07"]) expect(new Set(weekOf(day).days).size).toBe(7)
  })

  test("knows this week, and no other", () => {
    vi.useFakeTimers({ now: new Date(2027, 0, 1, 23, 30) })
    expect([weekOf("2027-01-01", -1), weekOf("2027-01-01"), weekOf("2027-01-01", 1)].map((week) => week.isThisWeek)).toEqual([false, true, false])
  })

  test("is called by its first and last days", () => {
    const now = new Date(2027, 0, 1)
    expect(weekTitle(weekOf("2027-01-01"), now)).toBe("DEC 27 – JAN 2")
    expect(weekTitle(weekOf("2027-01-05"), now)).toBe("JAN 3 – 9")
    expect(weekTitle(weekOf("2026-12-20"), now)).toBe("DEC 20 – 26")
    expect(weekTitle(weekOf("2025-06-10"), now)).toBe("JUN 8 – 14 ’25")
  })
})

describe("what a day's tile shows of an outfit", () => {
  const piece = (slot: string, frontImageUrl: string | null = "photo") => ({ slot, frontImageUrl })
  const shown = (...slots: string[]) => mainPieces(slots.map((slot) => piece(slot))).map(({ slot }) => slot)

  test("its clothes and shoes, not its accessories", () => {
    expect(shown("SHIRT", "PANTS", "FOOTWEAR", "ACCESSORY", "ACCESSORY")).toEqual(["SHIRT", "PANTS", "FOOTWEAR"])
    expect(shown("SHIRT", "LONG SLEEVE", "PANTS", "FOOTWEAR")).toHaveLength(4)
  })

  test("four at most: the long sleeve goes first, then the shirt", () => {
    expect(shown("SHIRT", "LONG SLEEVE", "PANTS", "FOOTWEAR", "OUTERWEAR 1")).toEqual(["SHIRT", "PANTS", "FOOTWEAR", "OUTERWEAR 1"])
    expect(shown("SHIRT", "PANTS", "FOOTWEAR", "OUTERWEAR 1", "OUTERWEAR 2")).toEqual(["PANTS", "FOOTWEAR", "OUTERWEAR 1", "OUTERWEAR 2"])
    expect(shown("SHIRT", "LONG SLEEVE", "PANTS", "FOOTWEAR", "OUTERWEAR 1", "OUTERWEAR 2")).toEqual(["PANTS", "FOOTWEAR", "OUTERWEAR 1", "OUTERWEAR 2"])
  })

  test("only what has a photo, and its accessories if that's all there is", () => {
    expect(mainPieces([piece("SHIRT", null), piece("PANTS")])).toHaveLength(1)
    expect(shown("ACCESSORY", "ACCESSORY")).toHaveLength(2)
  })
})
