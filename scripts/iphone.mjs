// `npm run iphone`: makes the pages for the iPhone app into out/ and puts them
// in its Xcode project, ios/ (README, "The iPhone app"). The app always uses the
// live database, whichever this Mac tests on: it's on real phones, and holds the
// key to a real closet.

import { spawnSync } from "node:child_process"
import { readdir, readFile, rm } from "node:fs/promises"
import path from "node:path"
import { NEEDED } from "./bg-removal-files.mjs"
import { LIVE_URL } from "./live.mjs"

function run(command, args, env = {}) {
  const { status } = spawnSync(command, args, { stdio: "inherit", env: { ...process.env, ...env } })
  if (status !== 0) process.exit(status ?? 1)
}

run("node", ["scripts/fetch-bg-removal.mjs"])
run("node_modules/.bin/next", ["build"], { NEXT_PUBLIC_IPHONE_APP: "1", NEXT_PUBLIC_CONVEX_URL: LIVE_URL })

// Not in the app: background remover files it never loads, which a computer
// that had them all from before still has (200MB of them), and what's only for
// the site.
const models = "out/bg-removal"
const manifest = JSON.parse(await readFile(path.join(models, "resources.json"), "utf8"))
const keep = new Set(["resources.json", ...NEEDED.flatMap((key) => manifest[key].chunks.map((chunk) => chunk.name))])
for (const file of await readdir(models)) if (!keep.has(file)) await rm(path.join(models, file))
for (const file of ["back-to-app.html", "install-iphone.mp4", "install-iphone.jpg"]) await rm(path.join("out", file), { force: true })

run("node_modules/.bin/cap", ["sync", "ios"])
console.log("\nReady. In Xcode (npx cap open ios), pick your iPhone and press Run.")
