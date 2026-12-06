// Copies the outfit builder's line drawing (public/outfit-model/*.png) into
// convex/outfitModel.ts, where the server can read it: it's the body and pose
// an outfit's picture is made in (convex/look.ts). Convex functions can't
// read the Next.js public folder, so the drawing travels with them.
//
// Run it after changing the drawing:
//   node scripts/embed-outfit-model.mjs

import { readFile, writeFile } from "node:fs/promises"

// Bottom to top, the order components/OutfitModel.tsx stacks them in.
const LAYERS = ["face", "hands", "shirt", "hoodie", "chain", "jacket", "pants", "shoes", "hat", "bag"]

const entries = []
for (const name of LAYERS) {
  const png = await readFile(`public/outfit-model/${name}.png`)
  entries.push(`  { name: ${JSON.stringify(name)}, png: ${JSON.stringify(png.toString("base64"))} },`)
}

await writeFile(
  "convex/outfitModel.ts",
  [
    "// Made by scripts/embed-outfit-model.mjs from public/outfit-model/. Don't edit;",
    "// change the drawing and run the script again.",
    "//",
    "// The outfit builder's line drawing, a PNG per layer (base64), bottom to top.",
    "export const OUTFIT_MODEL_LAYERS: { name: string; png: string }[] = [",
    ...entries,
    "]",
    "",
  ].join("\n")
)
console.log(`Wrote convex/outfitModel.ts (${LAYERS.length} layers)`)
