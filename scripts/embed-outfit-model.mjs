// Copies the outfit builder's line drawing (public/outfit-model/*.png) into
// convex/outfitModel.ts, where the server can read it: it's the body and pose
// an outfit's picture is made in (convex/look.ts). With it goes
// public/outfit-model/look-style.png, the example of how that picture is
// drawn. Convex functions can't read the Next.js public folder, so these
// travel with them.
//
// Run it after changing either:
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
    "// How an outfit's picture is drawn: an example, a PNG (base64), 255x510.",
    `export const OUTFIT_LOOK_STYLE: string = ${JSON.stringify(await base64("look-style"))}`,
    "",
  ].join("\n")
)
console.log(`Wrote convex/outfitModel.ts (${LAYERS.length} layers and the style example)`)
