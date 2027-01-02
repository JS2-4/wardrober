// What's in SETTINGS (components/SettingsModal.tsx), and where: the pages its
// menu opens, and every setting on them, for SEARCH SETTINGS to find. A new
// setting goes in the list below too, or it can't be searched for.

export type SettingsPage = "profile" | "account" | "appearance" | "notifications" | "ai" | "data" | "help" | "deleted" | "codes"

/** The menu, in order. */
export const SETTINGS_PAGES: { key: SettingsPage; label: string }[] = [
  { key: "profile", label: "PROFILE" },
  { key: "account", label: "ACCOUNT" },
  { key: "appearance", label: "APPEARANCE" },
  { key: "notifications", label: "NOTIFICATIONS" },
  { key: "ai", label: "AI FEATURES" },
  { key: "data", label: "DATA & BACKUP" },
  { key: "help", label: "HELP & ABOUT" },
]

/** Pages of a page's, opened from it rather than from the menu. */
export const SETTINGS_SUBPAGES: { key: SettingsPage; label: string; of: SettingsPage }[] = [
  { key: "deleted", label: "RECENTLY DELETED", of: "data" },
  { key: "codes", label: "CODES & BACKUPS", of: "data" },
]

export const labelOf = (page: SettingsPage) => [...SETTINGS_PAGES, ...SETTINGS_SUBPAGES].find(({ key }) => key === page)!.label
// A page's own name, and the one it's a page of.
const placeOf = (page: SettingsPage) => `${labelOf(page)} ${SETTINGS_SUBPAGES.filter(({ key }) => key === page).map(({ of }) => labelOf(of)).join()}`

// Not every setting's there for everyone: one that isn't, isn't found.
export type SettingsHave = {
  profile: boolean
  account: boolean
  // Any service to sign in with (convex/signInServices.ts).
  signIn: boolean
  // Any of the pieces the demo starts with, and nothing but them.
  examples: boolean
  demo: boolean
  // Anything of theirs to delete.
  closet: boolean
  // On a computer, which has the code for a phone to scan.
  computer: boolean
}

export type FoundSetting = {
  name: string
  page: SettingsPage
  // The one it's part of, where that has another name: what's scrolled to
  // (`data-setting` in the page).
  at?: string
  // Somewhere else altogether, opened straight away.
  href?: string
}

type Setting = FoundSetting & {
  // What else it might be looked for as.
  words: string
  when?: (have: SettingsHave) => boolean
}

const SETTINGS: Setting[] = [
  { name: "EDIT PROFILE", page: "profile", words: "photo picture avatar banner cover header username handle display name bio", when: (have) => have.profile },
  { name: "PRIVATE PROFILE", page: "profile", words: "privacy public followers approve", when: (have) => have.profile },
  { name: "SHOW MY CALENDAR", page: "profile", words: "worn outfits followers privacy hide", when: (have) => have.profile },
  { name: "SHOW MY FIT PICTURES", page: "profile", at: "SHOW MY CALENDAR", words: "selfies photos calendar followers privacy hide", when: (have) => have.profile },
  { name: "SUGGEST MY PROFILE", page: "profile", words: "suggested discover people privacy hide", when: (have) => have.profile },
  { name: "BLOCKED", page: "profile", words: "block unblock people", when: (have) => have.profile },
  { name: "DELETE PROFILE", page: "profile", words: "remove posts followers", when: (have) => have.profile },
  { name: "MAKE A PROFILE", page: "profile", words: "create username photo bio", when: (have) => !have.profile },
  { name: "SIGN IN", page: "account", words: "log login google apple email", when: (have) => have.signIn && !have.account },
  { name: "SIGN OUT", page: "account", words: "log logout google apple email", when: (have) => have.account },
  { name: "REMOVE ACCOUNT", page: "account", words: "delete google apple email disconnect", when: (have) => have.account },
  { name: "DARK MODE", page: "appearance", words: "light theme night black white color colour display" },
  { name: "GROUP BY TYPE", page: "appearance", words: "wardrobe headings closet sort order categories clothing" },
  { name: "OUTFIT VIEW", page: "appearance", words: "wardrobe models flat lay switch" },
  { name: "FEED LAYOUT", page: "appearance", words: "posts horizontal vertical side by side scroll swipe sideways direction" },
  { name: "START THE DEMO OVER", page: "appearance", at: "EXAMPLES", words: "wardrobe sample reset restart closet", when: (have) => have.demo },
  { name: "REMOVE EXAMPLE PIECES", page: "appearance", at: "EXAMPLES", words: "wardrobe sample delete demo closet", when: (have) => have.examples },
  { name: "NOTIFICATION PREFERENCES", page: "notifications", words: "alerts bell push likes follows ratings" },
  { name: "USE AI", page: "ai", words: "artificial intelligence anthropic claude google ratings analyze enhance photos privacy off" },
  { name: "RECENTLY DELETED", page: "deleted", words: "bin trash undo undelete restore put back pieces outfits" },
  { name: "RECOVERY CODE", page: "codes", words: "key show copy restore password device" },
  { name: "USE ANOTHER CODE", page: "codes", at: "RECOVERY CODE", words: "recovery switch closet device key" },
  { name: "NEW CODE", page: "codes", at: "RECOVERY CODE", words: "recovery change reset stolen key" },
  { name: "BACKUP", page: "codes", words: "export import save download restore file zip copy" },
  { name: "DELETE MY CLOSET", page: "data", words: "remove erase everything all", when: (have) => have.closet },
  { name: "SIZING HELP", page: "help", href: "/sizing", words: "sizes measurements fit chart" },
  { name: "TUTORIALS", page: "help", words: "tips guide how notes hints hide help" },
  { name: "OPEN ON YOUR PHONE", page: "help", words: "qr code scan install iphone android", when: (have) => have.computer },
  { name: "PRIVACY", page: "help", href: "/privacy", words: "policy" },
  { name: "TERMS", page: "help", href: "/terms", words: "service rules legal" },
  { name: "ACCESSIBILITY", page: "help", href: "/accessibility", words: "statement keyboard screen reader" },
]

const wordsOf = (text: string) => text.toLowerCase().match(/[a-z0-9]+/g) ?? []
// Words that say nothing about which, unless they're all there is.
const FILLER = new Set(["to", "the", "of", "in", "for", "and", "how"])

/**
 * The settings `typed` might mean: each word of it starts one of a setting's
 * own words, its page's, or something else it might be called. Those it
 * names come first. None until there's a word to go on.
 */
export function findSettings(typed: string, have: SettingsHave): FoundSetting[] {
  const all = wordsOf(typed)
  if (all.length === 0) return []
  const telling = all.filter((word) => !FILLER.has(word))
  const asked = telling.length > 0 ? telling : all
  const starts = (words: string[]) => asked.every((word) => words.some((other) => other.startsWith(word)))
  const rank = ({ name, page, words }: Setting) => {
    const named = wordsOf(name)
    if (named.join(" ").startsWith(asked.join(" "))) return 0
    if (starts(named)) return 1
    return starts([...named, ...wordsOf(placeOf(page)), ...wordsOf(words)]) ? 2 : null
  }
  return SETTINGS.filter(({ when }) => !when || when(have))
    .map((setting) => ({ setting, at: rank(setting) }))
    .filter((found): found is { setting: Setting; at: number } => found.at !== null)
    .sort((a, b) => a.at - b.at)
    .map(({ setting: { name, page, at, href } }) => ({ name, page, ...(at && { at }), ...(href && { href }) }))
}
