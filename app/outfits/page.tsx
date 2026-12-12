"use client"

import { useEffect, useRef, useState } from "react"
import Link from "next/link"
import { useDeviceMutation, useDeviceQuery } from "@/contexts/device"
import { api } from "@/convex/_generated/api"
import MenuPanel from "@/components/MenuPanel"
import { HeaderActionButton, PlusIcon, TrashIcon } from "@/components/HeaderActionButton"
import { LOOK_BLEND, OutfitModel } from "@/components/OutfitModel"
import { useToday, wornWhen } from "./wear"
import { Tips } from "@/components/Tips"

// The outfits page: the outfits as cards, each its picture (the builder's
// model wearing it, convex/look.ts) over its name and how many pieces it has,
// in four tabs. FAVORITES are the bookmarked ones; COLLECTIONS are grouped
// by the style their analysis gave them; RECENTLY WORN are the ones you've
// pressed WORE IT TODAY on, last worn first.
type Tab = "ALL" | "FAVORITES" | "COLLECTIONS" | "WORN"

const TABS: { key: Tab; label: string }[] = [
  { key: "ALL", label: "ALL OUTFITS" },
  { key: "FAVORITES", label: "FAVORITES" },
  { key: "COLLECTIONS", label: "COLLECTIONS" },
  { key: "WORN", label: "RECENTLY WORN" },
]

type Outfit = NonNullable<ReturnType<typeof useDeviceQuery<typeof api.outfits.getAllOutfits>>>[number]

function BookmarkIcon({ filled }: { filled: boolean }) {
  return (
    <svg viewBox="0 0 24 24" fill={filled ? "currentColor" : "none"} stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" aria-hidden className="h-5 w-5">
      <path d="M6.5 3.5h11v17L12 16.2l-5.5 4.3v-17z" />
    </svg>
  )
}

// What a tab with nothing in it says, and how to change that.
function EmptyTab({ title, hint }: { title: string; hint: string }) {
  return (
    <div className="animate-fade-in flex flex-col items-center justify-center gap-3 py-24 text-center">
      <p className="text-xs tracking-[0.2em]">{title}</p>
      <p className="max-w-[320px] text-sm text-black/45 dark:text-white/45">{hint}</p>
    </div>
  )
}

