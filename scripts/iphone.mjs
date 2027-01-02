// `npm run iphone`: makes the pages for the iPhone app into out/ and puts them
// in its Xcode project, ios/ (README, "The iPhone app"). The app always uses the
// live database, whichever this Mac tests on: it's on real phones, and holds the
// key to a real closet.

import { spawnSync } from "node:child_process"
import { existsSync } from "node:fs"
import { mkdir, readdir, readFile, rename, rm } from "node:fs/promises"
import path from "node:path"
import { NEEDED } from "./bg-removal-files.mjs"
import { LIVE_URL } from "./live.mjs"

function run(command, args, env = {}) {
  const { status } = spawnSync(command, args, { stdio: "inherit", env: { ...process.env, ...env } })
  if (status !== 0) process.exit(status ?? 1)
}

// The Claude app saves what it's sent in a chat to app/Claude outputs. A copy of
// a page in there would be made into a page of the app's too, and it can't be:
// nothing it needs is beside it. So copies of code go to the project's own
// "Claude outputs", which nothing's made from. Anything else stays.
const [saved, aside] = ["app/Claude outputs", "Claude outputs"]
for (const file of existsSync(saved) ? await readdir(saved) : []) {
  const { name, ext } = path.parse(file)
  if (!/^\.[cm]?[jt]sx?$/.test(ext)) continue
  await mkdir(aside, { recursive: true })
  let to = path.join(aside, file)
  for (let n = 2; existsSync(to); n++) to = path.join(aside, `${name} (${n})${ext}`)
  await rename(path.join(saved, file), to)
  console.log(`Moved a copy of code out of the app's pages: ${to}`)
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
