import { useState } from "react"
import Link from "next/link"
import type { FunctionReturnType } from "convex/server"
import { api } from "@/convex/_generated/api"
import { EnhancingPhoto } from "@/components/EnhancingPhoto"
import { dontWait, FlyingPhoto, isHere } from "@/components/FlyingPhoto"
import { useStill } from "@/components/SwipeTabs"
import type { PendingUpload } from "./PendingUploadsContext"
import { categoryDisplayName, getImageScale, skeletonShape } from "./closetCatalog"
import { typeHeading } from "./closetSort"
import { isLoading, useEnhancing } from "./enhancing"
import { useNameToCome } from "./namesToCome"
import { smallBack, smallFront } from "./smallPhotos"
import { pageOf } from "./address"

// The closet grid's two kinds of tile: a piece, with its photo, name,
// heart and ••• menu, and the loading tile that holds a new piece's place
// while its photo is still being cut out and saved.

export type ClosetItem = FunctionReturnType<typeof api.items.getAllItems>[number]

// The photo a piece's tile shows: the back, when it has one and it's been put
// first in its edit menu (backFirst), else the front. It's the photo the
// piece's page opens on, and morphs into, so it's what the link passes along
// for the morph. Its small copy, which the page swaps for the full photo as
// that loads.
const isBackFirst = (item: ClosetItem) => item.backFirst === true && !!item.backImageUrl
export const photoOf = (item: ClosetItem) => (isBackFirst(item) ? smallBack(item) : smallFront(item))

/** A piece's page, with its edit menu open on it. */
export const editPieceHref = (item: ClosetItem) => pageOf("item", item._id, { img: photoOf(item) ?? undefined, edit: "1" })

/* The card is a <div>, not a <Link>. The ••• and the heart are real
   buttons and nesting an interactive control inside an <a> is invalid
   markup that fights the anchor for the click — the previous version had
   to preventDefault its way out of exactly that. Navigation now lives on
   two inner Links (the image and the name), so the buttons are siblings
   and need no escaping. */