function OutfitCard({
  outfit,
  index,
  subtitle,
  deleteMode,
  pendingDelete,
  onDelete,
  onFavorite,
}: {
  outfit: Outfit
  index: number
  subtitle: string
  deleteMode: boolean
  pendingDelete: boolean
  onDelete: () => void
  onFavorite: () => void
}) {
  const name = outfit.name ?? "Untitled outfit"
  // Same three-state rule as the closet tiles: pinned visible while this
  // outfit's confirm dialog is open (moving the mouse toward the dialog would
  // otherwise drop :hover), hover-only in delete mode, and inert otherwise.
  const overlay = pendingDelete ? "opacity-100" : deleteMode ? "opacity-0 group-hover:opacity-100" : "pointer-events-none opacity-0"
  return (
    <Link
      href={`/outfits/${outfit._id}`}
      className="group relative animate-fade-in-up flex flex-col rounded-xl border border-black/10 bg-white p-2.5 transition-transform duration-150 hover:scale-[1.02] active:scale-[0.98] dark:border-white/10 dark:bg-[#0e0e0e]"
      style={{ animationDelay: `${index * 50}ms` }}
    >
      {/* The stage: dark in both themes, as the picture is drawn in light on
          dark, and it's what the picture blends into (LOOK_BLEND). In the
          dark it's the card's own colour, so the card is all one piece. */}
      <div className="relative aspect-[4/5] overflow-hidden rounded-lg bg-[#0e0e0e]">
        {outfit.lookImageUrl ? (
          // Keyed on the picture, so a new one fades in over the last.
          <img
            key={outfit.lookImageUrl}
            src={outfit.lookImageUrl}
            alt=""
            className={`animate-fade-in h-full w-full object-contain ${LOOK_BLEND}`}
          />
        ) : (
          // Until it has its picture: the builder's drawing, faint, in the
          // same place the figure will stand.
          <div className="flex h-full items-center justify-center py-[5%] opacity-35 invert">
            <OutfitModel lit={null} worn={() => false} label="" className="h-full" />
          </div>
        )}
        {outfit.lookMaking && (
          <span className="pointer-events-none absolute inset-x-0 bottom-3 animate-pulse text-center text-[9px] tracking-[0.25em] text-white/70">
            GENERATING LOOK
          </span>
        )}
        <button
          type="button"
          onClick={(e) => {
            e.preventDefault()
            e.stopPropagation()
            onFavorite()
          }}
          aria-label={outfit.favorite ? `Remove ${name} from favorites` : `Add ${name} to favorites`}
          aria-pressed={outfit.favorite === true}
          className="absolute right-1.5 top-1.5 z-[1] flex h-9 w-9 items-center justify-center rounded-full text-white/85 transition-colors hover:text-white"
        >
          <BookmarkIcon filled={outfit.favorite === true} />
        </button>
      </div>

      <div className="px-1.5 pb-1.5 pt-4">
        <p className="truncate text-[12px] uppercase tracking-[0.15em] sm:text-[13px]">{name}</p>
        <p className="mt-1.5 text-[10px] tracking-[0.2em] text-black/45 dark:text-white/45">{subtitle}</p>
      </div>

      {/* Delete affordance. pointer-events-none rather than `disabled` when
          delete mode is off: a disabled button swallows the click instead of
          letting it through to the card's link. */}
      <button
        type="button"
        tabIndex={deleteMode ? 0 : -1}
        onClick={(e) => {
          e.preventDefault()
          e.stopPropagation()
          onDelete()
        }}
        aria-label={`Delete ${name}`}
        className={`absolute inset-0 z-10 flex items-center justify-center rounded-xl bg-white/80 transition-opacity duration-150 ease-out dark:bg-black/80 ${overlay}`}
      >
        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" className="h-12 w-12 text-neutral-700 dark:text-white">
          <path strokeLinecap="round" strokeLinejoin="round" d="M6 7h12M9 7V5a1 1 0 011-1h4a1 1 0 011 1v2m-8 0v12a2 2 0 002 2h6a2 2 0 002-2V7H8z" />
        </svg>
      </button>
    </Link>
  )
}

// The outfits page with no outfits on it: a hanger, what's missing, and the
// two ways forward. Adding pieces opens the closet's Add Item form (/?add=1).
// It says so when the closet is empty too, since that's the first thing to
// fix.
const PRIMARY = "bg-black text-[12px] tracking-[0.2em] text-white transition-opacity hover:opacity-85 dark:bg-[#efefef] dark:text-black"
const SECONDARY = "border border-black/20 text-[12px] tracking-[0.2em] transition-colors hover:border-black/45 dark:border-white/25 dark:hover:border-white/50"

