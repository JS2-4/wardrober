"use client"

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react"
import { useAction, useConvex, useMutation, useQueries, useQuery } from "convex/react"
import { getFunctionName, makeFunctionReference, type FunctionArgs, type FunctionReference, type FunctionReturnType } from "convex/server"
import { OPENS_ON_OUTFITS } from "./storedSetting"

// This browser's private key. Every Convex call carries it, and the server
// only ever shows a browser the closet that goes with its key, so each device
// has a closet of its own with no sign-in (see convex/device.ts).
//
// It's made up here the first time the app opens and kept in localStorage.
// That can be cleared, so SETTINGS shows the key as a RECOVERY CODE: typed
// into any browser, it opens the same closet. That's also how two of your own
// devices can share one closet. Signing in (contexts/account.ts) is another
// way to be given a closet's key: nothing here changes with it.

const STORAGE_KEY = "wardroberDevice"
const SWITCHED = "wardrober:device-switched"
// Crockford base32: no I, L, O or U, so a code copied by hand reads back right.
const ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ"
const KEY_FORMAT = /^[0-9A-HJKMNP-TV-Z]{25}$/

function newKey(): string {
  // 25 characters from 32: 125 random bits. 256 divides evenly by 32, so
  // `& 31` keeps every character equally likely.
  const bytes = crypto.getRandomValues(new Uint8Array(25))
  let key = ""
  for (const byte of bytes) key += ALPHABET[byte & 31]
  return key
}

/** The key in a recovery code as typed, forgiving case, dashes and look-alikes. */
export function parseRecoveryCode(text: string): string | null {
  const key = text
    .toUpperCase()
    .replace(/[^0-9A-Z]/g, "")
    .replace(/O/g, "0")
    .replace(/[IL]/g, "1")
  return KEY_FORMAT.test(key) ? key : null
}

/** "ABCDE-FGHJK-MNPQR-STVWX-YZ012" */
export const formatRecoveryCode = (key: string) => key.replace(/(.{5})(?=.)/g, "$1-")

let current: string | null = null

function readKey(): string {
  if (current) return current
  try {
    const saved = localStorage.getItem(STORAGE_KEY)
    if (saved && KEY_FORMAT.test(saved)) current = saved
    else {
      current = newKey()
      localStorage.setItem(STORAGE_KEY, current)
    }
  } catch {
    // Storage is blocked (some private modes): a key for this visit only.
    current ??= newKey()
  }
  return current
}

function subscribe(onChange: () => void): () => void {
  // Another tab switched to a different code.
  function onStorage(event: StorageEvent) {
    if (event.key !== STORAGE_KEY && event.key !== null) return
    current = null
    onChange()
  }
  window.addEventListener("storage", onStorage)
  window.addEventListener(SWITCHED, onChange)
  return () => {
    window.removeEventListener("storage", onStorage)
    window.removeEventListener(SWITCHED, onChange)
  }
}

/** This browser's key, or null while rendering on the server. */
export function useDevice(): string | null {
  return useSyncExternalStore(subscribe, readKey, () => null)
}

/** Points this browser at another closet, by its recovery code. */
export function switchDevice(key: string): void {
  if (!KEY_FORMAT.test(key)) throw new Error("Not a recovery code")
  localStorage.setItem(STORAGE_KEY, key)
  localStorage.removeItem(OPENS_ON_OUTFITS)
  current = key
  window.dispatchEvent(new Event(SWITCHED))
}

/** Lets go of this browser's closet: a key of its own, as if it were new. */
export function forgetDevice(): void {
  switchDevice(newKey())
}

// Changing the closet's key (NEW RECOVERY CODE, convex/accounts.ts changeKey).
// The new one is written down here before the server is asked, and only takes
// the old one's place once the server says it has: a page closed in between
// would otherwise have moved the closet to a key nobody has. settleKeyChange
// picks up one that was cut short.
const NEXT_KEY = "wardroberNextKey"

/** The key a change is on its way to, and since when, if one was started and not finished. */
export function keyOnItsWay(): { key: string; since: number } | null {
  try {
    const [key, since] = (localStorage.getItem(NEXT_KEY) ?? "").split(".")
    return KEY_FORMAT.test(key) ? { key, since: Number(since) || 0 } : null
  } catch {
    return null
  }
}

/** Makes up a new key and writes it down. Throws if this browser won't. */
export function startKeyChange(): string {
  const key = keyOnItsWay()?.key ?? newKey()
  localStorage.setItem(NEXT_KEY, `${key}.${Date.now()}`)
  if (keyOnItsWay()?.key !== key) throw new Error("This browser won't keep it")
  return key
}

/** The closet's on its new key now. */
export function finishKeyChange(key: string): void {
  switchDevice(key)
  dropKeyChange()
}

/** It never moved: the old key's still the one. */
export function dropKeyChange(): void {
  try {
    localStorage.removeItem(NEXT_KEY)
  } catch {}
}

// How long a change of key may still be on its way to the server, from a page
// just closed or another tab.
const STILL_CHANGING_MS = 2 * 60 * 1000

