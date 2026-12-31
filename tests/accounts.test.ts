// @vitest-environment node
// Signing in (convex/auth.ts, convex/accounts.ts): an account opens its
// closet anywhere, and only its own; a closet's key can be changed, by whoever
// is entitled to; and a leaked recovery code can't take a closet over. Google
// is stood in for from where it sends you back: Convex Auth's own code does
// the rest, as it does for real.
import { convexTest } from "convex-test"
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import { registerCore, sessionIdentity } from "@convex-dev/auth/test"
import { registerGoogleOauth } from "@convex-dev/auth/components/google/test"
import { registerAppleOauth } from "@convex-dev/auth/components/apple/test"
import { encryptTicketPayload } from "../node_modules/@convex-dev/auth/dist/lib/oauth/crypto.js"
import schema from "../convex/schema"
import { api, components } from "../convex/_generated/api"
import type { Id } from "../convex/_generated/dataModel"
import { CLOSET_TABLES, hiddenEmail } from "../convex/accounts"
import { SITE_ORIGINS } from "../convex/signInServices"

const modules = import.meta.glob("../convex/**/*.*s")

const PHONE = "A".repeat(25)
const LAPTOP = "B".repeat(25)
const NEW_KEY = "Z".repeat(25)

function backend() {
  const t = convexTest(schema, modules)
  registerCore(t as never)
  registerGoogleOauth(t as never)
  registerAppleOauth(t as never)
  return t
}
type T = ReturnType<typeof backend>

const sha256 = async (text: string) =>
  Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text))), (b) => b.toString(16).padStart(2, "0")).join("")

let codes = 0
/** Signs in with Google as `sub`, start to finish, and returns that browser. */
async function google(t: T, sub: string, email = `${sub}@gmail.com`) {
  const { state } = await t.mutation(api.auth.startSignInWithGoogle, { redirectTo: `${SITE_ORIGINS[0]}/` })
  const code = `ticket-${++codes}`
  // Google's answer, as the callback leaves it for the browser to collect.
  const { createTicket } = components.authGoogle.provider as unknown as { createTicket: never }
  await t.run(async (ctx) =>
    ctx.runMutation(createTicket, {
      stateHash: await sha256(state),
      ticketCodeHash: await sha256(code),
      encryptedPayload: await encryptTicketPayload(
        code,
        JSON.stringify({ claims: { sub, email, email_verified: true, name: "Somebody", picture: "https://example.com/me.png" } })
      ),
    } as never)
  )
  const result = await t.mutation(api.auth.completeSignInWithGoogle, { code, state })
  if (result.status !== "complete") throw new Error("Sign-in failed")
  return Object.assign(t.withIdentity(sessionIdentity(result.tokens)), { code, state })
}

const names = async (t: { query: T["query"] }, device: string) =>
  (await t.query(api.items.getAllItems, { device })).map((item) => item.name)

const addPiece = (t: T, device: string, name: string) =>
  t.mutation(api.items.createItem, { device, category: "SHIRTS", code: "SH-01", name })

beforeEach(() => {
  vi.stubEnv("CLIENT_ID", "client.apps.googleusercontent.com")
  vi.stubEnv("CLIENT_SECRET", "secret")
  vi.stubEnv("CONVEX_SITE_URL", "https://happy-animal-123.convex.site/oauth/google")
  vi.stubEnv("CONVEX_CLOUD_URL", "https://happy-animal-123.convex.cloud")
})
afterEach(() => {
  vi.unstubAllEnvs()
})

