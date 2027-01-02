import { ConvexError } from "convex/values"
import type { QueryCtx } from "./_generated/server"

// Nobody has to sign in. Each browser makes up a long random key the first time
// it opens the app (contexts/device.ts), keeps it, and sends it with
// every call as `device`. Documents carry it as `owner`, and every function
// only reads or changes documents with the caller's own key, so each browser
// has a closet of its own and nobody can reach anyone else's.
//
// That makes the key a password in all but name. SETTINGS shows it as a
// RECOVERY CODE, so a browser whose data was cleared can be reconnected to
// its closet, or a second device can share the same one. It's 125 random
// bits, so it can't be guessed. Signing in is another way to be given it, and
// it can be changed if it gets out (convex/accounts.ts).

// Crockford base32: no I, L, O or U, so a code read off one screen and typed
// into another can't be mistaken.
const KEY_FORMAT = /^[0-9A-HJKMNP-TV-Z]{25}$/

/**
 * The key a recovery code stands for (SETTINGS → DATA & BACKUP), read the way
 * SETTINGS reads a typed one (parseRecoveryCode in contexts/device.ts):
 * dashes and case don't matter, O is 0, I and L are 1. Null if it isn't one.
 */
export function keyFromCode(code: string): string | null {
  const key = code
    .toUpperCase()
    .replace(/[^0-9A-Z]/g, "")
    .replace(/O/g, "0")
    .replace(/[IL]/g, "1")
  return KEY_FORMAT.test(key) ? key : null
}

export const isKey = (owner: string): boolean => KEY_FORMAT.test(owner)

/** The owner to read and write as. Throws for anything that isn't a key. */
export function ownerOf(device: string): string {
  if (!KEY_FORMAT.test(device)) {
    throw new ConvexError("This browser's key isn't valid. Reload the page and try again.")
  }
  return device
}

/** Whether `doc` exists and belongs to `owner`. Anything else reads as missing. */
export function owns<D extends { owner?: string }>(doc: D | null, owner: string): doc is D {
  return doc !== null && doc.owner === owner
}

// RECENTLY DELETED (convex/deleted.ts): what a closet's deleted is under this
// owner until it goes for good. No key looks like it, so no browser can ask
// for what's under it.
const BIN = "deleted:"
export const binOf = (owner: string): string => `${BIN}${owner}`
/** Whose bin this owner is, or null when it isn't one. */
export const ownerBehind = (owner: string | undefined): string | null => (owner?.startsWith(BIN) ? owner.slice(BIN.length) : null)

// How much one device can keep. Generous for a real closet, and a ceiling on
// how much of the free Convex storage someone passing through can fill.
export const LIMITS = { items: 300, sizeCharts: 30, collections: 50, posts: 200 } as const

export const LIMIT_NAMES = { items: "pieces", sizeCharts: "size charts", collections: "collections", posts: "posts" } as const

/** Throws if this device already has the most of `table` it can keep. */
export async function checkRoom(
  ctx: QueryCtx,
  table: keyof typeof LIMITS,
  owner: string,
  adding = 1
): Promise<void> {
  const limit = LIMITS[table]
  const existing = await ctx.db
    .query(table)
    .withIndex("by_owner", (q) => q.eq("owner", owner))
    .take(limit)
  if (existing.length + adding > limit) {
    throw new ConvexError(`This device can keep up to ${limit} ${LIMIT_NAMES[table]}`)
  }
}
