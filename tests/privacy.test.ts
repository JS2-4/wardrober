// @vitest-environment node
// PRIVACY (app/privacy/page.tsx) says what's kept. A new table is something
// new that's kept, so this stops until the page has been read again: once it
// says so (or it's nothing about anyone), add the table here, and change the
// page's UPDATED.
import { expect, test } from "vitest"
import schema from "../convex/schema"

const ACCOUNTED_FOR = {
  items: "clothes",
  outfits: "outfits",
  collections: "collections",
  wears: "calendar and selfies",
  bodyProfile: "measurements",
  sizeCharts: "size charts",
  visitorRatings: "stars given to shared outfits",
  pieceRatings: "stars given to shared pieces",
  users: "accounts",
  aiUse: "daily counts",
  wardrobeReviews: "what AI writes about the wardrobe",
  profiles: "profiles",
  posts: "what's posted on one",
  reactions: "likes and stars given to posts",
  notices: "notifications",
  follows: "who follows whom",
  blocks: "who's blocked",
  aiChoices: "whether AI may be used",
  enhancements: "photos while they're being enhanced",
  reports: "what's been reported",
  suspended: "whose profile was taken down",
  // Bookkeeping, about files and backups rather than people.
  fileOwners: "whose each photo is",
  backupStatus: "when a closet was last backed up",
  unlockedDevices: "no longer used",
  sampleFiles: "the demo's photos",
}

test("everything that's kept is on the privacy page", () => {
  expect(Object.keys(schema.tables).sort()).toEqual(Object.keys(ACCOUNTED_FOR).sort())
})