describe("signing in", () => {
  test("puts the closet you're in on your account, and opens it on another browser", async () => {
    const t = backend()
    await addPiece(t, PHONE, "Box tee")
    const phone = await google(t, "joseph")
    expect(await phone.query(api.accounts.me, {})).toEqual({ service: "google", label: "jo••••@gmail.com", closet: null })
    expect(await phone.mutation(api.accounts.keepCloset, { device: PHONE })).toBe(PHONE)

    const laptop = await google(t, "joseph")
    const { closet } = (await laptop.query(api.accounts.me, {}))!
    expect(closet).toBe(PHONE)
    expect(await names(laptop, closet!)).toEqual(["Box tee"])
    // The laptop's own closet isn't put in its place.
    expect(await laptop.mutation(api.accounts.keepCloset, { device: LAPTOP })).toBe(PHONE)
  })

  test("signed out, there's no account; someone else's shows theirs", async () => {
    const t = backend()
    const joseph = await google(t, "joseph")
    await joseph.mutation(api.accounts.keepCloset, { device: PHONE })
    expect(await t.query(api.accounts.me, {})).toBeNull()
    await expect(t.mutation(api.accounts.keepCloset, { device: LAPTOP })).rejects.toThrow(/not signed in/)
    const other = await google(t, "other")
    expect(await other.query(api.accounts.me, {})).toMatchObject({ closet: null })
  })

  test("a closet can't go on a second account", async () => {
    const t = backend()
    await (await google(t, "joseph")).mutation(api.accounts.keepCloset, { device: PHONE })
    // Somebody who has the recovery code, with an account of their own.
    const thief = await google(t, "thief")
    expect(await thief.mutation(api.accounts.keepCloset, { device: PHONE })).toBeNull()
    expect(await thief.query(api.accounts.me, {})).toMatchObject({ closet: null })
  })

  test("only ever comes back to the site", async () => {
    const t = backend()
    for (const redirectTo of ["https://evil.example/", "https://wardrober.app.evil.example/", "https://wardrober-navy.vercel.app.evil.example/", "http://localhost:4000/"]) {
      await expect(t.mutation(api.auth.startSignInWithGoogle, { redirectTo })).rejects.toThrow(/allowedRedirectOrigins/)
    }
    const { redirect } = await t.mutation(api.auth.startSignInWithGoogle, { redirectTo: "http://localhost:3000/" })
    const url = new URL(redirect)
    expect(url.origin).toBe("https://accounts.google.com")
    expect(url.searchParams.get("redirect_uri")).toBe("https://happy-animal-123.convex.site/oauth/google/callback")
    expect(url.searchParams.get("code_challenge_method")).toBe("S256")
  })

  test("a sign-in works once, and only in the browser that started it", async () => {
    const t = backend()
    const { code, state } = await google(t, "joseph")
    expect(await t.mutation(api.auth.completeSignInWithGoogle, { code, state })).toMatchObject({ status: "error" })
    const { state: another } = await t.mutation(api.auth.startSignInWithGoogle, { redirectTo: SITE_ORIGINS[0] })
    expect(await t.mutation(api.auth.completeSignInWithGoogle, { code, state: another })).toMatchObject({ status: "error" })
  })

  test("keeps no name, picture or whole address", async () => {
    const t = backend()
    await google(t, "joseph", "joseph.private@gmail.com")
    const kept = JSON.stringify(await t.run((ctx) => ctx.db.query("users").collect()))
    expect(kept).not.toContain("joseph.private")
    expect(kept).not.toContain("Somebody")
    expect(kept).not.toContain("example.com")
  })

  test("what's shown of an address", () => {
    expect(hiddenEmail("joseph@gmail.com")).toBe("jo••••@gmail.com")
    expect(hiddenEmail("jo@x.com")).toBe("j••••@x.com")
    expect(hiddenEmail("j@x.com")).toBe("••••@x.com")
    expect(hiddenEmail("@x.com")).toBeUndefined()
    expect(hiddenEmail("nonsense")).toBeUndefined()
    expect(hiddenEmail(undefined)).toBeUndefined()
  })
})

