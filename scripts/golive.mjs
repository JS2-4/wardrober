// `npm run golive`: puts the server's code (convex/) on the live database,
// which the site and the iPhone app use (scripts/live.mjs). It says what's
// going, runs the checks, and asks first. What's in the database stays: only
// the code changes, and Convex turns away code that what's there doesn't fit.
//
// It's `convex dev --once`, since the live database is one of Convex's "dev"
// ones: `convex deploy` would go to another.

import { spawnSync } from "node:child_process"
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import os from "node:os"
import path from "node:path"
import { createInterface } from "node:readline/promises"
import { convexCli, LIVE } from "./live.mjs"
import { returnToSite, SITE, whyNot } from "./sign-in-address.mjs"

// Where the last one was, so the next can say what's new. It stays on this Mac.
const LAST = "refs/live/last"
const ENV = ".env.local"

const ask = (command, args) => {
  const { status, stdout } = spawnSync(command, args, { encoding: "utf8" })
  return status === 0 ? stdout.trim() : null
}
const run = (command, args, options = {}) => spawnSync(command, args, { stdio: "inherit", ...options }).status === 0
const stop = (why) => {
  console.error(`\n${why}\nNothing has gone live.`)
  process.exit(1)
}

// Only what's saved in git, so that what's live can always be found again.
const unsaved = ask("git", ["status", "--porcelain", "--", "convex"])
if (unsaved === null) stop("This isn't a git repository.")
if (unsaved) stop(`These changes to the server aren't committed yet:\n${unsaved}`)

const since = ask("git", ["rev-parse", "--verify", "--quiet", LAST])
const changes = ask("git", ["log", "--format=  • %s", ...(since ? [`${since}..HEAD`] : ["-5"]), "--", "convex"])
console.log(`Going live on ${LIVE}.\n`)
if (since && !changes) console.log("Nothing in the server has changed since last time. It can go again all the same.")
else console.log(`${since ? "New in the server since last time" : "The server's latest changes"}:\n${changes}`)

// Signing in comes back by way of the site (scripts/sign-in-address.mjs).
const bySite = !process.argv.includes("--convex-sign-in")
const notYet = bySite ? await whyNot() : null
if (notYet) stop(`${notYet}\n\nTo go live without that, with signing in as it was: npm run golive -- --convex-sign-in`)
if (!returnToSite(bySite)) stop("Convex Auth isn't as scripts/sign-in-address.mjs knows it, so where signing in comes back to couldn't be set.")
console.log(`\nSigning in with Google comes back to ${bySite ? SITE : "Convex's own address"}.`)

console.log("\nChecking it first. This takes about a minute.\n")
if (!run("node_modules/.bin/tsc", ["--noEmit", "-p", "convex"])) stop("The server's code has a mistake in it, above.")
if (!run("node_modules/.bin/vitest", ["run", "--reporter=dot"])) stop("A test failed, above.")

if (!process.stdin.isTTY) stop("It has to be answered in the Terminal.")
const terminal = createInterface({ input: process.stdin, output: process.stdout })
const answer = await terminal.question("\nThis changes the site and the app for everyone. Type go live to do it: ")
terminal.close()
if (answer.trim().toLowerCase() !== "go live") stop("Not this time, then.")

// Which database this Mac tests on stays as it is: Convex would change it
// (scripts/keep-env-local.cjs), and it's put back if it did anyway.
const mine = existsSync(ENV) ? readFileSync(ENV) : null
const putBack = () => {
  const now = existsSync(ENV) ? readFileSync(ENV) : null
  if (mine && (!now || !now.equals(mine))) writeFileSync(ENV, mine)
}
const folder = mkdtempSync(path.join(os.tmpdir(), "golive-"))
const which = path.join(folder, "live.env")
writeFileSync(which, `CONVEX_DEPLOYMENT=dev:${LIVE}\n`)
// Ctrl-C reaches Convex too, and this waits for it, then puts things back.
process.on("SIGINT", () => {})
const env = { ...process.env, NODE_OPTIONS: `${process.env.NODE_OPTIONS ?? ""} --require=./scripts/keep-env-local.cjs`.trim() }
const went = run(process.execPath, [convexCli, "dev", "--once", "--typecheck", "disable", "--codegen", "disable", "--tail-logs", "disable", "--env-file", which], { env })
putBack()
rmSync(folder, { recursive: true, force: true })
if (!went) stop("Convex didn't take it, for the reason above.")

run("git", ["update-ref", LAST, "HEAD"], { stdio: "ignore" })
console.log(`
The server's live. If the pages have changed too:
  • the site: press Push origin
  • your phone: npm run iphone, then press Run in Xcode`)
