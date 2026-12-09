// Copies the outfit builder's line drawing (public/outfit-model/*.png) into
// convex/outfitModel.ts, where the server can read it: it's the body and pose
// an outfit's picture is made in (convex/look.ts). With it go head.png, the
// whole head for when no hat's worn, and no-bag.png and no-bag-erase.png, the
// lines to add and take away for when no bag's worn. Convex functions can't
// read the Next.js public folder, so these travel with them.
//
// Run it after changing any of them:
//   node scripts/embed-outfit-model.mjs

import { readFile, writeFile } from "node:fs/promises"

// Bottom to top, the order components/OutfitModel.tsx stacks them in.
const LAYERS = ["face", "hands", "shirt", "hoodie", "chain", "jacket", "pants", "shoes", "hat", "bag"]

const base64 = async (name) => (await readFile(`public/outfit-model/${name}.png`)).toString("base64")

const entries = []
for (const name of LAYERS) {
  entries.push(`  { name: ${JSON.stringify(name)}, png: ${JSON.stringify(await base64(name))} },`)
}

await writeFile(
  "convex/outfitModel.ts",
  [
    "// Made by scripts/embed-outfit-model.mjs from public/outfit-model/. Don't edit;",
    "// change the pictures there and run the script again.",
    "//",
    "// The outfit builder's line drawing, a PNG per layer (base64), bottom to top.",
    "export const OUTFIT_MODEL_LAYERS: { name: string; png: string }[] = [",
    ...entries,
    "]",
    "",
    "// The head for when no hat's worn, in place of the face layer: the face, without",
    "// the mark at the cap's edge, and the top of the head, which the cap covers. A",
    "// PNG (base64), the same size as the layers.",
    `export const OUTFIT_MODEL_BARE_HEAD: string = ${JSON.stringify(await base64("head"))}`,
    "",
    "// The lines the bag covers, for when no bag's worn: the shoulder, the hood's",
    "// edge, the underside of the forearm and the side of the body. A PNG (base64),",
    "// the same size as the layers.",
    `export const OUTFIT_MODEL_NO_BAG: string = ${JSON.stringify(await base64("no-bag"))}`,
    "",
    "// What to take out of the jacket layer when no bag's worn: the strap's edge, from",
    "// the shoulder to the fist, which without the strap reads as a second arm. A PNG",
    "// (base64), the same size as the layers: wherever it's opaque, the jacket isn't.",
    `export const OUTFIT_MODEL_NO_BAG_ERASE: string = ${JSON.stringify(await base64("no-bag-erase"))}`,
    "",
  ].join("\n")
)
console.log(`Wrote convex/outfitModel.ts (${LAYERS.length} layers, the bare head and the changes for no bag)`)
