// Loaded into Convex's command line while it goes live (scripts/golive.mjs).
// Whatever database `convex dev` pushes to, it also writes into .env.local as
// the one to use from then on, which would leave this Mac testing on the live
// one. Here, what it writes there goes nowhere.

/* eslint-disable @typescript-eslint/no-require-imports -- a script loaded with --require */
const fs = require("node:fs")
const os = require("node:os")
const path = require("node:path")

const kept = path.resolve(".env.local")
const isKept = (file) => typeof file === "string" && path.resolve(file) === kept

const { openSync, writeFileSync } = fs
fs.openSync = (file, flags, ...rest) => openSync(isKept(file) && /[wa+]/.test(String(flags ?? "r")) ? os.devNull : file, flags, ...rest)
fs.writeFileSync = (file, ...rest) => writeFileSync(isKept(file) ? os.devNull : file, ...rest)
