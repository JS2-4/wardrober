// How the feed was left, for coming back to it from a profile or another
// section: each page is put up afresh, so without this it'd be back at its
// top. Only for this visit; and a closet that's changed reloads the page,
// which forgets it (contexts/device.ts).

// Posts shown at first, and how many more each time the end's near.
export const PAGE = 10

export const left = {
  // The post at the top of the screen, and how far down from the top of the
  // feed's own part of it that is: null is at the very top. By the post rather
  // than how far it's scrolled, since newer ones may have come in above.
  posts: { limit: PAGE, at: null as { id: string; from: number } | null },
  people: { typed: "", list: "following" as "following" | "followers", top: 0 },
}
