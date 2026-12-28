import { v } from "convex/values"

// What a profile's username, name and bio, and a post's caption, can be: for
// the server (convex/profiles.ts, convex/posts.ts) and the forms that ask.

/**
 * A person as others are shown them (cardOf in convex/profiles.ts). Here,
 * rather than there, since the modules about profiles import one another, and
 * whichever's loaded first would find it missing.
 */
export const vCard = v.object({ username: v.string(), name: v.union(v.string(), v.null()), pictureUrl: v.union(v.string(), v.null()) })

/** Lowercase letters, numbers, dots and underscores; a dot only between others. */
export const USERNAME = /^(?!\.)(?!.*\.\.)(?!.*\.$)[a-z0-9._]{3,20}$/
export const USERNAME_RULE = "A username is 3 to 20 letters, numbers, dots or underscores"

/** The longest each is kept, in characters. */
export const LONGEST_PROFILE = { username: 20, name: 40, bio: 150, caption: 300 } as const
export const BIO_LINES = 5
export const CAPTION_LINES = 8

/** What's typed for a username, as one: "@Joseph S0n" is "josephs0n". */
export const asUsername = (typed: string): string =>
  typed
    .toLowerCase()
    .replace(/[^a-z0-9._]/g, "")
    .slice(0, LONGEST_PROFILE.username)

// Names that would pass for the app itself, or its owner's say-so.
export const RESERVED = new Set([
  "about",
  "account",
  "admin",
  "administrator",
  "api",
  "help",
  "home",
  "login",
  "me",
  "mod",
  "moderator",
  "null",
  "official",
  "privacy",
  "profile",
  "root",
  "security",
  "settings",
  "staff",
  "support",
  "system",
  "team",
  "undefined",
  "verified",
  "wardrobe",
  "wardrober",
])