/**
 * Finishes a change of key that was cut short: if the closet did move, this
 * browser goes with it, and if it's sure it never will, the new key's dropped.
 */
export async function settleKeyChange(closetExists: (key: string) => Promise<boolean>, device: string): Promise<void> {
  const next = keyOnItsWay()
  if (!next) return
  if (next.key === device) return dropKeyChange()
  if (await closetExists(next.key)) return finishKeyChange(next.key)
  if (Date.now() - next.since > STILL_CHANGING_MS && (await closetExists(device))) dropKeyChange()
}

// useQuery, useMutation and useAction, with the key added to every call. The
// rest of the arguments are as before, and the key is never passed by hand.
type Ref<Kind extends "query" | "mutation" | "action"> = FunctionReference<Kind, "public">
type Args<F extends Ref<"query" | "mutation" | "action">> = Omit<FunctionArgs<F>, "device">
// Optional when the key is all a function takes, like generateUploadUrl().
type ArgList<F extends Ref<"query" | "mutation" | "action">> = object extends Args<F>
  ? [args?: Args<F>]
  : [args: Args<F>]

// How long what a page asked for is kept up to date after it's left, so that
// going back to it finds it all there rather than loading it again.
const KEPT_MS = 5 * 60 * 1000

/**
 * Keeps what's asked for once whatever asked is gone. Before the hook that
 * asks: they're undone in order, and once nobody's asking, it's let go of.
 */
function useKept(query: Ref<"query">, args: object | null) {
  const convex = useConvex()
  const name = getFunctionName(query)
  const latest = useRef(args)
  useEffect(() => {
    latest.current = args
  })
  useEffect(
    () => () => {
      if (!latest.current) return
      convex.prewarmQuery({
        query: makeFunctionReference<"query">(name),
        args: latest.current as Record<string, never>,
        extendSubscriptionFor: KEPT_MS,
      })
    },
    [convex, name]
  )
}

export function useDeviceQuery<Q extends Ref<"query">>(
  query: Q,
  ...[args]: ArgList<Q> | ["skip"]
): FunctionReturnType<Q> | undefined {
  const device = useDevice()
  const ready = device !== null && args !== "skip"
  useKept(query, ready ? { ...args, device } : null)
  return useQuery(query as Ref<"query">, (ready ? { ...args, device } : "skip") as never)
}

/**
 * What another page had of this as this one opened, if it had it: it isn't
 * asked for, or kept up to date. For something to show until what this page
 * asks for is here.
 */
export function useDeviceHas<Q extends Ref<"query">>(query: Q, ...[args]: ArgList<Q>): FunctionReturnType<Q> | undefined {
  const device = useDevice()
  const convex = useConvex()
  const [had] = useState((): FunctionReturnType<Q> | undefined => {
    if (device === null) return undefined
    try {
      return convex.watchQuery(query as Ref<"query">, { ...args, device } as never).localQueryResult()
    } catch {
      // It went wrong there.
      return undefined
    }
  })
  return had
}

/**
 * useDeviceQuery for a page that says when something went wrong, rather than
 * stopping altogether: `data` until then, `error` after. Asking again takes
 * putting whatever uses it up afresh (a new `key`).
 */
export function useDeviceResult<Q extends Ref<"query">>(
  query: Q,
  ...[args]: ArgList<Q> | ["skip"]
): { data: FunctionReturnType<Q> | undefined; error: Error | null } {
  const device = useDevice()
  // Both by what they say, since they're made anew each time the page draws.
  const name = getFunctionName(query)
  const asked = args === "skip" ? null : JSON.stringify(args ?? {})
  const request = useMemo((): Parameters<typeof useQueries>[0] => {
    if (device === null || asked === null) return {}
    return { it: { query: makeFunctionReference<"query">(name), args: { ...JSON.parse(asked), device } } }
  }, [name, device, asked])
  useKept(query, request.it?.args ?? null)
  const { it } = useQueries(request) as { it?: unknown }
  return it instanceof Error ? { data: undefined, error: it } : { data: it as FunctionReturnType<Q> | undefined, error: null }
}

const notReady = () => Promise.reject(new Error("This page is still starting up. Try again in a moment."))

export function useDeviceMutation<M extends Ref<"mutation">>(mutation: M) {
  const device = useDevice()
  const run = useMutation(mutation) as unknown as (args: object) => Promise<FunctionReturnType<M>>
  return useCallback(
    (...[args]: ArgList<M>): Promise<FunctionReturnType<M>> =>
      device ? run({ ...args, device }) : notReady(),
    [device, run]
  )
}

export function useDeviceAction<A extends Ref<"action">>(action: A) {
  const device = useDevice()
  const run = useAction(action) as unknown as (args: object) => Promise<FunctionReturnType<A>>
  return useCallback(
    (...[args]: ArgList<A>): Promise<FunctionReturnType<A>> =>
      device ? run({ ...args, device }) : notReady(),
    [device, run]
  )
}
