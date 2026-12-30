"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import { useConvex } from "convex/react"
import { api } from "@/convex/_generated/api"
import { useDevice } from "@/contexts/device"
import { storedSetting } from "@/contexts/storedSetting"
import { CloseIcon } from "@/components/icons"
import { FadesIn } from "@/components/SwipeTabs"
import { type Category, categoryDisplayName } from "./closetCatalog"
import type { FirstLook } from "./firstLook"

// One line over a new closet's pieces: what its first outfit still needs, and
// then that it's ready, which opens the builder with the pieces picked. It
// goes by itself with the first outfit, or for good with its ×.
const useHidden = storedSetting<boolean>("firstLookHidden", false, (stored) => stored === "true")

// What the server last said of each closet, for the next of the closet's tabs,
// which has this line too, to have it from the start.
const answers = new Map<string, boolean>()

const button = "flex h-9 shrink-0 items-center rounded-lg px-3.5 text-[10px] tracking-widest"

export function FirstLookLine({ look, onAdd }: { look: FirstLook | null; onAdd: (category: Category) => void }) {
  const convex = useConvex()
  const device = useDevice()
  const [hidden, setHidden] = useHidden()
  // Whether there's an outfit already. Not said until it's known, so nobody
  // with outfits sees this for a moment; and if it can't be asked, not at all.
  const [hasOutfit, setHasOutfit] = useState<boolean | null>(() => answers.get(device ?? "") ?? null)
  const asking = look !== null && !hidden && device !== null
  useEffect(() => {
    if (!asking) return
    let left = false
    convex.query(api.outfits.hasOwn, { device }).then(
      (has) => {
        answers.set(device, has)
        if (!left) setHasOutfit(has)
      },
      () => {}
    )
    return () => {
      left = true
    }
  }, [asking, convex, device])
  if (!asking || hasOutfit !== false) return null

  return (
    <div className="mx-auto w-full max-w-[1600px] px-5 pt-1 sm:px-8 sm:pt-3">
      <FadesIn className="flex min-h-12 items-center gap-2 rounded-xl border border-black/10 py-1.5 pr-1 pl-4 dark:border-white/10">
        <p role="status" className="sentence min-w-0 flex-1 text-black/70 dark:text-white/70">
          {"pieces" in look ? "Your first look is ready." : `Add ${look.words} for your first look.`}
        </p>
        {"pieces" in look ? (
          <Link
            href={`/outfits/new?with=${look.pieces.join(",")}`}
            className={`${button} bg-black text-white transition-opacity hover:opacity-85 dark:bg-neutral-200 dark:text-black`}
          >
            BUILD IT
          </Link>
        ) : (
          <button
            type="button"
            onClick={() => onAdd(look.next)}
            className={`${button} border border-black/15 transition-colors hover:border-black/40 dark:border-white/20 dark:hover:border-white/45`}
          >
            ADD {categoryDisplayName(look.next)}
          </button>
        )}
        <button
          type="button"
          onClick={() => setHidden(true)}
          aria-label="Hide this"
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-black/45 transition-colors hover:text-black dark:text-white/45 dark:hover:text-white"
        >
          <CloseIcon className="h-3.5 w-3.5" />
        </button>
      </FadesIn>
    </div>
  )
}