function EmptyOutfits({ closetEmpty }: { closetEmpty: boolean }) {
  return (
    <div className="animate-fade-in flex min-h-full flex-col items-center justify-center py-10 text-center">
      <svg
        xmlns="http://www.w3.org/2000/svg"
        viewBox="0 0 120 72"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden
        className="w-[150px] text-black/45 drop-shadow-[0_6px_14px_rgba(0,0,0,0.08)] sm:w-[184px] dark:text-white/75 dark:drop-shadow-[0_0_9px_rgba(255,255,255,0.35)]"
      >
        <path d="M52 13a8 8 0 1 1 11.2 7.3c-1.9.9-3.2 2.6-3.2 4.7V28" />
        <path d="M60 28 111 61.5c2.6 1.7 1.4 5.5-1.6 5.5H10.6c-3 0-4.2-3.8-1.6-5.5z" />
      </svg>
      <h2 className="mt-9 text-[16px] font-light tracking-[0.15em] sm:text-[23px] sm:tracking-[0.2em]">
        {closetEmpty ? "YOUR WARDROBE IS EMPTY" : "NO OUTFITS YET"}
      </h2>
      <p className="mt-4 max-w-[400px] text-[14px] leading-relaxed text-black/50 sm:text-[15px] dark:text-white/55">
        {closetEmpty
          ? "Add pieces to organize your clothing, build outfits, and get styling insights."
          : "Build outfits from the pieces in your closet and get styling insights on them."}
      </p>
      {/* BUILD AN OUTFIT first (on top on a phone): with the example pieces
          there's something to build with from the start. It's the filled
          button unless the closet's empty, when adding pieces comes first. */}
      <div className="mt-9 flex w-full max-w-[460px] flex-col gap-3 sm:flex-row sm:gap-4">
        <Link
          href="/outfits/new"
          className={`flex h-12 items-center justify-center gap-2.5 rounded-lg sm:flex-1 ${closetEmpty ? SECONDARY : PRIMARY}`}
        >
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden
            className="h-4 w-4"
          >
            <path d="M12 3l9 5-9 5-9-5 9-5zM3 12.5l9 5 9-5M3 17l9 5 9-5" />
          </svg>
          BUILD AN OUTFIT
        </Link>
        <Link
          href="/?add=1"
          className={`flex h-12 items-center justify-center gap-2.5 rounded-lg sm:flex-1 ${closetEmpty ? PRIMARY : SECONDARY}`}
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden className="h-4 w-4">
            <path d="M12 5v14M5 12h14" />
          </svg>
          ADD PIECES
        </Link>
      </div>
    </div>
  )
}

