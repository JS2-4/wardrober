"use client"

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react"
import Link from "next/link"
import { useConvex } from "convex/react"
import { ConvexError } from "convex/values"
import type { FunctionReference } from "convex/server"
import { api } from "@/convex/_generated/api"
import { AI_OFF } from "@/convex/aiOff"
import { useDevice, useDeviceAction, useDeviceMutation, useDeviceQuery } from "@/contexts/device"
import { Popup, PopupItems, usePopupExit } from "./Popup"
import { besidePage } from "@/app/address"

// USE AI WITH YOUR CLOTHES? Asked once, just before the first photo of
// someone's own, or anything written about their clothes, would go to
// Anthropic or Google. The answer's the closet's (convex/aiChoice.ts), and the
// server holds to it too. Everything works without: a piece is saved with the
// name it's given and its plain cut-out, and an outfit without a rating. A no
// also puts away the ratings there already are (useAiOff).
//
// Put off, by a press outside or ESC, it's a no until the page is next
// loaded, and asked again then.

/**
 * What's about to use it:
 *   "adding"   something of theirs that's on its way in, so it's asked even
 *              where there's only been the demo
 *   "own"      something the app does by itself, like rating a saved outfit
 *   "pressed"  a button that's only AI, so it's asked again if it's off
 */
type How = "adding" | "own" | "pressed"

let waiting: ((yes: boolean) => void)[] = []
let putOff = false
const watchers = new Set<() => void>()
const tell = () => watchers.forEach((watcher) => watcher())
function answer(yes: boolean) {
  const all = waiting
  waiting = []
  for (const resolve of all) resolve(yes)
  tell()
}
const useAsking = () =>
  useSyncExternalStore(
    (onChange) => {
      watchers.add(onChange)
      return () => watchers.delete(onChange)
    },
    () => waiting.length > 0,
    () => false
  )

/** Whether AI can be used, asking first if it hasn't been. */
export function useAskForAi(): (how: How) => Promise<boolean> {
  const convex = useConvex()
  const device = useDevice()
  return useCallback(
    async (how) => {
      if (!device) return false
      const { on, demo } = await convex.query(api.aiChoice.mine, { device })
      if (on) return true
      if (on === null && demo && how !== "adding") return true
      if (how !== "pressed" && (on === false || putOff)) return false
      return await new Promise<boolean>((resolve) => {
        waiting.push(resolve)
        tell()
      })
    },
    [convex, device]
  )
}

/** useDeviceAction, for one that uses AI: it asks first, and a no is an error that says so. */
export function useAiAction<A extends FunctionReference<"action", "public">>(action: A, how: How) {
  const run = useDeviceAction(action)
  const ask = useAskForAi()
  return useCallback(
    async (...args: Parameters<typeof run>): Promise<Awaited<ReturnType<typeof run>>> => {
      if (!(await ask(how))) throw new ConvexError(AI_OFF)
      return await run(...args)
    },
    [run, ask, how]
  )
}

/**
 * Whether this closet's said no to AI, for what shows its ratings: with a no,
 * none of them are shown, however long ago they were made. Undefined until
 * it's known. One that hasn't been asked yet hasn't said no.
 */
export function useAiOff(): boolean | undefined {
  const choice = useDeviceQuery(api.aiChoice.mine)
  return choice && choice.on === false
}

const text = "sentence text-black/60 dark:text-white/60"

/** Where a rating would be, with AI off: why it isn't, and the way to have it. */
export function AiOffNote({ children }: { children: React.ReactNode }) {
  const ask = useAskForAi()
  return (
    <div className="flex flex-col items-start gap-1">
      <p className={text}>{children}</p>
      <button
        type="button"
        onClick={() => void ask("pressed").catch((error) => console.error(error))}
        className="-mb-2 py-2 text-[10px] tracking-[0.2em] text-black/60 underline-offset-4 transition-colors hover:text-black hover:underline dark:text-white/60 dark:hover:text-white"
      >
        USE AI
      </button>
    </div>
  )
}

export function AiPermission() {
  const asking = useAsking()
  const choose = useDeviceMutation(api.aiChoice.choose)
  const [leaving, leave] = usePopupExit()
  const [saving, setSaving] = useState<"yes" | "no" | null>(null)
  const [failed, setFailed] = useState(false)
  const card = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!asking) return
    card.current?.focus({ preventScroll: true })
    // Before whatever it's over hears it, and closes under it.
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return
      event.stopImmediatePropagation()
      later()
    }
    window.addEventListener("keydown", onKey, true)
    return () => window.removeEventListener("keydown", onKey, true)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [asking])

  if (!asking) return null

  function later() {
    leave(() => {
      putOff = true
      answer(false)
    })
  }

  async function say(yes: boolean) {
    setSaving(yes ? "yes" : "no")
    setFailed(false)
    try {
      await choose({ on: yes })
      leave(() => answer(yes))
    } catch (error) {
      console.error(error)
      setFailed(true)
    } finally {
      setSaving(null)
    }
  }

  return (
    <Popup labelledBy="ai-title" describedBy="ai-detail" leaving={leaving} onDismiss={() => saving === null && later()} layer="z-[70]" cardRef={card} scrolls>
      <PopupItems>
        <div className="flex flex-col gap-2">
          <h2 id="ai-title" className="text-xs tracking-widest">
            USE AI WITH YOUR CLOTHES?
          </h2>
          <p id="ai-detail" className={text}>
            AI can name and describe your pieces, rate your outfits, read size charts and tidy up photos. To do that, Wardrober sends:
          </p>
        </div>
        <ul className={`flex list-disc flex-col gap-1.5 pl-4 ${text}`}>
          <li>Photos and details of your clothes, and your size charts, to Anthropic</li>
          <li>Photos you enhance, as you took them, to Google</li>
        </ul>
        <p className={text}>Your selfies, measurements, prices and calendar are never sent. You can change this in Settings → AI Features.</p>
        <div className="flex flex-col gap-2">
          <button
            type="button"
            disabled={saving !== null}
            onClick={() => say(true)}
            className="min-h-11 rounded-lg bg-black text-xs tracking-widest text-white transition-opacity hover:opacity-85 disabled:opacity-40 dark:bg-neutral-200 dark:text-black"
          >
            {saving === "yes" ? "SAVING…" : "USE AI"}
          </button>
          <button
            type="button"
            disabled={saving !== null}
            onClick={() => say(false)}
            className="min-h-11 rounded-lg border border-black/10 text-xs tracking-widest transition-colors hover:border-black/30 disabled:opacity-40 dark:border-white/10 dark:hover:border-white/30"
          >
            {saving === "no" ? "SAVING…" : "GO WITHOUT AI"}
          </button>
          {failed && (
            <p role="alert" className="sentence text-red-500">
              That didn&apos;t save. Try again.
            </p>
          )}
          {/* In a tab of its own, so what's being added isn't lost. */}
          <Link
            href={besidePage("/privacy")}
            target="_blank"
            className="self-center py-2 text-[10px] tracking-widest text-black/60 underline-offset-4 transition-colors hover:text-black hover:underline dark:text-white/60 dark:hover:text-white"
          >
            PRIVACY
          </Link>
        </div>
      </PopupItems>
    </Popup>
  )
}