export function ClosetTile({
  item,
  delayMs,
  landed,
  menuOpen,
  onMenu,
  onShare,
  onDelete,
  onFavorite,
}: {
  item: ClosetItem
  // When its entrance starts, so a grid's tiles arrive one after another.
  delayMs: number
  // Its loading tile was here till now (PendingUploadsContext.tsx).
  landed: boolean
  menuOpen: boolean
  onMenu: (open: boolean) => void
  onShare: () => void
  onDelete: () => void
  onFavorite: () => void
}) {
  const backFirst = isBackFirst(item)
  const photoUrl = photoOf(item)
  const itemHref = pageOf("item", item._id, { img: photoUrl ?? undefined })
  // Being enhanced, from its page: the loading tile's silhouette and sweeps
  // are here too meanwhile.
  const enhancing = isLoading(useEnhancing(item._id, backFirst ? "back" : "front"))
  const unnamed = useNameToCome(item._id, enhancing)
  // Its silhouette goes straight on from the loading tile's, so it's one wait.
  const [goesOn] = useState(landed && enhancing)
  // Its photo's flying back from its page: it's just there, for it to land on.
  const [landing] = useState(() => photoUrl !== null && isHere(item._id))
  const still = useStill() || goesOn || landing
  const menuItem =
    "block w-full px-3 py-2 text-left text-xs tracking-widest text-black/70 hover:bg-black/5 hover:text-black dark:text-white/70 dark:hover:bg-white/10 dark:hover:text-white"

  return (
    <>
      <div
        /* z-35 while its menu is open: above the click catcher beside it
           (see the end), so the menu stays clickable, and under the dialogs
           (z-40 and up). */
        className={`group ${still ? "" : "animate-fade-in-up"} relative flex flex-col tile-spotlight rounded-xl border border-black/10 bg-black/[0.02] p-3 transition-transform duration-150 hover:scale-[1.02] dark:border-white/10 dark:bg-white/[0.02] ${
          menuOpen ? "z-35" : ""
        }`}
        style={{ animationDelay: `${delayMs}ms` }}
      >
        {enhancing && <span aria-hidden className="shimmer-ring" />}
        {/* One of the example pieces a new device starts with
            (convex/examples.ts), which go once you add your own. */}
        {item.example && (
          <span className="pointer-events-none absolute top-3.5 left-3.5 z-20 rounded-full border border-black/15 bg-white/80 px-2 py-0.5 text-[9px] tracking-widest text-black/50 dark:border-white/15 dark:bg-neutral-900/80 dark:text-white/50">
            EXAMPLE
          </span>
        )}
        <button
          type="button"
          onClick={() => onMenu(!menuOpen)}
          aria-label={`Options for ${item.name ?? item.code}`}
          aria-expanded={menuOpen}
          className="absolute right-1 top-1 z-30 flex h-11 w-11 items-center justify-center rounded-full text-black/40 transition-colors duration-150 hover:bg-black/5 hover:text-black dark:text-white/40 dark:hover:bg-white/10 dark:hover:text-white"
        >
          <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" className="h-4 w-4">
            <circle cx="5" cy="12" r="1.6" />
            <circle cx="12" cy="12" r="1.6" />
            <circle cx="19" cy="12" r="1.6" />
          </svg>
        </button>

        {menuOpen && (
          <>
            {/* The catcher's part over this tile, which is raised above the
                other one: a click on the tile's photo, name or heart closes
                the menu too, rather than acting. */}
            <button
              type="button"
              tabIndex={-1}
              aria-hidden
              onClick={() => onMenu(false)}
              className="fixed inset-0 z-30 cursor-default"
            />
            {/* As an outfit's (app/outfits/page.tsx). A phone has PIECE
                OPTIONS instead (item/[id]/PieceOptions.tsx). */}
            <div className="absolute right-3 top-11 z-40 w-44 overflow-hidden rounded-lg border border-black/10 bg-white py-1 shadow-lg dark:border-white/10 dark:bg-neutral-900">
              <Link href={editPieceHref(item)} onClick={() => onMenu(false)} className={menuItem}>
                EDIT PIECE
              </Link>
              <button
                type="button"
                onClick={() => {
                  onMenu(false)
                  onShare()
                }}
                className={menuItem}
              >
                SHARE PIECE
              </button>
              <button
                type="button"
                onClick={() => {
                  onMenu(false)
                  onDelete()
                }}
                className="block w-full px-3 py-2 text-left text-xs tracking-widest text-red-500 hover:bg-red-500/10"
              >
                DELETE PIECE
              </button>
            </div>
          </>
        )}

        <Link href={itemHref} className="block">
          {photoUrl ? (
            <FlyingPhoto id={item._id}>
              <div className="relative flex aspect-square w-full items-center justify-center overflow-hidden">
                {/* Scaled by its category's categoryImageScale, so every
                    category's photos fill their squares alike, at the size
                    its loading tile's silhouette was drawn. Only the
                    image itself scales — the delete-affordance button below
                    stays at full tile size so its click target doesn't
                    shrink. Footwear
                    additionally gets a horizontal flip (scaleX(-1)) when
                    needsFlip was set by the AI analysis, so every shoe in the
                    closet reads as pointing right regardless of which way it
                    faced in the original photo. needsFlip is read off the
                    front photo, so a back shown first isn't flipped, as on
                    the piece's page. */}
                <div
                  className={`relative h-full w-full transition-opacity duration-300 ${enhancing ? "opacity-0" : ""}`}
                  style={{
                    transform: `scale(${getImageScale(item.category, item.subcategory)})${
                      item.needsFlip && !backFirst ? " scaleX(-1)" : ""
                    }`,
                  }}
                >
                  <img
                    src={photoUrl}
                    alt={`${item.name ?? item.code}${backFirst ? " (back)" : ""}`}
                    onLoad={dontWait}
                    className="h-full w-full object-contain"
                  />
                </div>
                <EnhancingPhoto on={enhancing} category={item.category} subcategory={item.subcategory} scale={getImageScale(item.category, item.subcategory)} />
              </div>
            </FlyingPhoto>
          ) : (
            <div className="relative flex aspect-square w-full items-center justify-center overflow-hidden">
              {!enhancing && <span className="text-xs text-black/20 dark:text-white/20">{categoryDisplayName(item.category)}</span>}
              <EnhancingPhoto on={enhancing} category={item.category} subcategory={item.subcategory} scale={getImageScale(item.category, item.subcategory)} />
            </div>
          )}
        </Link>

        <div className="mt-3 flex items-center justify-between gap-2">
          <Link
            href={itemHref}
            /* Wraps to two lines on a phone, truncates from one column up.
               Two tiles across a 390px screen leaves about 19 characters,
               which cuts "WHITE RELAXED TEE" mid-word; at three columns and
               wider there is room for most names on one line and the
               ellipsis is the tidier failure. */
            className="min-w-0 text-xs tracking-widest uppercase line-clamp-2 sm:truncate"
          >
            {unnamed ? (
              <span role="status" className="animate-shimmer my-0.5 block h-3 w-24 rounded-sm bg-neutral-200 dark:bg-neutral-700">
                <span className="sr-only">Naming it</span>
              </span>
            ) : (
              (item.name ?? item.code)
            )}
          </Link>

          {/* Fill vs stroke is the entire state readout, so the icon swaps
              `fill` rather than just dimming — a hollow heart at low opacity
              and a hollow heart at high opacity are too close to tell apart
              at 16px. */}
          <button
            type="button"
            onClick={onFavorite}
            aria-label={item.favorite ? "Remove from favorites" : "Add to favorites"}
            aria-pressed={!!item.favorite}
            // 44px to tap, all but its icon unseen.
            className={`-my-3.5 -mr-3.5 flex h-11 w-11 shrink-0 items-center justify-center transition-colors duration-150 ${
              item.favorite
                ? "text-black dark:text-white"
                : "text-black/30 hover:text-black/60 dark:text-white/30 dark:hover:text-white/60"
            }`}
          >
            <svg
              xmlns="http://www.w3.org/2000/svg"
              viewBox="0 0 24 24"
              fill={item.favorite ? "currentColor" : "none"}
              stroke="currentColor"
              strokeWidth="1.5"
              className="h-4 w-4"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M12 20s-7-4.5-7-9.5A4 4 0 0112 8a4 4 0 017 2.5C19 15.5 12 20 12 20z"
              />
            </svg>
          </button>
        </div>
      </div>
      {menuOpen && (
        /* Full-screen catcher rather than a document-level mousedown
           listener: it closes the menu on any outside click including one
           that lands on another tile's •••, and it unmounts with the menu, so
           there's no listener to leak. It sits beside the tile, not inside
           it: the tile keeps the transform its entrance animation ends on,
           and a transformed element is what a fixed child's inset-0 is
           measured from, so inside the tile it only covers the tile (the
           part the one inside does). Out of flow, it takes no place in the
           grid. */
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

/* Skeleton tiles for items still being processed (background removal /
   upload / Convex save) — swapped out for the real tile automatically once
   the upload finishes and the query updates. No fill background (matches
   the background-removed real photos); the shimmer sweep is masked to the
   actual garment silhouette traced from a reference photo, drawn at the
   size the finished photo's piece will be (skeletonShape in
   closetCatalog.ts), so it comes in where its placeholder was.
   The card's outline sweeps too (shimmer-ring in globals.css), in the
   same rhythm. Each shimmer's animation-delay matches the tile's entrance
   delay, so it starts right when the tile becomes visible instead of
   already being mid-cycle from animating (invisibly) during the fade-in
   wait.

   Each pending upload's entrance delay (pending.revealDelayMs) is computed
   once, at creation time, in handleAddItem — not recomputed here from
   array position — specifically so it only ever plays once. Once
   pending.revealed flips true (a real setTimeout fires markRevealed after
   revealDelayMs elapses, regardless of whether this page is even mounted
   at that moment) the tile skips the fade-in/delay entirely on every
   future render, including renders caused by this whole grid remounting
   when you switch category tabs or navigate away and back. */
export function LoadingTile({ pending }: { pending: PendingUpload }) {
  const shape = skeletonShape(pending.category, pending.subcategory)
  const shimmerDelay = pending.revealed ? "0ms" : `${pending.revealDelayMs}ms`
  return (
    <div
      className={`relative flex flex-col tile-spotlight rounded-xl border border-black/10 bg-black/[0.02] p-3 dark:border-white/10 dark:bg-white/[0.02] ${
        pending.revealed ? "" : "animate-fade-in-up"
      }`}
      style={pending.revealed ? undefined : { animationDelay: `${pending.revealDelayMs}ms` }}
    >
      <span aria-hidden className="shimmer-ring" style={{ animationDelay: shimmerDelay }} />
      <div className="relative aspect-square w-full overflow-hidden">
        <div className="bg-neutral-200 dark:bg-neutral-700" style={shape} />
        <div className="animate-shimmer" style={{ ...shape, animationDelay: shimmerDelay }} />
      </div>
      {pending.name ? (
        <span className="mt-3 truncate text-xs tracking-widest uppercase text-black/40 dark:text-white/40">
          {pending.name}
        </span>
      ) : (
        // No name was typed in, so the AI-suggested one (see needsName in
        // convex/analyze.ts) is what will eventually land here — well after
        // this tile is gone, since analysis keeps running in the background
        // after the real item already exists. Showing the code (e.g.
        // "SH-03") as a stand-in used to mean it briefly looked like the
        // item's actual name before silently being replaced later. A
        // shimmering placeholder reads as "still deciding" instead — same
        // shimmerSweep animation and timing as the silhouette above, via
        // the same revealDelayMs-based animationDelay, so they move in one
        // rhythm.
        <div
          className="animate-shimmer mt-3.5 mb-0.5 h-3 w-24 rounded-sm bg-neutral-200 dark:bg-neutral-700"
          style={{ animationDelay: shimmerDelay }}
        />
      )}
    </div>
  )
}

/** The heading over a type's pieces (GROUP BY TYPE). It comes in with the first tile under it, or is just there. */
export function TypeHeading({ type, delayMs, first }: { type: string | undefined; delayMs: number | null; first: boolean }) {
  const there = useStill() || delayMs === null
  return (
    <h2
      className={`col-span-full flex items-center gap-3 text-[11px] tracking-[0.25em] text-black/45 dark:text-white/45 ${there ? "" : "animate-fade-in-up"} ${
        first ? "" : "mt-4"
      }`}
      style={there ? undefined : { animationDelay: `${delayMs}ms` }}
    >
      {typeHeading(type)}
      <span aria-hidden className="h-px flex-1 bg-black/10 dark:bg-white/10" />
    </h2>
  )
}
