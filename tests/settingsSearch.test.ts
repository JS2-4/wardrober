// @vitest-environment node
// SEARCH SETTINGS (components/settingsSearch.ts): that what's looked for is
// found, by its name or another for it, and only what's there for them; and
// that everything it can find is somewhere to be found.
import { readFileSync } from "node:fs"
import { expect, test } from "vitest"
import { findSettings, labelOf, SETTINGS_PAGES, type SettingsHave } from "../components/settingsSearch"

const mine: SettingsHave = { profile: true, account: true, signIn: true, examples: false, demo: false, closet: true, computer: false }
const visitor: SettingsHave = { profile: false, account: false, signIn: true, examples: true, demo: true, closet: false, computer: true }
const names = (typed: string, have = mine) => findSettings(typed, have).map(({ name }) => name)

test("finds a setting by its name, however it's typed", () => {
  expect(names("dark mode")).toEqual(["DARK MODE"])
  expect(names("  Dark ")[0]).toBe("DARK MODE")
  expect(names("mode dark")).toEqual(["DARK MODE"])
  expect(names("a.i.")).toEqual(["USE AI"])
  expect(names("ai")).toContain("USE AI")
})

test("finds one by another name, the old ones too", () => {
  expect(names("light")).toContain("DARK MODE")
  expect(names("avatar")).toEqual(["EDIT PROFILE"])
  expect(names("export")).toEqual(["BACKUP"])
  expect(names("undelete")).toEqual(["RECENTLY DELETED"])
  expect(names("type headings")).toEqual(["GROUP BY TYPE"])
  expect(names("switch to models")).toEqual(["OUTFIT VIEW"])
  expect(names("models")).toEqual(["OUTFIT VIEW"])
  expect(names("wardrobe")).toEqual(["GROUP BY TYPE", "OUTFIT VIEW"]) // once a page of its own
})

test("finds everything on a page by the page's name", () => {
  expect(names("data & backup").sort()).toEqual(["BACKUP", "DELETE MY CLOSET", "NEW CODE", "RECENTLY DELETED", "RECOVERY CODE", "USE ANOTHER CODE"])
  expect(names("codes & backups").sort()).toEqual(["BACKUP", "NEW CODE", "RECOVERY CODE", "USE ANOTHER CODE"])
  for (const { label } of SETTINGS_PAGES) expect(names(label).length, label).toBeGreaterThan(0)
})

test("puts what's named so first", () => {
  expect(names("priv")[0]).toBe("PRIVATE PROFILE")
  expect(names("privacy")[0]).toBe("PRIVACY")
  expect(names("code").slice(0, 3).sort()).toEqual(["NEW CODE", "RECOVERY CODE", "USE ANOTHER CODE"])
})

test("finds nothing for nothing", () => {
  for (const typed of ["", "   ", "&", "zebra"]) expect(names(typed)).toEqual([])
})

test("only finds what's there for them", () => {
  expect(names("sign")).toEqual(["SIGN OUT"])
  expect(names("sign", visitor)).toEqual(["SIGN IN"])
  expect(names("sign", { ...visitor, signIn: false })).toEqual([])
  expect(names("demo")).toEqual([])
  expect(names("demo", visitor)).toEqual(["START THE DEMO OVER", "REMOVE EXAMPLE PIECES"])
  expect(names("delete my closet", visitor)).toEqual([])
  expect(names("username", visitor)).toEqual(["MAKE A PROFILE"])
  expect(names("qr")).toEqual([])
  expect(names("qr", visitor)).toEqual(["OPEN ON YOUR PHONE"])
})

// A setting that's found and then isn't on the page would open it and light
// nothing.
test("everything it finds is marked on its page", () => {
  const source = ["components/SettingsModal.tsx", "components/SettingsSections.tsx", "app/profile/ProfileForm.tsx"]
    .map((file) => readFileSync(new URL(`../${file}`, import.meta.url), "utf8"))
    .join("\n")
  const everyone = [mine, visitor]
  const found = everyone.flatMap((have) => SETTINGS_PAGES.flatMap(({ key }) => findSettings(labelOf(key), have)))
  expect(found.length).toBeGreaterThan(20)
  for (const { name, at, href } of found) {
    // These two are the whole of their pages.
    if (href || name === "EDIT PROFILE" || name === "RECENTLY DELETED") continue
    const mark = at ?? name
    expect(source.includes(`data-setting="${mark}"`) || source.includes(`<Setting label="${mark}"`), mark).toBe(true)
  }
})
