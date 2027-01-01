"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import type { Id } from "@/convex/_generated/dataModel"
import Link from "next/link"
import { useDeviceMutation, useDeviceQuery } from "@/contexts/device"
import { api } from "@/convex/_generated/api"
import { DeletePopup } from "@/components/DeletePopup"
import MenuPanel from "@/components/MenuPanel"
import { HeaderActionButton, PlusIcon } from "@/components/HeaderActionButton"
import { NotificationBell } from "@/components/NotificationBell"
import { clearsPhoneNav, PhoneNav } from "@/components/PhoneNav"
import { OutfitModel } from "@/components/OutfitModel"
import { FlatLay } from "@/components/FlatLay"
import { useToday, wornWhen } from "./wear"
import { Tips } from "@/components/Tips"
import { AddIcon, HeartIcon } from "@/components/icons"
import { AddToCollection, CollectionEditor, DeleteCollection, type Collection } from "./CollectionDialogs"
import { useAiOff } from "@/components/AiPermission"
import { COLLECTION_SORTS, collectionTabs, foundOutfits, sortOutfits, SORTS, useOutfitSort } from "./collections"
import { ListControls } from "./ListControls"
import { LoadingBar } from "./OutfitParts"
import { OutfitOptions } from "./OutfitOptions"
import { useDayAsked } from "./dayAsked"
import { cardPicture, OUTFITS_TAB } from "./fromCard"
import { useComesInAgain } from "./popping"
import { WearCalendar } from "./WearCalendar"
import { useOutfitPictures } from "../smallPhotos"
import { edgeFade } from "@/components/EdgeFade"
import { isHere } from "@/components/FlyingPhoto"
import { useNoteOutfits } from "@/components/OpensOn"
import { FadesIn, showTab, SwipeTabs, useStill } from "@/components/SwipeTabs"
import { Skeleton, SkeletonPage, SkeletonTile } from "@/components/Skeleton"
import { useAsLeft } from "@/components/asLeft"
import { pageOf } from "../address"

// The outfits page: the outfits as cards, each its picture (its pieces laid
// out flat, components/FlatLay.tsx) over its name and how many pieces it has,
// in four tabs. COLLECTIONS has a side tab for each style their analysis gave
// them, then each collection of your own (+ OTHER makes one), showing one at a
// time; RECENTLY WORN are the ones you've pressed WORE IT TODAY on, last worn
// first; CALENDAR is the days you wore them, month by month
// (./WearCalendar.tsx). Under the tabs, all but the calendar are searched, and
// ALL OUTFITS and a collection sorted (./ListControls.tsx): by FAVORITES, the
// hearted ones come first.
type Tab = "ALL" | "COLLECTIONS" | "WORN" | "CALENDAR"

const TABS: { key: Tab; label: string }[] = [
  { key: "ALL", label: "ALL OUTFITS" },
  { key: "COLLECTIONS", label: "COLLECTIONS" },
  { key: "WORN", label: "RECENTLY WORN" },
  { key: "CALENDAR", label: "CALENDAR" },
]

const TAB_KEYS = TABS.map(({ key }) => key)

type Outfit = NonNullable<ReturnType<typeof useDeviceQuery<typeof api.outfits.getAllOutfits>>>[number]

// What a tab with nothing in it says, and how to change that.
function EmptyTab({ title, hint }: { title: string; hint: string }) {
  return (
    <FadesIn className="flex flex-col items-center justify-center gap-3 py-24 text-center">
      <p className="text-xs tracking-[0.2em]">{title}</p>
      <p className="sentence max-w-[300px] text-balance text-black/60 dark:text-white/60">{hint}</p>
    </FadesIn>
  )
}

