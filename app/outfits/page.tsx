"use client"

import { useState } from "react"
import type { Id } from "@/convex/_generated/dataModel"
import Link from "next/link"
import { useDeviceMutation, useDeviceQuery } from "@/contexts/device"
import { api } from "@/convex/_generated/api"
import MenuPanel from "@/components/MenuPanel"
import { HeaderActionButton, PlusIcon, TrashIcon } from "@/components/HeaderActionButton"
import { OutfitModel } from "@/components/OutfitModel"
import { FlatLay } from "@/components/FlatLay"
import { useToday, wornWhen } from "./wear"
import { Tips } from "@/components/Tips"
import { AddIcon, CheckIcon, HeartIcon } from "@/components/icons"
import { AddToCollection, CollectionEditor, DeleteCollection, type Collection } from "./CollectionDialogs"
import { collectionTabs, sortOutfits, SORTS, type OutfitSort } from "./collections"

// The outfits page: the outfits as cards, each its picture (its pieces laid
// out flat, components/FlatLay.tsx) over its name and how many pieces it has,
// in four tabs. FAVORITES are the hearted ones; COLLECTIONS has a side tab
// for each style their analysis gave them, then each collection of your own
// (+ OTHER makes one), showing one at a time; RECENTLY WORN are the ones
// you've pressed WORE IT TODAY on, last worn first.
type Tab = "ALL" | "FAVORITES" | "COLLECTIONS" | "WORN"

const TABS: { key: Tab; label: string }[] = [
  { key: "ALL", label: "ALL OUTFITS" },
  { key: "FAVORITES", label: "FAVORITES" },
  { key: "COLLECTIONS", label: "COLLECTIONS" },
  { key: "WORN", label: "RECENTLY WORN" },
]

type Outfit = NonNullable<ReturnType<typeof useDeviceQuery<typeof api.outfits.getAllOutfits>>>[number]

// What a tab with nothing in it says, and how to change that.
function EmptyTab({ title, hint }: { title: string; hint: string }) {
  return (
    <div className="animate-fade-in flex flex-col items-center justify-center gap-3 py-24 text-center">
      <p className="text-xs tracking-[0.2em]">{title}</p>
      <p className="max-w-[320px] text-sm text-black/45 dark:text-white/45">{hint}</p>
    </div>
  )
}