describe("NEW RECOVERY CODE", () => {
  const today = () => new Date().toISOString().slice(0, 10)

  test("every table with an owner is one it moves", () => {
    const owned = Object.entries(schema.tables as unknown as Record<string, { validator: { fields: Record<string, unknown> } }>)
      .filter(([, table]) => "owner" in table.validator.fields)
      .map(([name]) => name)
    expect([...CLOSET_TABLES, "aiUse"].sort()).toEqual(owned.sort())
  })

  test("moves the whole closet, and the old code opens nothing", async () => {
    const t = backend()
    const photo = await t.run((ctx) => ctx.storage.store(new Blob([new Uint8Array(9)], { type: "image/png" })))
    const shirt = await t.mutation(api.items.createItem, { device: PHONE, category: "SHIRTS", code: "SH-01", name: "Box tee", frontImageId: photo })
    const outfit = await t.run(async (ctx) => {
      const id = await ctx.db.insert("outfits", { owner: PHONE, shirtId: shirt, accessoryIds: [], createdAt: 1 } as never)
      await ctx.db.insert("wears", { owner: PHONE, outfitId: id as Id<"outfits">, day: "2026-12-01", at: 1 })
      await ctx.db.insert("aiUse", { day: today(), owner: PHONE, kind: "claude", count: 7 })
      return id as Id<"outfits">
    })
    await t.mutation(api.collections.saveCollection, { device: PHONE, name: "Winter", outfitIds: [outfit] })
    await t.mutation(api.sizing.saveBodyProfile, { device: PHONE, heightCm: 180 })
    await addPiece(t, LAPTOP, "Someone else's")

    await t.mutation(api.accounts.changeKey, { device: PHONE, to: NEW_KEY })

    expect(await names(t, PHONE)).toEqual([])
    expect(await t.query(api.accounts.closetExists, { device: PHONE })).toBe(false)
    expect(await t.query(api.items.getItem, { device: PHONE, id: shirt })).toBeNull()
    expect(await names(t, NEW_KEY)).toEqual(["Box tee"])
    expect(await t.query(api.accounts.closetExists, { device: NEW_KEY })).toBe(true)
    expect((await t.query(api.outfits.getAllOutfits, { device: NEW_KEY }))[0].pieceCount).toBe(1)
    expect((await t.query(api.collections.getCollections, { device: NEW_KEY }))[0].outfitIds).toEqual([outfit])
    expect(await t.query(api.sizing.getBodyProfile, { device: NEW_KEY })).toMatchObject({ heightCm: 180 })
    expect(await t.query(api.wears.getWears, { device: NEW_KEY, from: "2026-12-01", to: "2026-12-31" })).toHaveLength(1)
    // Its photo goes with it, and so does what's left of its day's AI.
    expect(await t.run(async (ctx) => (await ctx.db.query("fileOwners").collect()).map(({ owner }) => owner))).toEqual([NEW_KEY])
    expect(await t.run(async (ctx) => (await ctx.db.query("aiUse").collect()).map(({ owner, count }) => ({ owner, count })))).toEqual([
      { owner: NEW_KEY, count: 7 },
    ])
    // Nobody else's closet moved.
    expect(await names(t, LAPTOP)).toEqual(["Someone else's"])
  })

  test("not to a code that's in use, or isn't one", async () => {
    const t = backend()
    await addPiece(t, PHONE, "Box tee")
    await addPiece(t, LAPTOP, "Someone else's")
    await expect(t.mutation(api.accounts.changeKey, { device: PHONE, to: LAPTOP })).rejects.toThrow(/taken/)
    await expect(t.mutation(api.accounts.changeKey, { device: PHONE, to: PHONE })).rejects.toThrow(/taken/)
    for (const to of ["", "sample", "visitors", "z".repeat(25), "Z".repeat(24)]) {
      await expect(t.mutation(api.accounts.changeKey, { device: PHONE, to })).rejects.toThrow(/isn't valid/)
    }
    expect(await names(t, PHONE)).toEqual(["Box tee"])
  })

  test("on an account, only by whoever's signed in to it; the others are signed out", async () => {
    const t = backend()
    await addPiece(t, PHONE, "Box tee")
    const phone = await google(t, "joseph")
    await phone.mutation(api.accounts.keepCloset, { device: PHONE })
    const laptop = await google(t, "joseph")
    const thief = await google(t, "thief")

    // Somebody with the recovery code, signed in as themselves or not at all.
    await expect(t.mutation(api.accounts.changeKey, { device: PHONE, to: NEW_KEY })).rejects.toThrow(/Sign in/)
    await expect(thief.mutation(api.accounts.changeKey, { device: PHONE, to: NEW_KEY })).rejects.toThrow(/Sign in/)

    await phone.mutation(api.accounts.changeKey, { device: PHONE, to: NEW_KEY })
    expect(await phone.query(api.accounts.me, {})).toMatchObject({ closet: NEW_KEY })
    expect(await phone.query(api.auth.isAuthenticated, {})).toBe(true)
    expect(await laptop.query(api.auth.isAuthenticated, {})).toBe(false)
    expect(await laptop.query(api.accounts.me, {})).toBeNull()
    expect(await names(t, PHONE)).toEqual([])
    // Signing in again opens it, on its new code.
    expect(await (await google(t, "joseph")).query(api.accounts.me, {})).toMatchObject({ closet: NEW_KEY })
    expect(await thief.query(api.accounts.me, {})).toMatchObject({ closet: null })
  })
})

describe("REMOVE ACCOUNT", () => {
  test("forgets it and signs it out everywhere; the closet stays on its code", async () => {
    const t = backend()
    await addPiece(t, PHONE, "Box tee")
    const phone = await google(t, "joseph")
    await phone.mutation(api.accounts.keepCloset, { device: PHONE })
    const laptop = await google(t, "joseph")
    expect(await t.query(api.accounts.accountFor, { device: PHONE })).toEqual({ service: "google", label: "jo••••@gmail.com" })

    await phone.mutation(api.accounts.removeAccount, {})
    expect(await phone.query(api.auth.isAuthenticated, {})).toBe(false)
    expect(await laptop.query(api.auth.isAuthenticated, {})).toBe(false)
    expect(await t.run((ctx) => ctx.db.query("users").collect())).toEqual([])
    expect(await t.query(api.accounts.accountFor, { device: PHONE })).toBeNull()
    expect(await names(t, PHONE)).toEqual(["Box tee"])
    // The same Google account is a new one now, with no closet.
    expect(await (await google(t, "joseph")).query(api.accounts.me, {})).toMatchObject({ closet: null })
    await expect(t.mutation(api.accounts.removeAccount, {})).rejects.toThrow(/not signed in/)
  })
})
