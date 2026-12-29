// The live database: the one the site and the iPhone app use, and everyone's
// closets are in. Which one a Mac tests on is its own .env.local's to say
// (`npx convex deployment select`), so that nothing done there is real.
//
//   npm run golive           puts convex/ on it (scripts/golive.mjs)
//   npm run live -- <…>      runs one of Convex's commands on it, like
//                            npm run live -- run sample:publish '{"code": "…"}'
//   npm run iphone           makes an app that uses it (scripts/iphone.mjs)
//
// The site has its address from Vercel (NEXT_PUBLIC_CONVEX_URL there). With a
// copy of this project of your own, change these two.

import { spawnSync } from "node:child_process"
import path from "node:path"
import { fileURLToPath } from "node:url"

export const LIVE = "sleek-oriole-439"
export const LIVE_URL = `https://${LIVE}.convex.cloud`

export const convexCli = path.join("node_modules", "convex", "bin", "main.js")

// Not `dev`, which is golive's to do, or `import`, which replaces what's there.
const ALLOWED = ["run", "env", "data", "export", "logs"]

/** What Convex is asked, for what was typed after `npm run live --`; null if it isn't one for here. */
export function onLive(typed) {
  if (!ALLOWED.includes(typed[0]) || typed.some((word) => /^--(prod|deployment)\b/.test(word))) return null
  return [...typed, "--deployment", LIVE]
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const args = onLive(process.argv.slice(2))
  if (!args) {
    console.error(`Runs one of these on the live database: ${ALLOWED.join(", ")}.\nFor example: npm run live -- data items\nTo put the server's code on it: npm run golive`)
    process.exit(1)
  }
  console.error(`On the LIVE database, ${LIVE}:`)
  process.exit(spawnSync(process.execPath, [convexCli, ...args], { stdio: "inherit" }).status ?? 1)
}
