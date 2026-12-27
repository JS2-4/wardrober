import { describe, expect, test } from "vitest"
import { hasOwnPiece } from "../app/firstPiece"

describe("hasOwnPiece", () => {
  test("an empty closet has none", () => {
    expect(hasOwnPiece([], 0)).toBe(false)
  })

  test("nor does one of only example pieces", () => {
    expect(hasOwnPiece([{ example: true }, { example: true }], 0)).toBe(false)
  })

  test("a piece without the example mark is yours", () => {
    expect(hasOwnPiece([{ example: true }, {}], 0)).toBe(true)
    expect(hasOwnPiece([{ example: false }], 0)).toBe(true)
  })

  test("so is one still on its way in", () => {
    expect(hasOwnPiece([], 1)).toBe(true)
    expect(hasOwnPiece([{ example: true }], 1)).toBe(true)
  })
})
