"use client"

import Link from "next/link"
import { useState } from "react"
import { ConvexError } from "convex/values"
import { Sheet } from "@/components/Sheet"
import { useDeviceMutation } from "@/contexts/device"
import { api } from "@/convex/_generated/api"
import { categories, categoryDisplayName } from "../closetCatalog"
import type { ClosetItem } from "../closetTiles"
import { pieceHref } from "../pieceHref"
import { Problem, Switch } from "../profile/parts"
import { caption, muted, PiecePhoto } from "./parts"
import { dayText, type Use, type Worn } from "./utilization"

// VIEW UTILIZATION: every piece behind the score, by category: the ones that
// haven't been worn, each a tap from an outfit around it, the ones that have,
// and the ones that don't count. OUT OF SEASON, on each, is what leaves one
// out: only ever by hand (convex/utilization.ts).

type View = "UNDERUTILIZED" | "WORN" | "NOT COUNTED"

function inView(use: Use<ClosetItem>, view: View): Worn<ClosetItem>[] {
  return view === "UNDERUTILIZED" ? use.unworn : view === "WORN" ? use.worn : [...use.fresh, ...use.outOfSeason]
}

export function UtilizationSheet({ use, onClose }: { use: Use<ClosetItem>; onClose: () => void }) {
  const setOut = useDeviceMutation(api.utilization.setOutOfSeason)
  const views = (["UNDERUTILIZED", "WORN", "NOT COUNTED"] as const).filter((view) => view !== "NOT COUNTED" || inView(use, view).length > 0)
  const [view, setView] = useState<View>(() => views.find((one) => inView(use, one).length > 0) ?? "UNDERUTILIZED")
  // The ones on it when it was opened, so that one doesn't jump away as it's
  // switched, and can be switched straight back.
  const [shown, setShown] = useState(() => inView(use, view).map(({ piece }) => piece._id))
  const [problem, setProblem] = useState<string | null>(null)

  const now = new Map([...use.worn, ...use.unworn, ...use.fresh, ...use.outOfSeason].map((one) => [one.piece._id, one]))
  const countsFrom = new Map(use.fresh.map(({ piece, from }) => [piece._id, from]))
  const ones = shown.flatMap((id) => now.get(id) ?? [])
  const shelves = categories.map((category) => ({ category, ones: ones.filter(({ piece }) => piece.category === category) })).filter(({ ones }) => ones.length > 0)

  function open(next: View) {
    setView(next)
    setShown(inView(use, next).map(({ piece }) => piece._id))
  }

  async function leaveOut(piece: ClosetItem, out: boolean) {
    setProblem(null)
    try {
      await setOut({ id: piece._id, out })
    } catch (error) {
      if (!(error instanceof ConvexError)) console.error(error)
      setProblem(error instanceof ConvexError && typeof error.data === "string" ? `${error.data}.` : "That didn't save. Try again.")
    }
  }

  const says = ({ piece, wears, last }: Worn<ClosetItem>) => {
    const from = countsFrom.get(piece._id)
    const worn = wears > 0 ? `${wears} ${wears === 1 ? "WEAR" : "WEARS"}${last ? ` · LAST ${dayText(last)}` : ""}` : "NOT LOGGED"
    return from ? `NEW · COUNTS FROM ${dayText(from)}` : worn
  }

  return (
    <Sheet title="UTILIZATION" onClose={onClose} width="sm:w-[540px]">
      <div className="flex flex-col gap-4 pt-1">
        <div role="tablist" className="flex gap-5 border-b border-black/10 dark:border-white/10">
          {views.map((one) => (
            <button
              key={one}
              type="button"
              role="tab"
              aria-selected={view === one}
              onClick={() => open(one)}
              className={`relative pb-3 text-[10px] tracking-[0.13em] whitespace-nowrap tabular-nums transition-colors duration-200 sm:text-[11px] ${
                view === one ? "text-black dark:text-white" : "text-black/45 hover:text-black/70 dark:text-white/50 dark:hover:text-white/75"
              }`}
            >
              {one} {inView(use, one).length}
              <span
                aria-hidden
                className={`absolute inset-x-0 -bottom-px h-[2px] origin-center bg-black transition-transform duration-300 dark:bg-white ${view === one ? "scale-x-100" : "scale-x-0"}`}
              />
            </button>
          ))}
        </div>
        <div className="flex items-baseline justify-between gap-4">
          <span className={caption}>{use.state === "GRADED" ? "LAST 60 DAYS" : use.state === "BUILDING" ? "SINCE YOU STARTED" : ""}</span>
          {ones.length > 0 && <span className={caption}>OUT OF SEASON</span>}
        </div>
        <Problem>{problem}</Problem>
        {ones.length === 0 && <p className={`${muted} py-10 text-center`}>{view === "WORN" ? "Nothing logged yet." : "Every piece that counts has been worn."}</p>}
        <div key={view} className="animate-fade-in flex flex-col gap-6">
          {shelves.map(({ category, ones }) => (
            <section key={category} className="flex flex-col">
              <h3 className="flex items-baseline justify-between border-b border-black/10 pb-2 text-[10px] tracking-[0.18em] text-black/55 dark:border-white/10 dark:text-white/55">
                {categoryDisplayName(category)}
                <span className="tabular-nums">{ones.length}</span>
              </h3>
              <ul className="flex flex-col">
                {ones.map((one) => {
                  const { piece } = one
                  const name = piece.name ?? piece.code
                  return (
                    <li key={piece._id} className="flex items-center gap-3.5 border-b border-black/10 py-2.5 last:border-b-0 dark:border-white/10">
                      <Link href={pieceHref(piece._id, "/analytics")} aria-hidden tabIndex={-1} className="shrink-0">
                        <PiecePhoto piece={piece} className="h-14 w-14 p-1" />
                      </Link>
                      <span className="flex min-w-0 flex-1 flex-col items-start gap-1">
                        <Link href={pieceHref(piece._id, "/analytics")} className="line-clamp-2 text-[11px] tracking-widest uppercase">
                          {name}
                        </Link>
                        <span className="text-[10px] tracking-[0.12em] text-black/55 tabular-nums dark:text-white/55">{says(one)}</span>
                        {view === "UNDERUTILIZED" && (
                          <Link
                            href={`/outfits/new?with=${piece._id}`}
                            aria-label={`Build an outfit with ${name}`}
                            className="relative pt-0.5 text-[10px] tracking-[0.16em] underline decoration-black/30 underline-offset-[5px] transition-colors after:absolute after:-inset-x-2 after:-inset-y-1.5 hover:decoration-black dark:decoration-white/35 dark:hover:decoration-white"
                          >
                            BUILD OUTFIT
                          </Link>
                        )}
                      </span>
                      <Switch label={`Out of season: ${name}`} checked={piece.outOfSeason === true} onChange={(out) => void leaveOut(piece, out)} />
                    </li>
                  )
                })}
              </ul>
            </section>
          ))}
        </div>
      </div>
    </Sheet>
  )
}
