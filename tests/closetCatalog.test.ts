// The loading tile's silhouettes (app/closetCatalog.ts): measured right
// from their files, and drawn at the size the finished photo will be.
import { readFileSync } from "node:fs"
import { describe, expect, test } from "vitest"
import { decodePng } from "../convex/lookImages"
import {
  PHOTO_FILL,
  categories,
  getImageScale,
  loadingSize,
  pickerIcon,
  silhouetteBounds,
  silhouetteKey,
  silhouetteSize,
  skeletonShape,
  subcategoryOptions,
} from "../app/closetCatalog"
import { subcategoryOptions as pieceTypes } from "../app/item/[id]/pieceInfo"

// Every shape a loading tile can take: each category with no type, and
// with each of its types.
const shapes = categories.flatMap((category) =>
  [undefined, ...subcategoryOptions[category]].map((subcategory) => ({ category, subcategory }))
)
const files = [...new Set(shapes.map(({ category, subcategory }) => silhouetteKey(category, subcategory)))].filter(
  (key) => key.startsWith("/")
)

describe("loading silhouettes", () => {
  test("every one has its bounds", () => {
    for (const { category, subcategory } of shapes) {
      expect(silhouetteBounds[silhouetteKey(category, subcategory)], `${category} ${subcategory ?? ""}`).toBeDefined()
    }
  })

  test.each(files)("%s is measured from the file as it is", (file) => {
    const image = decodePng(new Uint8Array(readFileSync(`public${file}`)))
    let [left, top, right, bottom] = [image.width, image.height, 0, 0]
    for (let y = 0; y < image.height; y++) {
      for (let x = 0; x < image.width; x++) {
        if (image.data[(y * image.width + x) * 4 + 3] <= 64) continue
        left = Math.min(left, x)
        top = Math.min(top, y)
        right = Math.max(right, x + 1)
        bottom = Math.max(bottom, y + 1)
      }
    }
    const bounds = silhouetteBounds[file]
    expect(bounds.left).toBeCloseTo(left / image.width, 2)
    expect(bounds.top).toBeCloseTo(top / image.height, 2)
    expect(bounds.right).toBeCloseTo(right / image.width, 2)
    expect(bounds.bottom).toBeCloseTo(bottom / image.height, 2)
    expect(bounds.aspect).toBeCloseTo(image.width / image.height, 2)
  })

  test("are as long as the finished photo's piece, in its own shape", () => {
    for (const { category, subcategory } of shapes) {
      const bounds = silhouetteBounds[silhouetteKey(category, subcategory)]
      const { width, height } = silhouetteSize(bounds, getImageScale(category, subcategory))
      const name = `${category} ${subcategory ?? ""}`
      // A photo's piece is PHOTO_FILL of the photo, which the tile shows
      // whole at its category's scale.
      expect(Math.max(width, height), name).toBeCloseTo(PHOTO_FILL * getImageScale(category, subcategory), 6)
      expect(width / height, name).toBeCloseTo(((bounds.right - bounds.left) * bounds.aspect) / (bounds.bottom - bounds.top), 6)
      expect(Math.max(width, height), name).toBeLessThan(1)
    }
  })

  test("sit centred in the tile, whatever margin their image has", () => {
    for (const { category, subcategory } of shapes) {
      const bounds = silhouetteBounds[silhouetteKey(category, subcategory)]
      const { width, height } = loadingSize(category, subcategory)
      const style = skeletonShape(category, subcategory)
      const box = {
        left: parseFloat(String(style.left)) / 100,
        top: parseFloat(String(style.top)) / 100,
        width: parseFloat(String(style.width)) / 100,
        height: parseFloat(String(style.height)) / 100,
      }
      // The drawn shape's edges, on the tile.
      const shapeLeft = box.left + bounds.left * box.width
      const shapeRight = box.left + bounds.right * box.width
      const shapeTop = box.top + bounds.top * box.height
      const shapeBottom = box.top + bounds.bottom * box.height
      const name = `${category} ${subcategory ?? ""}`
      expect(shapeRight - shapeLeft, name).toBeCloseTo(width, 3)
      expect(shapeBottom - shapeTop, name).toBeCloseTo(height, 3)
      expect((shapeLeft + shapeRight) / 2, name).toBeCloseTo(0.5, 3)
      expect((shapeTop + shapeBottom) / 2, name).toBeCloseTo(0.5, 3)
    }
  })
  test("a T-shirt's is a touch bigger than its photo's piece, and only a T-shirt's", () => {
    for (const { category, subcategory } of shapes) {
      const photo = silhouetteSize(silhouetteBounds[silhouetteKey(category, subcategory)], getImageScale(category, subcategory))
      const bigger = category === "SHIRTS" && silhouetteKey(category, subcategory) === "/category-icons/shirts.png"
      expect(loadingSize(category, subcategory).width / photo.width, `${category} ${subcategory ?? ""}`).toBeCloseTo(bigger ? 1.1 : 1, 6)
      expect(loadingSize(category, subcategory).width).toBeLessThan(0.9)
    }
  })
})

describe("the Add Item form's picker", () => {
  test("every type has a picture, there in public/, and no two in a category the same", () => {
    for (const category of categories) {
      const icons = subcategoryOptions[category].map((subcategory) => pickerIcon(category, subcategory))
      for (const icon of icons) expect(readFileSync(`public${icon}`).length).toBeGreaterThan(500)
      expect(new Set(icons).size, category).toBe(icons.length)
    }
  })

  test("the piece page's list of types is the same", () => {
    expect(pieceTypes).toEqual(subcategoryOptions)
  })
})