// An outfit's card, made like a closet tile (app/closetTiles.tsx): its
// picture, with its ••• at the top right, and its name (on two lines if it
// needs them), how many pieces it has (or when it was worn) and its heart
// below. The ••• opens OUTFIT OPTIONS (./OutfitOptions.tsx) on a phone, and
// on a wider screen this menu by it: EDIT OUTFIT, DUPLICATE, ADD TO
// COLLECTION, DELETE OUTFIT.
// Tapped, its picture flies to its page, and back (./fromCard.ts): a card
// that one's flying back to is just there, for it to land on.
// While its analysis is still going, a new outfit's pieces pop one after
// another (./popping.ts), and then the card comes in again, with its name.
// A <div> with Links inside rather than one Link, so the ••• and the heart
// are buttons beside the links and not inside one.
function OutfitCard({
  outfit,
  tab,
  index,
  subtitle,
  menuOpen,
  onMenu,
  onDelete,
  onFavorite,
  onAddToCollection,
  onRemoveFromCollection,
}: {
  outfit: Outfit
  // The one it's in.
  tab: Tab
  index: number
  subtitle: string
  menuOpen: boolean
  onMenu: (open: boolean) => void
  onDelete: () => void
  onFavorite: () => void
  onAddToCollection: () => void
  // Inside a collection of your own: taking it out of that one.
  onRemoveFromCollection?: () => void
}) {
  const name = outfit.name ?? "Untitled outfit"
  const href = pageOf("outfit", outfit._id)
  const picture = cardPicture(outfit._id, tab)
  const [landing] = useState(() => isHere(picture))
  const still = useStill() || landing
  const { card, stillLoading } = useComesInAgain(outfit.naming)
  // ?? []: for the moment between the site updating and the server
  // (convex/outfits.ts) sending each outfit's pieces with it.
  const pieces = outfit.pieces ?? []
  const menuItem =
    "block w-full px-3 py-2 text-left text-xs tracking-widest text-black/70 hover:bg-black/5 hover:text-black dark:text-white/70 dark:hover:bg-white/10 dark:hover:text-white"
  return (
    <>
      <div
        ref={card}
        /* z-35 while its menu is open: above the click catcher beside it,
           so the menu stays clickable, and under the dialogs. */
        className={`relative ${still ? "" : "animate-fade-in-up"} flex flex-col rounded-xl border border-black/10 bg-white p-2.5 transition-transform duration-150 hover:scale-[1.02] dark:border-white/10 dark:bg-[#0e0e0e] ${
          menuOpen ? "z-35" : ""
        }`}
        style={{ animationDelay: `${index * 50}ms` }}
      >
        <button
          type="button"
          onClick={() => onMenu(!menuOpen)}
          aria-label={`Options for ${name}`}
          aria-expanded={menuOpen}
          className="absolute right-2 top-2 z-30 flex h-11 w-11 items-center justify-center rounded-full text-black/45 transition-colors duration-150 hover:bg-black/5 hover:text-black dark:text-white/45 dark:hover:bg-white/10 dark:hover:text-white"
        >
          <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" className="h-4 w-4">
            <circle cx="5" cy="12" r="1.6" />
            <circle cx="12" cy="12" r="1.6" />
            <circle cx="19" cy="12" r="1.6" />
          </svg>
        </button>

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
              className="fixed inset-0 z-30 cursor-default max-sm:hidden"
            />
            <div className="absolute right-4 top-12 z-40 w-52 overflow-hidden rounded-lg border border-black/10 bg-white py-1 shadow-lg max-sm:hidden dark:border-white/10 dark:bg-neutral-900">
              {/* EDIT OUTFIT changes its pieces in the builder; DUPLICATE
                  makes a new outfit from them; as the pencil and copy on its
                  page. */}
              <Link href={`/outfits/new?edit=${outfit._id}`} onClick={() => onMenu(false)} className={menuItem}>
                EDIT OUTFIT
              </Link>
              <Link href={`/outfits/new?copy=${outfit._id}`} onClick={() => onMenu(false)} className={menuItem}>
                DUPLICATE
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
                DELETE OUTFIT
              </button>
            </div>
          </>
        )}

        {/* The stage, on the page's own colours like a closet tile: the
            outfit's pieces laid out flat (components/FlatLay.tsx). Without a
            photo of any of them, the builder's drawing, faint. */}
        <Link
          href={href}
          // While they pop, a piece can go a little past its edge.
          className={`tile-spotlight relative block aspect-[4/5] rounded-lg bg-black/[0.02] dark:bg-white/[0.02] ${stillLoading ? "" : "overflow-hidden"}`}
        >
          {pieces.some((piece) => piece.frontImageUrl) ? (
            <div className={`${landing ? "" : "animate-fade-in"} absolute inset-[2%]`}>
              <FlatLay pieces={pieces} picture={outfit.pictureUrl} label={name} flies={picture} loading={stillLoading} />
            </div>
          ) : (
            <div className="flex h-full items-center justify-center py-[5%] opacity-35 dark:invert">
              <OutfitModel lit={null} worn={() => false} label="" className="h-full" />
            </div>
          )}
        </Link>

        {/* The name on one line, the card's whole width, and cut off if it's
            longer (its page has all of it), so every card's the same; right
            under it, how many pieces and the heart. */}
        <div className="flex flex-col px-1.5 pt-3.5 pb-0.5">
          <Link href={href}>
            {/* While its analysis is still deciding the name, a shimmering
                bar in its place, as the outfit's own page has. */}
            {stillLoading ? (
              <LoadingBar label="Naming it" className="my-[3px] h-[10px] w-28 sm:h-[11px] sm:w-32" />
            ) : (
              <p title={name} className="truncate text-[11.5px] leading-snug tracking-[0.06em] sm:text-[12.5px]">
                {name}
              </p>
            )}
          </Link>
          <div className="flex items-center justify-between">
            <p className="text-[10px] tracking-[0.2em] text-black/55 dark:text-white/50">{subtitle}</p>
            {/* The closet's heart: filled is a favourite. 44px to tap, all but
                its icon unseen. */}
            <button
              type="button"
              onClick={onFavorite}
              aria-label={outfit.favorite ? `Remove ${name} from favorites` : `Add ${name} to favorites`}
              aria-pressed={outfit.favorite === true}
              className={`-my-2.5 -mr-3.5 flex h-11 w-11 shrink-0 items-center justify-center transition-colors duration-150 ${
                outfit.favorite
                  ? "text-black dark:text-white"
                  : "text-black/30 hover:text-black/60 dark:text-white/30 dark:hover:text-white/60"
              }`}
            >
              <HeartIcon filled={outfit.favorite === true} className="h-[18px] w-[18px]" />
            </button>
          </div>
        </div>
      </div>
      {menuOpen && (
        /* The rest of the screen's catcher, beside the card rather than in
           it: the card keeps the transform its entrance ends on, which a
           fixed child's inset-0 is measured from (see app/closetTiles.tsx). */
        <button
          type="button"
          aria-label="Close menu"
          onClick={() => onMenu(false)}
          className="fixed inset-0 z-30 cursor-default max-sm:hidden"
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
      <p className="sentence mt-4 max-w-[380px] text-[14px] text-balance text-black/60 dark:text-white/60">
        {closetEmpty
          ? "A shirt, pants and shoes are enough for your first outfit. Add the rest whenever you like."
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
  useOutfitPictures(outfits)
  useNoteOutfits(outfits)
  // Only read when there are no outfits, for what the empty page says.
  const closetPieces = useDeviceQuery(api.items.getAllItems, outfits?.length === 0 ? {} : "skip")
  const deleteOutfit = useDeviceMutation(api.outfits.deleteOutfit)
  const toggleFavorite = useDeviceMutation(api.outfits.toggleFavorite)
  // Your own collections (convex/collections.ts).
  const collections = useDeviceQuery(api.collections.getCollections)
  const setInCollection = useDeviceMutation(api.collections.setInCollection)
  const today = useToday()

  const [tab, setTab] = useAsLeft<Tab>(OUTFITS_TAB, "ALL")
  const row = useRef<HTMLElement>(null)
  const tabsRow = useCallback((nav: HTMLElement | null) => {
    row.current = nav
    return edgeFade(nav)
  }, [])
  // Back from making an outfit for a day of the CALENDAR (./dayAsked.ts).
  const asked = useDayAsked()
  const [answered, setAnswered] = useState<string | null>(null)
  if (asked && asked !== answered) {
    setAnswered(asked)
    setTab("CALENDAR")
  }
  // The outfit whose DELETE (in its ••• menu) is waiting on the confirm.
  const [outfitPendingDelete, setOutfitPendingDelete] = useState<Outfit | null>(null)
  // The card whose ••• menu is open, if any: one at a time. On a phone it's
  // OUTFIT OPTIONS, which keeps the last one while it slides away.
  const [menuFor, setMenuFor] = useState<string | null>(null)
  const [options, setOptions] = useState<{ outfit: Outfit; inCollection?: Collection } | null>(null)
  const [isDeletingOutfit, setIsDeletingOutfit] = useState(false)

  // SEARCH and SORT BY, which are every tab's. The cards come in again once
  // what's searched for has stopped changing, as they do when they're sorted
  // another way, rather than rearranging themselves; not at each letter.
  const [search, setSearch] = useAsLeft("outfits search", "")
  const [sort, setSort] = useOutfitSort()
  const [searched, setSearched] = useState(search)
  useEffect(() => {
    const timer = setTimeout(() => setSearched(search), 200)
    return () => clearTimeout(timer)
  }, [search])
  // COLLECTIONS: the side tab shown (the first, until one's picked), and
  // whether its heading's ••• is open.
  const [shownCollection, setShownCollection] = useAsLeft<string | null>("outfits collection", null)
  const aiOff = useAiOff()
  const [headingMenu, setHeadingMenu] = useState(false)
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

  // A grid of cards. Each tab has its own, and they're keyed with the
  // collection too, so switching plays the cards' entrance again rather than
  // silently rearranging them.
  const grid = (
    tab: Tab,
    list: Outfit[],
    subtitle: (outfit: Outfit) => string = pieces,
    { cols = "md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5", inCollection }: { cols?: string; inCollection?: Collection } = {}
  ) => (
    <div className={`grid grid-cols-2 gap-3 sm:gap-4 ${cols}`}>
      {list.map((outfit, i) => (
        <OutfitCard
          key={`${inCollection?._id ?? shownCollection ?? ""}-${sort}-${searched.trim()}-${outfit._id}`}
          outfit={outfit}
          tab={tab}
          index={i}
          subtitle={subtitle(outfit)}
          menuOpen={menuFor === outfit._id}
          onMenu={(open) => {
            setMenuFor(open ? outfit._id : null)
            if (open) setOptions({ outfit, inCollection })
          }}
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

  // What a search leaves of a list; and when that's nothing, that it's so.
  const nothingFound = <EmptyTab title="NO RESULTS" hint="No outfit here has that in its name, or in the name of a piece it's made of." />

  function content(tab: Exclude<Tab, "COLLECTIONS">) {
    if (tab === "WORN") {
      const worn = newestFirst
        .filter((outfit) => outfit.lastWornAt !== undefined)
        .sort((a, b) => b.lastWornAt! - a.lastWornAt!)
      if (worn.length === 0) return <EmptyTab title="NOTHING WORN YET" hint="Press WORE IT TODAY on an outfit's page, and it'll show up here." />
      const found = foundOutfits(worn, search)
      return found.length > 0 ? grid(tab, found, (outfit) => `WORN ${wornWhen(outfit.lastWornAt!, today)}`) : nothingFound
    }
    if (tab === "CALENDAR") return <WearCalendar outfits={newestFirst} />
    const found = foundOutfits(sortOutfits(newestFirst, sort), search)
    return found.length > 0 ? grid(tab, found) : nothingFound
  }

  // COLLECTIONS: a side tab for each collection (on a phone, a row of them
  // along the top), and the one picked's outfits beside them. Hovering a tab
  // highlights it; picking it shows its outfits.
  function collectionsView() {
    // With AI off, nothing's rated, so there's no sorting by it.
    const tabs = collectionTabs(newestFirst, collections ?? [], aiOff ? "No style yet" : undefined)
    const sorts = COLLECTION_SORTS.filter(({ key }) => key !== "rating" || !aiOff)
    const sorted = sorts.some(({ key }) => key === sort) ? sort : "newest"
    const current = tabs.find((t) => t.key === shownCollection) ?? tabs[0]
    const mine = current?.mine ? collections?.find((c) => c._id === current.mine) : undefined
    const all = current ? newestFirst.filter((outfit) => current.outfitIds.includes(outfit._id)) : []
    const shown = foundOutfits(sortOutfits(all, sorted), search)
    const menuItem =
      "flex w-full items-center justify-between gap-3 px-3 py-2 text-left text-xs tracking-widest text-black/70 hover:bg-black/5 hover:text-black dark:text-white/70 dark:hover:bg-white/10 dark:hover:text-white"
    const round =
      "flex h-10 w-10 items-center justify-center rounded-full border border-black/15 transition-colors hover:border-black/40 dark:border-white/15 dark:hover:border-white/40"
    return (
      <>
        <ListControls search={search} onSearch={setSearch} sort={{ options: sorts, at: sorted, onPick: setSort }} />
        <FadesIn className="flex min-h-0 flex-1 flex-col lg:flex-row">
          <aside className="shrink-0 lg:no-scrollbar lg:w-[272px] lg:overflow-y-auto lg:border-r lg:border-black/10 lg:px-6 lg:py-8 dark:lg:border-white/10">
            <p className="mb-4 hidden px-1 text-[11px] tracking-[0.2em] text-black/50 lg:block dark:text-white/50">COLLECTIONS</p>
            <div
              ref={edgeFade}
              role="tablist"
              aria-label="Collections"
              className="edge-fade no-scrollbar flex gap-2 overflow-x-auto px-5 pt-5 sm:px-8 lg:flex-col lg:gap-1.5 lg:overflow-visible lg:px-0 lg:pt-0"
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
                      setHeadingMenu(false)
                    }}
                    className={`flex shrink-0 items-center justify-between gap-4 rounded-xl border px-4 py-2.5 text-left text-[14px] transition-colors lg:px-5 lg:py-3.5 lg:text-[15px] ${
                      on
                        ? "border-black/70 bg-black/[0.03] dark:border-white/80 dark:bg-white/[0.04]"
                        : "border-black/10 text-black/75 hover:border-black/30 hover:bg-black/[0.04] hover:text-black lg:border-transparent dark:border-white/10 dark:text-white/75 dark:hover:border-white/30 dark:hover:bg-white/[0.06] dark:hover:text-white lg:dark:border-transparent"
                    }`}
                  >
                    {/* In capitals, as the tabs above them are. */}
                    <span className="truncate uppercase tracking-[0.14em]">{t.name}</span>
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
                <span className="uppercase tracking-[0.14em]">Other</span>
              </button>
            </div>
          </aside>

          <section aria-label={current?.name} className={`no-scrollbar min-h-0 flex-1 overflow-y-auto px-5 pt-6 sm:px-8 lg:px-10 lg:pt-8 ${clearsPhoneNav}`}>
            {current && (
              <>
                <div className="mb-6 flex items-center justify-between gap-4">
                  <div className="flex min-w-0 items-baseline gap-4">
                    <h2 className="truncate text-[26px] font-light uppercase leading-tight tracking-[0.06em] lg:text-[32px]">{current.name}</h2>
                    <span className="shrink-0 text-[11px] tracking-[0.2em] text-black/50 dark:text-white/50">
                      {shown.length === 1 ? "1 OUTFIT" : `${shown.length} OUTFITS`}
                    </span>
                  </div>
                  <div className="relative flex shrink-0 items-center gap-2">
                    {mine && (
                      <button
                        type="button"
                        onClick={() => setHeadingMenu((open) => !open)}
                        aria-label={`Options for the collection ${mine.name}`}
                        aria-expanded={headingMenu}
                        className={round}
                      >
                        <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden className="h-4 w-4">
                          <circle cx="5" cy="12" r="1.6" />
                          <circle cx="12" cy="12" r="1.6" />
                          <circle cx="19" cy="12" r="1.6" />
                        </svg>
                      </button>
                    )}
                    {headingMenu && mine && (
                      <>
                        <button type="button" aria-label="Close menu" onClick={() => setHeadingMenu(false)} className="fixed inset-0 z-30 cursor-default" />
                        <div className="absolute right-0 top-12 z-40 w-52 overflow-hidden rounded-lg border border-black/10 bg-white py-1 shadow-lg dark:border-white/10 dark:bg-neutral-900">
                          <button
                            type="button"
                            onClick={() => {
                              setHeadingMenu(false)
                              setEditor({ editing: mine })
                            }}
                            className={menuItem}
                          >
                            EDIT COLLECTION
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setHeadingMenu(false)
                              setDeletingCollection(mine)
                            }}
                            className="block w-full px-3 py-2 text-left text-xs tracking-widest text-red-500 hover:bg-red-500/10"
                          >
                            DELETE COLLECTION
                          </button>
                        </div>
                      </>
                    )}
                  </div>
                </div>
                {shown.length > 0 ? (
                  grid("COLLECTIONS", shown, pieces, { cols: "md:grid-cols-3 lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5", inCollection: mine })
                ) : all.length > 0 ? (
                  nothingFound
                ) : (
                  <EmptyTab
                    title="NOTHING IN IT YET"
                    hint="Add outfits with EDIT COLLECTION in its ••• menu, or with ADD TO COLLECTION in an outfit's."
                  />
                )}
              </>
            )}
          </section>
        </FadesIn>
      </>
    )
  }

  return (
    <main className="flex h-screen flex-col overflow-hidden bg-white text-black dark:bg-neutral-950 dark:text-white">
      {/* Pinned to the same 72px as the closet, item and Sizing Help headers,
          so the menu button doesn't move when you switch tabs; on a phone,
          the same 60px and 20px sides as every page's, and its title the
          same size. */}
      {/* Three columns, as the closet's header: the menu, the title in the
          middle of the page (the outer two are as wide as each other), and
          NEW OUTFIT. */}
      <header className="grid h-[60px] shrink-0 grid-cols-[1fr_auto_1fr] items-center px-5 sm:h-[72px] sm:px-8">
        <div className="flex items-center">
          {/* On a phone, the bar along the bottom (PhoneNav) is the way
              between sections instead. */}
          <div className="hidden sm:block">
            <MenuPanel />
          </div>
        </div>
        <h1 className="text-center text-sm tracking-[0.2em] sm:text-xs">OUTFITS</h1>

        {/* The add action, matching the closet's ADD ITEM. An outfit's
            DELETE is in its card's ••• menu. A phone's floats above the bar
            at the bottom (PhoneNav); the title keeps the middle. */}
        <div className="flex items-center justify-end gap-3">
          <NotificationBell className="max-sm:-mr-2.5" />
          <span className="hidden sm:block">
            <HeaderActionButton label="NEW OUTFIT" href="/outfits/new">
              <PlusIcon />
            </HeaderActionButton>
          </span>
        </div>
      </header>

      {outfits === undefined || (outfits.length === 0 && closetPieces === undefined) ? (
        // Until they're here: the tabs' row, and quiet cards where the
        // outfits will be.
        <SkeletonPage label="Loading outfits" className="flex min-h-0 flex-1 flex-col">
          <div className="mx-5 flex shrink-0 gap-6 border-b border-black/10 pt-1 pb-[19px] sm:mx-8 sm:justify-center sm:gap-16 sm:pt-4 dark:border-white/10">
            {["w-24", "w-20", "w-24"].map((width, i) => (
              <Skeleton key={i} className={`h-2.5 rounded-full ${width}`} />
            ))}
          </div>
          <div className="flex shrink-0 justify-between px-5 pt-[25px] pb-[18px] sm:px-8 sm:pt-[29px]">
            <Skeleton className="h-2.5 w-20 rounded-full" />
            <Skeleton className="h-2.5 w-20 rounded-full" />
          </div>
          <div className="overflow-hidden px-5 pt-3 sm:px-8 sm:pt-4">
            <div className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
              {Array.from({ length: 10 }, (_, i) => (
                <SkeletonTile key={i} aspect="aspect-[4/5]" lines={2} />
              ))}
            </div>
          </div>
        </SkeletonPage>
      ) : outfits.length === 0 ? (
        <div className={`no-scrollbar flex-1 overflow-y-auto px-5 sm:px-8 ${clearsPhoneNav}`}>
          <EmptyOutfits closetEmpty={closetPieces?.length === 0} />
        </div>
      ) : (
        <>
          {/* The tabs: sideways only, like the closet's categories on a phone,
              and like them, the one shown is underlined just under its name.
              Close enough together on a phone that the next one shows at the
              screen's edge, which fades while there's more
              (components/EdgeFade.ts); the rule under them is the wrapper's,
              so it doesn't fade, and they scroll out to the screen's edges
              past it, as the closet's categories do. */}
          <div className="mx-5 shrink-0 border-b border-black/10 sm:mx-8 dark:border-white/10">
          <nav
            ref={tabsRow}
            aria-label="Outfits"
            className="edge-fade no-scrollbar -mx-5 flex justify-start gap-6 overflow-x-auto overflow-y-hidden px-5 sm:mx-0 sm:justify-center sm:gap-16 sm:px-0"
          >
            {TABS.map(({ key, label }) => (
              <button
                key={key}
                type="button"
                data-tab={key}
                onClick={() => setTab(key)}
                aria-pressed={tab === key}
                className={`shrink-0 whitespace-nowrap pb-4 text-xs tracking-widest transition-colors duration-200 sm:pt-3 ${
                  tab === key
                    ? "font-medium text-black dark:text-white"
                    : "text-black/30 hover:text-black/60 dark:text-white/30 dark:hover:text-white/60"
                }`}
              >
                <span className="relative block pb-1">
                  {label}
                  <span
                    className={`absolute inset-x-0 -bottom-0.5 h-px origin-center bg-black transition-transform duration-300 dark:bg-white ${
                      tab === key ? "scale-x-100" : "scale-x-0"
                    }`}
                  />
                </span>
              </button>
            ))}
          </nav>
          </div>

          {/* What's on the one that's open, swiped left and right to the ones
              beside it. */}
          <SwipeTabs
            tabs={TAB_KEYS}
            at={tab}
            onSwipe={(key) => {
              setTab(key)
              setHeadingMenu(false)
              showTab(row.current, key)
            }}
          >
            {(key) =>
              key === "COLLECTIONS" ? (
                collectionsView()
              ) : (
                <>
                  {key !== "CALENDAR" && (
                    <ListControls
                      search={search}
                      onSearch={setSearch}
                      sort={key === "ALL" ? { options: SORTS, at: SORTS.some((one) => one.key === sort) ? sort : "newest", onPick: setSort } : undefined}
                    />
                  )}
                  <div
                    className={`no-scrollbar flex-1 overflow-y-auto px-5 sm:px-8 ${key === "CALENDAR" ? "pt-6 sm:pt-8" : "pt-3 sm:pt-4"} ${clearsPhoneNav}`}
                  >
                    <FadesIn>{content(key)}</FadesIn>
                  </div>
                </>
              )
            }
          </SwipeTabs>
        </>
      )}

      <PhoneNav current="outfits" add={{ label: "NEW OUTFIT", href: "/outfits/new" }} />

      {/* A card's ••• on a phone. */}
      <OutfitOptions
        open={menuFor !== null && options?.outfit._id === menuFor}
        outfit={
          options && {
            id: options.outfit._id,
            name: options.outfit.name ?? "Untitled outfit",
            onRemoveFromCollection: options.inCollection
              ? () =>
                  setInCollection({ id: options.inCollection!._id, outfitId: options.outfit._id, inIt: false }).catch((error) =>
                    console.error(error)
                  )
              : undefined,
          }
        }
        onClose={() => setMenuFor(null)}
        onAddToCollection={() => options && setAddingTo(options.outfit)}
        onDelete={() => options && setOutfitPendingDelete(options.outfit)}
      />

      {outfitPendingDelete && (
        <DeletePopup
          what="OUTFIT"
          name={outfitPendingDelete.name ?? "Untitled outfit"}
          example={outfitPendingDelete.example}
          deleting={isDeletingOutfit}
          onDelete={handleConfirmDelete}
          onCancel={() => setOutfitPendingDelete(null)}
        />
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