// An outfit's card, made like a closet tile (app/closetTiles.tsx): its
// picture, with its ••• menu (EDIT, COPY, ADD TO COLLECTION, DELETE) at the
// top right, and its
// name, how many pieces it has (or when it was worn) and its heart below.
// A <div> with Links inside rather than one Link, so the ••• and the heart
// are buttons beside the links and not inside one.
function OutfitCard({
  outfit,
  index,
  subtitle,
  deleteMode,
  pendingDelete,
  menuOpen,
  onMenu,
  onDelete,
  onFavorite,
  onAddToCollection,
  onRemoveFromCollection,
}: {
  outfit: Outfit
  index: number
  subtitle: string
  deleteMode: boolean
  pendingDelete: boolean
  menuOpen: boolean
  onMenu: (open: boolean) => void
  onDelete: () => void
  onFavorite: () => void
  onAddToCollection: () => void
  // Inside a collection of your own: taking it out of that one.
  onRemoveFromCollection?: () => void
}) {
  const name = outfit.name ?? "Untitled outfit"
  const href = `/outfits/${outfit._id}`
  // ?? []: for the moment between the site updating and the server
  // (convex/outfits.ts) sending each outfit's pieces with it.
  const pieces = outfit.pieces ?? []
  // Same three-state rule as the closet tiles: pinned visible while this
  // outfit's confirm dialog is open (moving the mouse toward the dialog would
  // otherwise drop :hover), hover-only in delete mode, and inert otherwise.
  const overlay = pendingDelete ? "opacity-100" : deleteMode ? "opacity-0 group-hover:opacity-100" : "pointer-events-none opacity-0"
  const menuItem =
    "block w-full px-3 py-2 text-left text-xs tracking-widest text-black/70 hover:bg-black/5 hover:text-black dark:text-white/70 dark:hover:bg-white/10 dark:hover:text-white"
  return (
    <>
      <div
        /* z-35 while its menu is open: above the click catcher beside it,
           so the menu stays clickable, and under the dialogs. */
        className={`group relative animate-fade-in-up flex flex-col rounded-xl border border-black/10 bg-white p-2.5 transition-transform duration-150 hover:scale-[1.02] dark:border-white/10 dark:bg-[#0e0e0e] ${
          menuOpen ? "z-35" : ""
        }`}
        style={{ animationDelay: `${index * 50}ms` }}
      >
        {!deleteMode && (
          <button
            type="button"
            onClick={() => onMenu(!menuOpen)}
            aria-label={`Options for ${name}`}
            aria-expanded={menuOpen}
            className="absolute right-4 top-4 z-30 flex h-7 w-7 items-center justify-center rounded-full text-black/45 transition-colors duration-150 hover:bg-black/5 hover:text-black dark:text-white/45 dark:hover:bg-white/10 dark:hover:text-white"
          >
            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" className="h-4 w-4">
              <circle cx="5" cy="12" r="1.6" />
              <circle cx="12" cy="12" r="1.6" />
              <circle cx="19" cy="12" r="1.6" />
            </svg>
          </button>
        )}

        {menuOpen && (
          <>
            {/* The catcher's part over this card, which is raised above the
                rest: a click on its picture, name or heart closes the menu
                too, rather than acting. */}
            <button
              type="button"
              tabIndex={-1}
              aria-hidden
              onClick={() => onMenu(false)}
              className="fixed inset-0 z-30 cursor-default"
            />
            <div className="absolute right-4 top-12 z-40 w-52 overflow-hidden rounded-lg border border-black/10 bg-white py-1 shadow-lg dark:border-white/10 dark:bg-neutral-900">
              {/* EDIT changes its pieces in the builder; COPY makes a new
                  outfit from them; as the pencil and copy on its page. */}
              <Link href={`/outfits/new?edit=${outfit._id}`} onClick={() => onMenu(false)} className={menuItem}>
                EDIT
              </Link>
              <Link href={`/outfits/new?copy=${outfit._id}`} onClick={() => onMenu(false)} className={menuItem}>
                COPY
              </Link>
              <button
                type="button"
                onClick={() => {
                  onMenu(false)
                  onAddToCollection()
                }}
                className={menuItem}
              >
                ADD TO COLLECTION
              </button>
              {onRemoveFromCollection && (
                <button
                  type="button"
                  onClick={() => {
                    onMenu(false)
                    onRemoveFromCollection()
                  }}
                  className={menuItem}
                >
                  REMOVE FROM COLLECTION
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  onMenu(false)
                  onDelete()
                }}
                className="block w-full px-3 py-2 text-left text-xs tracking-widest text-red-500 hover:bg-red-500/10"
              >
                DELETE
              </button>
            </div>
          </>
        )}

        {/* The stage, on the page's own colours like a closet tile: the
            outfit's pieces laid out flat (components/FlatLay.tsx). Without a
            photo of any of them, the builder's drawing, faint. */}
        <Link
          href={href}
          className="tile-spotlight relative block aspect-[4/5] overflow-hidden rounded-lg bg-black/[0.02] dark:bg-white/[0.02]"
        >
          {pieces.some((piece) => piece.frontImageUrl) ? (
            <div className="animate-fade-in absolute inset-[4%]">
              <FlatLay pieces={pieces} label={name} />
            </div>
          ) : (
            <div className="flex h-full items-center justify-center py-[5%] opacity-35 dark:invert">
              <OutfitModel lit={null} worn={() => false} label="" className="h-full" />
            </div>
          )}
        </Link>

        <div className="flex items-center justify-between gap-2 px-1.5 pb-1.5 pt-4">
          <Link href={href} className="min-w-0">
            <p className="truncate text-[14px] sm:text-[15px]">{name}</p>
            <p className="mt-1.5 text-[10px] tracking-[0.2em] text-black/45 dark:text-white/45">{subtitle}</p>
          </Link>
          {/* The closet's heart: filled is a favourite. */}
          <button
            type="button"
            onClick={onFavorite}
            aria-label={outfit.favorite ? `Remove ${name} from favorites` : `Add ${name} to favorites`}
            aria-pressed={outfit.favorite === true}
            className={`shrink-0 transition-colors duration-150 ${
              outfit.favorite
                ? "text-black dark:text-white"
                : "text-black/30 hover:text-black/60 dark:text-white/30 dark:hover:text-white/60"
            }`}
          >
            <HeartIcon filled={outfit.favorite === true} className="h-4 w-4" />
          </button>
        </div>

        {/* Delete affordance. pointer-events-none rather than `disabled` when
            delete mode is off, so it never gets in the way of the card. */}
        <button
          type="button"
          tabIndex={deleteMode ? 0 : -1}
          onClick={onDelete}
          aria-label={`Delete ${name}`}
          className={`absolute inset-0 z-10 flex items-center justify-center rounded-xl bg-white/80 transition-opacity duration-150 ease-out dark:bg-black/80 ${overlay}`}
        >
          <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" className="h-12 w-12 text-neutral-700 dark:text-white">
            <path strokeLinecap="round" strokeLinejoin="round" d="M6 7h12M9 7V5a1 1 0 011-1h4a1 1 0 011 1v2m-8 0v12a2 2 0 002 2h6a2 2 0 002-2V7H8z" />
          </svg>
        </button>
      </div>
      {menuOpen && (
        /* The rest of the screen's catcher, beside the card rather than in
           it: the card keeps the transform its entrance ends on, which a
           fixed child's inset-0 is measured from (see app/closetTiles.tsx). */
        <button
          type="button"
          aria-label="Close menu"
          onClick={() => onMenu(false)}
          className="fixed inset-0 z-30 cursor-default"
        />
      )}
    </>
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
  const toggleFavorite = useDeviceMutation(api.outfits.toggleFavorite)
  // Your own collections (convex/collections.ts).
  const collections = useDeviceQuery(api.collections.getCollections)
  const setInCollection = useDeviceMutation(api.collections.setInCollection)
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
  // The card whose ••• menu is open, if any: one at a time.
  const [menuFor, setMenuFor] = useState<string | null>(null)
  const [isDeletingOutfit, setIsDeletingOutfit] = useState(false)

  // COLLECTIONS: the side tab shown (the first, until one's picked), how
  // its outfits are sorted, and the menu open in its heading.
  const [shownCollection, setShownCollection] = useState<string | null>(null)
  const [sort, setSort] = useState<OutfitSort>("newest")
  const [headingMenu, setHeadingMenu] = useState<"sort" | "collection" | null>(null)
  // The dialogs for collections of your own (./CollectionDialogs.tsx).
  const [editor, setEditor] = useState<{ editing?: Collection; startWith?: string[] } | null>(null)
  const [addingTo, setAddingTo] = useState<Outfit | null>(null)
  const [deletingCollection, setDeletingCollection] = useState<Collection | null>(null)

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

  // A grid of cards. Keyed with the tab too (and the collection), so
  // switching plays the cards' entrance again rather than silently
  // rearranging them.
  const grid = (
    list: Outfit[],
    subtitle: (outfit: Outfit) => string = pieces,
    { cols = "md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5", inCollection }: { cols?: string; inCollection?: Collection } = {}
  ) => (
    <div className={`grid grid-cols-2 gap-3 sm:gap-4 ${cols}`}>
      {list.map((outfit, i) => (
        <OutfitCard
          key={`${tab}-${inCollection?._id ?? shownCollection ?? ""}-${outfit._id}`}
          outfit={outfit}
          index={i}
          subtitle={subtitle(outfit)}
          deleteMode={deleteMode}
          pendingDelete={outfitPendingDelete?._id === outfit._id}
          menuOpen={menuFor === outfit._id}
          onMenu={(open) => setMenuFor(open ? outfit._id : null)}
          onDelete={() => setOutfitPendingDelete(outfit)}
          onFavorite={() => toggleFavorite({ id: outfit._id }).catch((error) => console.error(error))}
          onAddToCollection={() => setAddingTo(outfit)}
          onRemoveFromCollection={
            inCollection
              ? () => setInCollection({ id: inCollection._id, outfitId: outfit._id, inIt: false }).catch((error) => console.error(error))
              : undefined
          }
        />
      ))}
    </div>
  )

  function content() {
    if (tab === "FAVORITES") {
      const favorites = newestFirst.filter((outfit) => outfit.favorite)
      return favorites.length > 0
        ? grid(favorites)
        : <EmptyTab title="NO FAVORITES YET" hint="Tap the heart on an outfit to keep it here." />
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

  // COLLECTIONS: a side tab for each collection (on a phone, a row of them
  // along the top), and the one picked's outfits beside them. Hovering a tab
  // highlights it; picking it shows its outfits.
  function collectionsView() {
    const tabs = collectionTabs(newestFirst, collections ?? [])
    const current = tabs.find((t) => t.key === shownCollection) ?? tabs[0]
    const mine = current?.mine ? collections?.find((c) => c._id === current.mine) : undefined
    const shown = current ? sortOutfits(newestFirst.filter((outfit) => current.outfitIds.includes(outfit._id)), sort) : []
    const menuItem =
      "flex w-full items-center justify-between gap-3 px-3 py-2 text-left text-xs tracking-widest text-black/70 hover:bg-black/5 hover:text-black dark:text-white/70 dark:hover:bg-white/10 dark:hover:text-white"
    const round =
      "flex h-10 w-10 items-center justify-center rounded-full border border-black/15 transition-colors hover:border-black/40 dark:border-white/15 dark:hover:border-white/40"
    return (
      <div className="animate-fade-in flex min-h-0 flex-1 flex-col lg:flex-row">
        <aside className="shrink-0 lg:no-scrollbar lg:w-[272px] lg:overflow-y-auto lg:border-r lg:border-black/10 lg:px-6 lg:py-8 dark:lg:border-white/10">
          <p className="mb-4 hidden px-1 text-[11px] tracking-[0.2em] text-black/50 lg:block dark:text-white/50">COLLECTIONS</p>
          <div
            role="tablist"
            aria-label="Collections"
            className="no-scrollbar flex gap-2 overflow-x-auto px-8 pt-5 lg:flex-col lg:gap-1.5 lg:overflow-visible lg:px-0 lg:pt-0"
          >
            {tabs.map((t) => {
              const on = t.key === current?.key
              return (
                <button
                  key={t.key}
                  type="button"
                  role="tab"
                  aria-selected={on}
                  onClick={() => {
                    setShownCollection(t.key)
                    setHeadingMenu(null)
                  }}
                  className={`flex shrink-0 items-center justify-between gap-4 rounded-xl border px-4 py-2.5 text-left text-[14px] transition-colors lg:px-5 lg:py-3.5 lg:text-[15px] ${
                    on
                      ? "border-black/70 bg-black/[0.03] dark:border-white/80 dark:bg-white/[0.04]"
                      : "border-black/10 text-black/75 hover:border-black/30 hover:bg-black/[0.04] hover:text-black lg:border-transparent dark:border-white/10 dark:text-white/75 dark:hover:border-white/30 dark:hover:bg-white/[0.06] dark:hover:text-white lg:dark:border-transparent"
                  }`}
                >
                  <span className="truncate">{t.name}</span>
                  <span className="text-[12px] text-black/45 dark:text-white/45">{t.outfitIds.length}</span>
                </button>
              )
            })}
            {/* + OTHER: a collection of your own, named as you like. */}
            <button
              type="button"
              onClick={() => setEditor({})}
              className="flex shrink-0 items-center gap-2.5 rounded-xl border border-black/15 px-4 py-2.5 text-[14px] text-black/70 transition-colors hover:border-black/40 hover:text-black lg:mt-3 lg:px-5 lg:py-3.5 lg:text-[15px] dark:border-white/15 dark:text-white/70 dark:hover:border-white/40 dark:hover:text-white"
            >
              <AddIcon className="h-4 w-4" />
              Other
            </button>
          </div>
        </aside>

        <section aria-label={current?.name} className="no-scrollbar min-h-0 flex-1 overflow-y-auto px-8 pb-14 pt-6 lg:px-10 lg:pt-8">
          {current && (
            <>
              <div className="mb-6 flex items-center justify-between gap-4">
                <div className="flex min-w-0 items-baseline gap-4">
                  <h2 className="truncate text-[26px] font-light leading-tight lg:text-[32px]">{current.name}</h2>
                  <span className="shrink-0 text-[11px] tracking-[0.2em] text-black/50 dark:text-white/50">
                    {shown.length === 1 ? "1 OUTFIT" : `${shown.length} OUTFITS`}
                  </span>
                </div>
                <div className="relative flex shrink-0 items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setHeadingMenu((open) => (open === "sort" ? null : "sort"))}
                    aria-label="Sort outfits"
                    aria-expanded={headingMenu === "sort"}
                    className={round}
                  >
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden className="h-4 w-4">
                      <path d="M8 4v16M4.5 16.5 8 20l3.5-3.5M16 20V4M12.5 7.5 16 4l3.5 3.5" />
                    </svg>
                  </button>
                  {mine && (
                    <button
                      type="button"
                      onClick={() => setHeadingMenu((open) => (open === "collection" ? null : "collection"))}
                      aria-label={`Options for the collection ${mine.name}`}
                      aria-expanded={headingMenu === "collection"}
                      className={round}
                    >
                      <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden className="h-4 w-4">
                        <circle cx="5" cy="12" r="1.6" />
                        <circle cx="12" cy="12" r="1.6" />
                        <circle cx="19" cy="12" r="1.6" />
                      </svg>
                    </button>
                  )}
                  {headingMenu && (
                    <>
                      <button type="button" aria-label="Close menu" onClick={() => setHeadingMenu(null)} className="fixed inset-0 z-30 cursor-default" />
                      <div className="absolute right-0 top-12 z-40 w-52 overflow-hidden rounded-lg border border-black/10 bg-white py-1 shadow-lg dark:border-white/10 dark:bg-neutral-900">
                        {headingMenu === "sort"
                          ? SORTS.map(({ key, label }) => (
                              <button
                                key={key}
                                type="button"
                                role="menuitemradio"
                                aria-checked={sort === key}
                                onClick={() => {
                                  setSort(key)
                                  setHeadingMenu(null)
                                }}
                                className={menuItem}
                              >
                                {label}
                                {sort === key && <CheckIcon className="h-3.5 w-3.5" />}
                              </button>
                            ))
                          : mine && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setHeadingMenu(null)
                                    setEditor({ editing: mine })
                                  }}
                                  className={menuItem}
                                >
                                  EDIT COLLECTION
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setHeadingMenu(null)
                                    setDeletingCollection(mine)
                                  }}
                                  className="block w-full px-3 py-2 text-left text-xs tracking-widest text-red-500 hover:bg-red-500/10"
                                >
                                  DELETE COLLECTION
                                </button>
                              </>
                            )}
                      </div>
                    </>
                  )}
                </div>
              </div>
              {shown.length > 0 ? (
                grid(shown, pieces, { cols: "md:grid-cols-3 lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5", inCollection: mine })
              ) : (
                <EmptyTab
                  title="NOTHING IN IT YET"
                  hint="Add outfits with EDIT COLLECTION in its ••• menu, or with ADD TO COLLECTION in an outfit's."
                />
              )}
            </>
          )}
        </section>
      </div>
    )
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

          {tab === "COLLECTIONS" ? (
            collectionsView()
          ) : (
            <div className="no-scrollbar flex-1 overflow-y-auto px-8 pb-14 pt-8">
              <div key={tab} className="animate-fade-in">
                {content()}
              </div>
            </div>
          )}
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
      {editor && outfits && (
        <CollectionEditor
          outfits={newestFirst}
          editing={editor.editing}
          startWith={editor.startWith}
          onClose={() => setEditor(null)}
          onSaved={(id: Id<"collections">) => {
            setEditor(null)
            setShownCollection(`mine:${id}`)
          }}
        />
      )}
      {addingTo && (
        <AddToCollection
          outfit={addingTo}
          collections={collections ?? []}
          onClose={() => setAddingTo(null)}
          onNew={() => {
            setEditor({ startWith: [addingTo._id] })
            setAddingTo(null)
          }}
        />
      )}
      {deletingCollection && (
        <DeleteCollection
          collection={deletingCollection}
          onClose={() => setDeletingCollection(null)}
          onDeleted={() => {
            setDeletingCollection(null)
            setShownCollection(null)
          }}
        />
      )}
      {/* This page's small tutorial (components/Tips.tsx). */}
      <Tips page="outfits" />
    </main>
  )
}
