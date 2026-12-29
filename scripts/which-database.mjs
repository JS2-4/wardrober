// Before `npm run dev`: says whether what's done on localhost is real.
import { existsSync, readFileSync } from "node:fs"
import { LIVE } from "./live.mjs"

const name = existsSync(".env.local") && /^NEXT_PUBLIC_CONVEX_URL=["']?https:\/\/([a-z]+-[a-z]+-\d+)\./m.exec(readFileSync(".env.local", "utf8"))?.[1]
if (name === LIVE) console.log(`\n⚠ localhost is on the LIVE database (${name}): what you change is changed for real.\n`)
else if (name) console.log(`\nlocalhost is on your test database (${name}). Nothing you do here is live.\n`)
