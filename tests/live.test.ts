// @vitest-environment node
// Going live (scripts/golive.mjs) and what's run on the live database
// (scripts/live.mjs): that neither can leave this Mac testing on it, and that
// a command for it can't be sent anywhere else, or be one that would replace it.
import { spawnSync } from "node:child_process"
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs"
import os from "node:os"
import path from "node:path"
import { expect, test } from "vitest"
import { LIVE, LIVE_URL, onLive } from "../scripts/live.mjs"

test("a command for the live database goes there, as it was typed", () => {
  expect(onLive(["run", "sample:publish", '{"code": "A B"}'])).toEqual(["run", "sample:publish", '{"code": "A B"}', "--deployment", LIVE])
  expect(onLive(["env", "list", "--names-only"])).toEqual(["env", "list", "--names-only", "--deployment", LIVE])
})

test("one that would push, replace what's there or go somewhere else isn't run", () => {
  for (const typed of [[], ["dev", "--once"], ["deploy"], ["import", "x.zip"], ["run", "x", "--prod"], ["run", "x", "--deployment", "other"], ["run", "x", "--deployment=other"]]) {
    expect(onLive(typed), typed.join(" ")).toBeNull()
  }
})

test("the iPhone app is made for the live database, whatever this Mac tests on", () => {
  const script = readFileSync(new URL("../scripts/iphone.mjs", import.meta.url), "utf8")
  expect(LIVE_URL).toBe(`https://${LIVE}.convex.cloud`)
  expect(script).toMatch(/\["build"\], \{[^}]*NEXT_PUBLIC_CONVEX_URL: LIVE_URL/)
})

// The way Convex's own command line writes it (node_modules/convex/src/bundler/fs.ts).
test("while it goes live, .env.local is left as it was, and nothing else is", () => {
  const folder = mkdtempSync(path.join(os.tmpdir(), "keep-"))
  const file = (name: string) => path.join(folder, name)
  writeFileSync(file(".env.local"), "CONVEX_DEPLOYMENT=dev:mine-1\n")
  const keep = new URL("../scripts/keep-env-local.cjs", import.meta.url).pathname
  const writes = `
    const fs = require("fs")
    for (const name of [".env.local", "other.txt"]) { const fd = fs.openSync(name, "w"); fs.writeFileSync(fd, "live"); fs.closeSync(fd) }
    fs.writeFileSync(".env.local", "live")
    process.stdout.write(fs.readFileSync(".env.local", "utf8"))`
  const { status, stdout, stderr } = spawnSync(process.execPath, ["--require", keep, "-e", writes], { cwd: folder, encoding: "utf8" })
  expect(stderr).toBe("")
  expect(status).toBe(0)
  expect(stdout).toBe("CONVEX_DEPLOYMENT=dev:mine-1\n")
  expect(readFileSync(file(".env.local"), "utf8")).toBe("CONVEX_DEPLOYMENT=dev:mine-1\n")
  expect(readFileSync(file("other.txt"), "utf8")).toBe("live")
})