export default function OutfitsPage() {
  const outfits = useDeviceQuery(api.outfits.getAllOutfits)
  // Only read when there are no outfits, for what the empty page says.
  const closetPieces = useDeviceQuery(api.items.getAllItems, outfits?.length === 0 ? {} : "skip")
  const deleteOutfit = useDeviceMutation(api.outfits.deleteOutfit)
  const makeMissingLooks = useDeviceMutation(api.outfits.makeMissingLooks)
  const toggleFavorite = useDeviceMutation(api.outfits.toggleFavorite)
  const today = useToday()

  const [tab, setTab] = useState<Tab>("ALL")
  // Header state, mirroring the closet page so the two tabs behave
  // identically: same controls, same spots, same interactions.
  const [deleteMode, setDeleteMode] = useState(false)
  // Bumped on every trash click, independent of deleteMode itself. Used only
  // as a remount key so the press animation restarts from frame 0 even on two
  // rapid clicks in a row. Same technique as the closet page's trash button.
  const [trashPressCount, setTrashPressCount] = useState(0)
  const [outfitPendingDelete, setOutfitPendingDelete] = useState<Outfit | null>(null)
  const [isDeletingOutfit, setIsDeletingOutfit] = useState(false)

  // Outfits saved before there were pictures, or while Cloudflare wasn't set
  // up, or whose picture is an older kind, get a new one in the background
  // (convex/outfits.ts makeMissingLooks). Asked once a visit, if any outfit
  // could do with one; the server decides which to make, and only ever asks
  // once for each.
  const askedForMissingLooks = useRef(false)
  useEffect(() => {
    if (askedForMissingLooks.current || !outfits) return
    if (!outfits.some((outfit) => (!outfit.lookImageId || outfit.lookOutdated) && !outfit.lookMaking)) return
    askedForMissingLooks.current = true
    makeMissingLooks().catch((error) => console.error(error))
  }, [outfits, makeMissingLooks])

  async function handleConfirmDelete() {
    if (!outfitPendingDelete) return
    setIsDeletingOutfit(true)
    try {
      await deleteOutfit({ id: outfitPendingDelete._id })
      setOutfitPendingDelete(null)
    } catch (err) {
      console.error(err)
      alert("Delete failed — check the terminal running npx convex dev for details.")
    } finally {
      setIsDeletingOutfit(false)
    }
  }

  const newestFirst = [...(outfits ?? [])].sort((a, b) => b.createdAt - a.createdAt)
  const pieces = (outfit: Outfit) => (outfit.pieceCount === 1 ? "1 PIECE" : `${outfit.pieceCount} PIECES`)

  // A grid of cards. Keyed with the tab too, so switching tabs plays the
  // cards' entrance again rather than silently rearranging them.
  const grid = (list: Outfit[], subtitle: (outfit: Outfit) => string = pieces, offset = 0) => (
    <div className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
      {list.map((outfit, i) => (
        <OutfitCard
          key={`${tab}-${outfit._id}`}
          outfit={outfit}
          index={offset + i}
          subtitle={subtitle(outfit)}
          deleteMode={deleteMode}
          pendingDelete={outfitPendingDelete?._id === outfit._id}
          onDelete={() => setOutfitPendingDelete(outfit)}
          onFavorite={() => toggleFavorite({ id: outfit._id }).catch((error) => console.error(error))}
        />
      ))}
    </div>
  )

  function content() {
    if (tab === "FAVORITES") {
      const favorites = newestFirst.filter((outfit) => outfit.favorite)
      return favorites.length > 0
        ? grid(favorites)
        : <EmptyTab title="NO FAVORITES YET" hint="Tap the bookmark on an outfit to keep it here." />
    }
    if (tab === "COLLECTIONS") {
      // By the style the analysis gave each outfit (convex/analyzeOutfit.ts),
      // the biggest first; those not analyzed yet go last.
      const byKind = new Map<string, Outfit[]>()
      for (const outfit of newestFirst) {
        const kind = outfit.kind ?? ""
        byKind.set(kind, [...(byKind.get(kind) ?? []), outfit])
      }
      const kinds = [...byKind.keys()].sort((a, b) =>
        a === "" ? 1 : b === "" ? -1 : byKind.get(b)!.length - byKind.get(a)!.length || a.localeCompare(b)
      )
      let offset = 0
      return (
        <div className="flex flex-col gap-10">
          {kinds.map((kind) => {
            const list = byKind.get(kind)!
            const section = (
              <section key={kind || "none"} aria-label={kind || "Not analyzed yet"} className="flex flex-col gap-4">
                <h2 className="flex items-baseline gap-3 text-xs uppercase tracking-[0.2em]">
                  {kind || "Not analyzed yet"}
                  <span className="text-black/40 dark:text-white/40">{list.length}</span>
                </h2>
                {grid(list, pieces, offset)}
              </section>
            )
            offset += list.length
            return section
          })}
        </div>
      )
    }
    if (tab === "WORN") {
      const worn = newestFirst
        .filter((outfit) => outfit.lastWornAt !== undefined)
        .sort((a, b) => b.lastWornAt! - a.lastWornAt!)
      return worn.length > 0
        ? grid(worn, (outfit) => `WORN ${wornWhen(outfit.lastWornAt!, today)}`)
        : <EmptyTab title="NOTHING WORN YET" hint="Press WORE IT TODAY on an outfit's page, and it'll show up here." />
    }
    return grid(newestFirst)
  }

  return (
    <main className="flex h-screen flex-col overflow-hidden bg-white text-black dark:bg-neutral-950 dark:text-white">
      {/* Pinned to the same 72px as the closet, item and Sizing Help headers,
          so the menu button doesn't move when you switch tabs. */}
      <header className="flex h-[72px] shrink-0 items-center justify-between px-8">
        <div className="flex items-center gap-7">
          <MenuPanel />
          <h1 className="text-xs tracking-[0.2em]">OUTFITS</h1>
        </div>

        {/* Circular actions, matching the closet page exactly. */}
        <div className="flex items-center gap-3">
          <HeaderActionButton
            label={deleteMode ? "DONE" : "DELETE"}
            ariaLabel={deleteMode ? "Exit delete mode" : "Delete outfits"}
            pressed={deleteMode}
            danger={deleteMode}
            onClick={() => {
              setDeleteMode((prev) => !prev)
              setTrashPressCount((count) => count + 1)
            }}
          >
            {/* Keyed on trashPressCount to restart the press animation on
                every click; withheld until the first, so loading is silent. */}
            <span key={trashPressCount} className={trashPressCount > 0 ? "animate-trash-press flex h-5 w-5" : "flex h-5 w-5"}>
              <TrashIcon />
            </span>
          </HeaderActionButton>
          <HeaderActionButton label="NEW OUTFIT" href="/outfits/new">
            <PlusIcon />
          </HeaderActionButton>
        </div>
      </header>

      {outfits === undefined || (outfits.length === 0 && closetPieces === undefined) ? (
        <p className="px-8 pt-4 text-sm text-black/40 dark:text-white/40">Loading...</p>
      ) : outfits.length === 0 ? (
        <div className="no-scrollbar flex-1 overflow-y-auto px-8 pb-14">
          <EmptyOutfits closetEmpty={closetPieces?.length === 0} />
        </div>
      ) : (
        <>
          {/* The tabs: sideways only, like the closet's categories on a phone. */}
          <nav
            aria-label="Outfits"
            className="no-scrollbar mx-8 flex shrink-0 justify-start gap-8 overflow-x-auto overflow-y-hidden border-b border-black/10 sm:justify-center sm:gap-16 dark:border-white/10"
          >
            {TABS.map(({ key, label }) => (
              <button
                key={key}
                type="button"
                onClick={() => setTab(key)}
                aria-pressed={tab === key}
                className={`relative shrink-0 whitespace-nowrap pb-4 pt-3 text-[11px] tracking-[0.2em] transition-colors duration-200 ${
                  tab === key
                    ? "text-black dark:text-white"
                    : "text-black/45 hover:text-black/75 dark:text-white/45 dark:hover:text-white/75"
                }`}
              >
                {label}
                <span
                  className={`absolute inset-x-0 -bottom-px h-px origin-center bg-black transition-transform duration-300 dark:bg-white ${
                    tab === key ? "scale-x-100" : "scale-x-0"
                  }`}
                />
              </button>
            ))}
          </nav>

          <div className="no-scrollbar flex-1 overflow-y-auto px-8 pb-14 pt-8">
            <div key={tab} className="animate-fade-in">
              {content()}
            </div>
          </div>
        </>
      )}

      {outfitPendingDelete && (
        <div className="animate-fade-in fixed inset-0 z-50 flex items-center justify-center bg-black/20 p-4">
          <div
            role="alertdialog"
            aria-modal="true"
            aria-label="DELETE OUTFIT"
            className="flex w-[360px] max-w-full flex-col gap-4 rounded-2xl border border-black/5 bg-white p-6 shadow-lg dark:border-white/10 dark:bg-neutral-900"
          >
            <h2 className="text-xs tracking-widest">DELETE OUTFIT</h2>
            {/* Says explicitly that the pieces survive. Deleting something
                assembled out of other things reasonably raises the question,
                and the answer is reassuring, so it belongs here. */}
            <p className="text-sm text-black/60 dark:text-white/60">
              This will permanently delete {outfitPendingDelete.name ?? "this outfit"}. The pieces in
              it stay in your closet. This can&apos;t be undone.
            </p>
            <div className="flex gap-3">
              <button
                onClick={handleConfirmDelete}
                disabled={isDeletingOutfit}
                className="flex-1 rounded-lg bg-black py-2 text-xs tracking-widest text-white disabled:opacity-50 dark:bg-neutral-200 dark:text-black"
              >
                {isDeletingOutfit ? "DELETING..." : "DELETE"}
              </button>
              <button
                type="button"
                onClick={() => setOutfitPendingDelete(null)}
                className="flex-1 rounded-lg border border-black/10 py-2 text-xs tracking-widest dark:border-white/10"
              >
                CANCEL
              </button>
            </div>
          </div>
        </div>
      )}
      {/* This page's small tutorial (components/Tips.tsx). */}
      <Tips page="outfits" />
    </main>
  )
}
