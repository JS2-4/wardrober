"use client"

import { Suspense, useEffect, useEffectEvent, useRef, useState, useSyncExternalStore, type CSSProperties } from "react"
import Link from "next/link"
import { usePathname, useRouter, useSearchParams } from "next/navigation"
import { ConvexError } from "convex/values"
import { useDeviceMutation, useDeviceQuery } from "@/contexts/device"
import { DeletePopup } from "@/components/DeletePopup"
import { useAiAction, useAskForAi } from "@/components/AiPermission"
import { api } from "@/convex/_generated/api"
import { Id } from "@/convex/_generated/dataModel"
import { asTaken, cutOutPhoto, ENHANCE_ENABLED, keepCutOut, uploadImage, useHeadStart } from "../../photoPipeline"
import { keepFile, keepsTaken, whenCutOut } from "../../cutOuts"
import { type Enhancing, holdPhoto, isLoading, useEnhancing } from "../../enhancing"
import { nameIsHere, useNameToCome } from "../../namesToCome"
import { useObjectUrl } from "../../useObjectUrl"
import { categoryDisplayName, isFragrance, type Category, categories, subcategoryOptions, colorOptions, categoryColorOptions, shadeHex, colorWords, titleCase } from "./pieceInfo"
import { FragrancePanel } from "./fragrance"
import { enhancePlan, offersRedo, shownInMenu, type Photo, startsOn } from "./enhancePlan"
import { type PhotoSide, editField, editPillOn, editPillOff, EditSwitch, PieceTile, detailsNote, ChevronIcon, BarsIcon } from "./parts"
import { fadeWhenMoreBelow } from "@/components/EdgeFade"
import { DETAILS_TABS, type DetailsTab as TabKey, subscribeToHash, hashOf, showDetails, pickTab, hideDetails, swapPiece } from "./detailsNav"
import { useBeside } from "./beside"
import { pairsFor } from "./pairs"
import { loadAhead } from "../../loadAhead"
import { smallBack, smallFront } from "../../smallPhotos"
import { AnalyticsTab, DetailsTab, FROM_WARDROBE, StylingTab, WideButton } from "./tabs"
import { EditStyling } from "./EditStyling"
import { PieceOptions } from "./PieceOptions"
import { sayGoingBack, sayPassing, useAsLeft } from "@/components/asLeft"
import { dontWait, FlyingPhoto, letPhotosFly } from "@/components/FlyingPhoto"
import { PhotoViewer } from "@/components/PhotoViewer"
import { HelpNote } from "@/components/HelpNote"
import { Tips } from "@/components/Tips"
import { AddIcon, MoreIcon, ShareIcon } from "@/components/icons"
import { PieceShareDialog } from "./PieceShareDialog"
import { backPath } from "../../pieceHref"
import { priceText, typedPrice } from "../../price"
import { Skeleton } from "@/components/Skeleton"
import { Check } from "@/components/Check"
import { EnhancesLeft } from "@/components/EnhancesLeft"
import { PriceInfo } from "@/components/InfoNote"
import { EnhancingPhoto } from "@/components/EnhancingPhoto"
import { SwipeTabs, useStill } from "@/components/SwipeTabs"
import { IPHONE_APP, pageOf } from "../../address"

// Photo processing — background removal, the free colour clean-up, framing,
// and the optional AI clean-up — lives in app/photoPipeline.ts, shared with
// the closet's Add Item form.

// Where an ANALYZE WITH AI button is: on a wide screen under a fragrance's
// notes, or where a piece's chips will go; and in the tabs, in DETAILS until
// it's been analyzed, and in ANALYTICS.
type AnalyzeSpot = "fragrance" | "chips" | "details" | "analytics"

// How long after a piece is opened the photos beside it are loaded in full: its
// own come first.
const AHEAD_MS = 250

// How long a way back can be, from piece to piece to piece, before the oldest
// of it's forgotten.
const LONGEST_WAY_BACK = 1500

// ---- the window, for the wide layout --------------------------------------
// A phone has the piece, its three tabs (./tabs.tsx) and BUILD OUTFIT, one
// under the other. From 1024px wide it's laid out as that mockup is: the
// photo card on the left, the details beside it. It's drawn for a 1440x829
// window, the mockup's shape. A smaller window gets it shrunk as a whole to
// fit (CSS zoom), so it keeps the mockup's spacing; a bigger one gets it at
// its own size, centred, since blown up to fill a big monitor it was far too
// big. The header above stays 72px. It's never drawn below 0.8 so the type
// stays readable: a narrower window gets narrower columns, and a very short
// one scrolls. The server has no window and renders it as a 1440x900 one.
const DESIGN_WIDTH = 1440
const DESIGN_HEIGHT = 829
const HEADER_HEIGHT = 72
const MIN_SCALE = 0.8
const MAX_SCALE = 1
const WIDE = 1024
// The canvas's padding and the gap between its columns, as its classes have
// them (lg:px-[55px] lg:pt-6 lg:pb-16, lg:gap-x-[60px]).
const PAD_X = 55
const PAD_Y = 24 + 64
const GAP = 60
// The photo card's share of the two columns' width, as the PIECE DETAILS
// mockup has it: a little wider than the details beside it.
const CARD_SHARE = 0.55

function subscribeToResize(onChange: () => void): () => void {
  window.addEventListener("resize", onChange)
  return () => window.removeEventListener("resize", onChange)
}
/** Whether a piece's back photo goes first: it has one, and it's been put first (FIRST PHOTO in the edit menu). */
const backGoesFirst = (piece: { backFirst?: boolean; backImageUrl: string | null }) => piece.backFirst === true && !!piece.backImageUrl

/** Has a photo loaded, or tried to be: never throws. */
async function loadPhoto(url: string | null | undefined) {
  if (!url) return
  const image = new Image()
  image.src = url
  await image.decode().catch(() => {})
}

/** A photo once it's loaded, and until then the one that's here already, if there's one. */
function useOnceLoaded(photo: string | null | undefined, meanwhile: string | null): string | null {
  const [loaded, setLoaded] = useState<string | null>(null)
  useEffect(() => {
    if (!photo || !meanwhile || photo === meanwhile) return
    let wanted = true
    // Shown even if it can't be: its own page says so, as it always has.
    void loadPhoto(photo).then(() => wanted && setLoaded(photo))
    return () => {
      wanted = false
    }
  }, [photo, meanwhile])
  return photo && (!meanwhile || loaded === photo) ? photo : meanwhile ?? photo ?? null
}

const windowWidth = () => window.innerWidth
const windowHeight = () => window.innerHeight

/**
 * The piece the address has. That's all that changes when it's swiped to
 * another: on the site, the route's own `id` is still the one it was opened by.
 */
const useShownPiece: () => string = IPHONE_APP
  ? () => useSearchParams().get("id") ?? ""
  : () => decodeURIComponent(usePathname().split("/").at(-1) ?? "")

/**
 * PIECE DETAILS, and on a phone the ones before and after it, swiped between
 * (./beside.ts): from the middle, that is. From the left edge of the screen
 * it's back to the page it was opened from.
 */
function ItemDetailPages() {
  const id = useShownPiece()
  const from = backPath(useSearchParams().get("from"))
  const beside = useBeside(id, from)
  const wide = useSyncExternalStore(subscribeToResize, () => window.innerWidth >= WIDE, () => true)
  // The tab that's open, which the next one's on too.
  const [tab, setTab] = useState<TabKey>("details")
  const alone = wide || beside.length < 2

  // What's swiped to is there already: the small photos of the two either
  // side, and of what the nearest go with; then the nearest's in full.
  const pieces = useDeviceQuery(api.items.getAllItems)
  const at = beside.indexOf(id)
  const near = alone ? "" : [1, -1, 2, -2].map((by) => beside[at + by] ?? "").join()
  const lookAhead = useEffectEvent(() => {
    const found = near.split(",").map((one) => pieces?.find((piece) => piece._id === one))
    loadAhead([
      ...found.map((piece) => piece && (backGoesFirst(piece) ? smallBack(piece) : smallFront(piece))),
      ...found.slice(0, 2).flatMap((piece) => pairsFor(piece, pieces ?? []).slice(0, 4).map((pair) => (backGoesFirst(pair) ? smallBack(pair) : smallFront(pair)))),
    ])
    return window.setTimeout(() => loadAhead(found.slice(0, 2).map((piece) => piece && (backGoesFirst(piece) ? piece.backImageUrl : piece.frontImageUrl))), AHEAD_MS)
  })
  const here = pieces !== undefined
  useEffect(() => {
    if (!near || !here) return
    const timer = lookAhead()
    return () => window.clearTimeout(timer)
  }, [near, here])

  function go(to: string) {
    // In this one's place: going back is still to the page they were opened from.
    sayPassing(true)
    letPhotosFly(false)
    window.setTimeout(() => letPhotosFly(true), 600)
    swapPiece(pageOf("item", to, { from: from ?? undefined }), tab)
  }

  return (
    <div className="flex h-dvh flex-col">
      <SwipeTabs tabs={alone ? [id] : beside} at={id} onSwipe={go} edgeGoesBack>
        {(piece) => <ItemDetailPageContent id={piece as Id<"items">} open={piece === id} alone={alone} beside={tab} onTab={setTab} />}
      </SwipeTabs>
    </div>
  )
}

/**
 * One piece's. `open`: it's the one in the address, rather than one that's being
 * swiped to or away from, which is on the tab `beside` it is. `alone`: there's
 * none to swipe to.
 */
function ItemDetailPageContent({
  id,
  open,
  alone,
  beside,
  onTab,
}: {
  id: Id<"items">
  open: boolean
  alone: boolean
  beside: TabKey
  onTab: (tab: TabKey) => void
}) {
  const router = useRouter()
  const searchParams = useSearchParams()
  const still = useStill()
  const previewImageUrl = open ? searchParams.get("img") : null

  const allItems = useDeviceQuery(api.items.getAllItems)
  const asked = useDeviceQuery(api.items.getItem, { id })
  // What the closet has of it, if that's here first (as it is, opened from
  // the closet or another piece), so its page isn't empty meanwhile.
  const inCloset = asked === undefined ? allItems?.find((other) => other._id === id) : undefined
  const item = inCloset
    ? { ...inCloset, frontOriginalImageUrl: null, backOriginalImageUrl: null, frontEnhancedImageUrl: null, backEnhancedImageUrl: null, frontPhotoVersion: null, backPhotoVersion: null }
    : asked
  const analyzeItem = useAiAction(api.analyze.analyzeItem, "pressed")
  const deleteItem = useDeviceMutation(api.items.deleteItem)
  const updateItem = useDeviceMutation(api.items.updateItem)
  const generateUploadUrl = useDeviceMutation(api.items.generateUploadUrl)
  const enhance = useDeviceMutation(api.enhancements.ask)
  const dismissFailed = useDeviceMutation(api.enhancements.dismiss)
  const askForAi = useAskForAi()
  const aiOff = useDeviceQuery(api.aiChoice.mine)?.on === false
  const showPhotoVersion = useDeviceMutation(api.items.showPhotoVersion)
  const [isAnalyzing, setIsAnalyzing] = useState(false)
  // Why the last ANALYZE WITH AI didn't work, said under the button that
  // asked (there can be two on show).
  const [analyzeError, setAnalyzeError] = useState<{ at: AnalyzeSpot; message: string } | null>(null)
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false)
  // SHARE: the window with the piece's link (./PieceShareDialog.tsx).
  const [sharing, setSharing] = useState(false)
  const [isDeleting, setIsDeleting] = useState(false)
  // Which photo the card shows (front, then back), and a swipe across it.
  const [photoIndex, setPhotoIndex] = useState(0)
  const photoSwipe = useRef<{ x: number; pointer: number } | null>(null)
  // Whether the last press on it was a swipe, and so not a tap.
  const photoSwiped = useRef(false)
  // The photo by itself, from a tap on it.
  const [viewingPhoto, setViewingPhoto] = useState(false)
  const shownImage = useRef<HTMLImageElement>(null)
  // SHARE, EDIT and DELETE on a phone, behind the header's •••.
  const [showOptions, setShowOptions] = useState(false)
  // EDIT STYLING, for a fragrance.
  const [editingStyling, setEditingStyling] = useState(false)
  // Whether STYLING shows every piece it goes with.
  const [allPairs, setAllPairs] = useAsLeft(`all that go with ${id}`, false)

  // The wide layout's scale and size (see DESIGN_WIDTH).
  const width = useSyncExternalStore(subscribeToResize, windowWidth, () => DESIGN_WIDTH)
  const height = useSyncExternalStore(subscribeToResize, windowHeight, () => 900)
  const scale = Math.max(
    MIN_SCALE,
    Math.min(MAX_SCALE, width / DESIGN_WIDTH, (height - HEADER_HEIGHT) / (DESIGN_HEIGHT - HEADER_HEIGHT))
  )
  const canvasWidth = Math.min(DESIGN_WIDTH, width / scale)
  const canvasHeight = Math.max(DESIGN_HEIGHT - HEADER_HEIGHT, Math.floor((height - HEADER_HEIGHT) / scale))
  // The photo card: square where the window allows, up to CARD_SHARE of
  // the columns' width. Given more height than the design has, it grows to
  // that width; in a narrow window it keeps the design's height, for the
  // details beside it, and is taller than wide.
  const columns = canvasWidth - 2 * PAD_X - GAP
  const cardHeight = Math.round(
    Math.min(canvasHeight - PAD_Y, Math.max(columns * CARD_SHARE, DESIGN_HEIGHT - HEADER_HEIGHT - PAD_Y))
  )
  const cardWidth = Math.round(Math.min(cardHeight, columns * CARD_SHARE))

  const wide = width >= WIDE

  // PIECE DETAILS, when open on a wide screen, and on which tab. A phone
  // always has it, and starts on DETAILS.
  const hash = useSyncExternalStore(subscribeToHash, () => hashOf(id), () => "")
  const openTab = (open && DETAILS_TABS.find((tab) => tab.key === hash)?.key) || null
  const detailsOpen = openTab !== null
  const [tabsWereOpen, setTabsWereOpen] = useState(detailsOpen)
  if (tabsWereOpen !== detailsOpen) setTabsWereOpen(detailsOpen)
  // On a phone, gone back to from a piece it goes with, it's on the tab it was.
  const [leftOn, setLeftOn] = useAsLeft<TabKey | null>(`tab of ${id}`, null)
  if (openTab && openTab !== leftOn) setLeftOn(openTab)
  const tabShown = openTab ?? (wide ? null : open ? leftOn : beside) ?? "details"
  useEffect(() => {
    if (open) onTab(tabShown)
  }, [open, tabShown, onTab])
  // Going from one to another, it comes in from its own side. Arriving on the
  // page, it doesn't.
  const tabAt = DETAILS_TABS.findIndex((tab) => tab.key === tabShown)
  const [wasAt, setWasAt] = useState(tabAt)
  const [enter, setEnter] = useState("")
  if (tabAt !== wasAt) {
    setWasAt(tabAt)
    // Not as they open on a wide screen, which has its own way in.
    setEnter(wide && !tabsWereOpen ? "" : tabAt > wasAt ? "tab-from-right" : "tab-from-left")
  }

  // EDIT menu state — mirrors the Add Item form's fields (CATEGORY, TYPE,
  // NAME, PHOTOS, MATERIAL/SILHOUETTE/PRICE), plus COLOR(S) and
  // TONE (PRIMARY) which Add Item doesn't have. Pre-filled from the current
  // item each time the menu opens. editColors is ordered most-to-least
  // prominent — click order determines that order (see toggleEditColor
  // below).
  const [showEditForm, setShowEditForm] = useState(false)
  const [editCategory, setEditCategory] = useState<Category>("SHIRTS")
  const [editSubcategory, setEditSubcategory] = useState<string>(subcategoryOptions.SHIRTS[0])
  const [editName, setEditName] = useState("")
  const [editColors, setEditColors] = useState<{ name: string; hex: string }[]>([])
  const [editColorShade, setEditColorShade] = useState<string>("")
  const [editFrontImageFile, setEditFrontImageFile] = useState<File | null>(null)
  const [editBackImageFile, setEditBackImageFile] = useState<File | null>(null)
  // Previews of photos picked in the edit menu, before they're uploaded.
  const editFrontPreviewUrl = useObjectUrl(editFrontImageFile)
  const editBackPreviewUrl = useObjectUrl(editBackImageFile)
  useHeadStart(editFrontImageFile)
  useHeadStart(editBackImageFile)
  const [editMaterialHint, setEditMaterialHint] = useState("")
  const [editSilhouetteHint, setEditSilhouetteHint] = useState("")
  const [editItemValue, setEditItemValue] = useState("")
  const [editBrand, setEditBrand] = useState("")
  const [editSize, setEditSize] = useState("")
  // Manual override for the AI's footwear orientation guess (needsFlip) —
  // only ever meaningful while editCategory is SHOES (FOOTWEAR), gated in
  // the JSX below. AI left/right detection is never going to be perfectly
  // reliable, so this is the reliable fallback: flip it by hand and it's
  // fixed for good, no re-analyze roulette required.
  const [editNeedsFlip, setEditNeedsFlip] = useState(false)
  // FIRST PHOTO: whether the back photo goes first, on the closet tile and
  // on this page (backFirst in convex/schema.ts). Offered once there's a
  // back photo, saved or just chosen.
  const [editBackFirst, setEditBackFirst] = useState(false)
  // Fragrance notes, held as raw comma-separated text rather than string[]
  // so typing "bergamot, " mid-entry doesn't get eagerly split into an empty
  // second note and fight the cursor. Parsed on save (see parseNoteList).
  const [editNotesTop, setEditNotesTop] = useState("")
  const [editNotesMiddle, setEditNotesMiddle] = useState("")
  const [editNotesBase, setEditNotesBase] = useState("")
  const [isSavingEdit, setIsSavingEdit] = useState(false)
  // ENHANCED PHOTOS, for both sides together: whether they're to be the AI
  // clean-ups, from SAVE on (./enhancePlan.ts). Until it's pressed (null), it's
  // how they are. `wentOff`: it's been off since the menu opened.
  const [enhancedPressed, setEnhancedPressed] = useState<{ on: boolean | null; wentOff: boolean; redo: boolean }>({ on: null, wentOff: false, redo: false })
  // It's seen through whatever's on the screen (components/Enhancements.tsx),
  // with why the last on each side didn't work.
  const enhancing: Record<PhotoSide, Enhancing> = { front: useEnhancing(id, "front"), back: useEnhancing(id, "back") }
  const enhanceError = enhancing.front.error ?? enhancing.back.error
  // Whether each has its silhouette: that, or there's no photo there yet.
  const loading: Record<PhotoSide, boolean> = { front: isLoading(enhancing.front), back: isLoading(enhancing.back) }
  // Nobody's named it, and it isn't all here yet: so its name isn't either.
  const unnamed = useNameToCome(id, loading.front || loading.back)
  // As they are now, for what SAVE's to do about each.
  const editPhotos: Photo[] = [
    { side: "front", chosen: editFrontImageFile !== null, saved: !!item?.frontImageUrl || enhancing.front.bare, version: item?.frontPhotoVersion ?? null, busy: enhancing.front.busy, aside: enhancing.front.aside },
    { side: "back", chosen: editBackImageFile !== null, saved: !!item?.backImageUrl || enhancing.back.bare, version: item?.backPhotoVersion ?? null, busy: enhancing.back.busy, aside: enhancing.back.aside },
  ]
  const enhancedNow = startsOn(editPhotos, aiOff)
  const editEnhanced = {
    on: enhancedPressed.on ?? enhancedNow,
    touched: enhancedPressed.on !== null,
    // Off since they were enhanced, which is when they can be done again.
    wasOff: !enhancedNow || enhancedPressed.wentOff,
    redo: enhancedPressed.redo,
  }
  const redoOffered = ENHANCE_ENABLED && offersRedo(editPhotos, editEnhanced)

  // The back photo can go first, here and on its closet tile.
  const backFirst = !!item && (backGoesFirst(item) || (item.backFirst === true && enhancing.back.bare))
  // The photo that goes first. While the real item is still loading, fall
  // back to the image URL passed in from the grid tile (the tile's photo,
  // which is this one) so the shared-element morph has something to match
  // against right away; or, without one, to the piece's small photo, which is
  // much quicker to come. Once the Convex query resolves, the item's own URL
  // takes over (it'll be the same image, just from the authoritative source).
  const inSmall = allItems?.find((other) => other._id === id)
  const displayImageUrl =
    useOnceLoaded(
      backFirst ? item?.backImageUrl : item?.frontImageUrl,
      previewImageUrl ?? (inSmall && backFirst === backGoesFirst(inSmall) ? (backFirst ? smallBack(inSmall) : smallFront(inSmall)) : null)
    ) ?? undefined

  // Carries this item's essentials back to the grid page so it can render a
  // stand-in tile immediately (before its own item list has reloaded),
  // giving the reverse shared-element morph something to match against
  // instead of flashing an empty grid.
  const backHint = item
    ? encodeURIComponent(
        JSON.stringify({
          id,
          code: item.code,
          name: item.name ?? null,
          category: item.category,
          img: displayImageUrl ?? null,
        })
      )
    : null

  // Where the back button (and Escape) goes: the page that opened this piece,
  // when its link said (Analytics, an outfit: ../../pieceHref.ts), or else
  // the closet, on the piece's tab.
  const backTo = backPath(searchParams.get("from"))
  // And where the pieces it goes with come back to: here, which then goes back
  // to where it would have.
  const herePath = pageOf("item", id, { from: backTo && backTo.length < LONGEST_WAY_BACK ? backTo : undefined })
  const closeHref = backTo ?? (item ? `/?category=${item.category}&back=${backHint}` : "/")

  // What color(s) currently determine every colors displayed — a legacy
  // single-color item just shows that one color. Falls back to the old
  // primaryColor field when `colors` hasn't been set yet, so nothing
  // already-saved disappears.
  const displayColors = item
    ? item.colors && item.colors.length > 0
      ? item.colors
      : item.primaryColor
        ? [item.primaryColor]
        : []
    : []

  // The card's photos: the first (or the closet tile's, while this loads),
  // then the other side if there is one. The front, then the back, unless
  // the back's been put first. One that's not there yet has its place, for the
  // silhouette.
  const [firstSide, secondSide]: PhotoSide[] = backFirst ? ["back", "front"] : ["front", "back"]
  const photos: { side: PhotoSide; url: string | null }[] = []
  if (displayImageUrl || enhancing[firstSide].bare) photos.push({ side: firstSide, url: displayImageUrl ?? null })
  const secondImageUrl = backFirst ? item?.frontImageUrl : item?.backImageUrl
  if (secondImageUrl || enhancing[secondSide].bare) photos.push({ side: secondSide, url: secondImageUrl ?? null })
  const shownPhoto = Math.min(photoIndex, Math.max(0, photos.length - 1))
  // What's looked at closer: both, or the one on show while the other's on its way.
  const allHere = photos.every((photo) => photo.url)
  const viewable = photos.flatMap(({ side, url }, index) => (url && (allHere || index === shownPhoto) ? [{ side, url }] : []))
  const photoWords = (side: PhotoSide) => `${item?.name ?? item?.code ?? "Item"}${side === "back" ? " (back)" : ""}`

  function handlePhotoPointerDown(e: React.PointerEvent<HTMLDivElement>) {
    photoSwipe.current = { x: e.clientX, pointer: e.pointerId }
    photoSwiped.current = false
  }

  // Which ways it's swiped between them. On a phone, the first is swiped back
  // to the piece before it and the last on to the one after, so each of them
  // only the other way.
  const photoSwipes = photos.length < 2 ? false : alone ? true : shownPhoto === 0 ? "left" : shownPhoto === photos.length - 1 ? "right" : true

  function handlePhotoPointerUp(e: React.PointerEvent<HTMLDivElement>) {
    const start = photoSwipe.current
    photoSwipe.current = null
    if (!start || start.pointer !== e.pointerId) return
    const dx = e.clientX - start.x
    photoSwiped.current = Math.abs(dx) > 10
    if (photos.length < 2 || Math.abs(dx) < 40) return
    if (e.pointerType !== "mouse" && typeof photoSwipes === "string" && photoSwipes !== (dx < 0 ? "left" : "right")) return
    // Round and round: swiping on from the last photo comes back to the
    // first, and back from the first goes to the last.
    setPhotoIndex((shownPhoto + (dx < 0 ? 1 : -1) + photos.length) % photos.length)
  }

  // On a wide screen, the chips under the name: the silhouette, a phrase at a
  // time. The material comes after the colour.
  const chips = item ? (item.silhouette ?? "").split(",").map((part) => part.trim()).filter(Boolean) : []
  const material = item?.material?.trim() || null

  const wardrobePairs = pairsFor(item, allItems ?? [])
  const pairColors = item?.complementaryColors ?? []
  const fragrance = item ? isFragrance(item.category, item.subcategory) : false

  // BUILD OUTFIT WITH THIS PIECE is for the pieces the outfit builder has a
  // row for.
  const inBuilder = item
    ? ["SHIRTS", "PANTS", "SHOES", "OUTERWEAR"].includes(item.category) ||
      (item.category === "ACCESSORIES" && ["HATS", "SCARVES", "JEWELRY", "BAGS"].includes(item.subcategory ?? ""))
    : false

  // Options offered in the EDIT menu's COLOR(S) picker: the shared palette
  // plus whatever's category-specific for the category currently selected
  // in the form, plus (if it's not already in either list) any color this
  // item already has — so opening/saving the edit form without touching
  // color can't silently drop something set outside the fixed palette
  // (e.g. by AI analysis).
  const existingItemColors =
    item?.colors && item.colors.length > 0
      ? item.colors
      : item?.primaryColor
        ? [item.primaryColor]
        : []
  const baseColorOptions = [...colorOptions, ...(categoryColorOptions[editCategory] ?? [])]
  const editColorOptions = [
    ...baseColorOptions,
    ...existingItemColors.filter((c) => !baseColorOptions.some((o) => o.name === c.name)),
  ]

  // ESC closes whichever layer is "on top": the delete confirmation first,
  // then the edit menu, then PIECE DETAILS on a wide screen (a sheet closes
  // itself), and only falls through to
  // leaving the page entirely if none of those are open. Computed above the
  // `item === null` early return below since hooks can't be called
  // conditionally.
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key !== "Escape" || !open || showOptions || editingStyling) return
      if (sharing) {
        setSharing(false)
      } else if (showDeleteConfirm) {
        setShowDeleteConfirm(false)
      } else if (showEditForm) {
        setShowEditForm(false)
      } else if (wide && detailsOpen) {
        hideDetails()
      } else {
        sayGoingBack(true)
        router.push(closeHref)
      }
    }
    document.addEventListener("keydown", handleKeyDown)
    return () => document.removeEventListener("keydown", handleKeyDown)
  }, [open, showOptions, editingStyling, sharing, showDeleteConfirm, showEditForm, wide, detailsOpen, closeHref, router])

  function openEditForm() {
    if (!item) return
    setEditCategory(item.category as Category)
    setEditSubcategory(item.subcategory ?? subcategoryOptions[item.category as Category][0])
    setEditName(item.name ?? "")
    setEditColors(
      item.colors && item.colors.length > 0
        ? item.colors
        : item.primaryColor
          ? [item.primaryColor]
          : []
    )
    setEditColorShade(item.colorShade ?? "")
    setEditMaterialHint(item.materialHint ?? "")
    setEditSilhouetteHint(item.silhouetteHint ?? "")
    setEditItemValue(item.itemValue ?? "")
    setEditBrand(item.brand ?? "")
    setEditSize(item.size ?? "")
    setEditNeedsFlip(item.needsFlip ?? false)
    setEditBackFirst(item.backFirst === true && !!item.backImageUrl)
    setEditNotesTop((item.fragranceNotes?.top ?? []).join(", "))
    setEditNotesMiddle((item.fragranceNotes?.middle ?? []).join(", "))
    setEditNotesBase((item.fragranceNotes?.base ?? []).join(", "))
    setEditFrontImageFile(null)
    setEditBackImageFile(null)
    setEnhancedPressed({ on: null, wentOff: false, redo: false })
    if (enhanceError) dismissFailed({ id }).catch(() => {})
    setShowEditForm(true)
  }

  // Opened with EDIT PIECE, from its closet tile's menu (?edit=1): the edit
  // menu comes up over the page once it's here, and its photo's done flying
  // to it. The 1 goes off the address, so it doesn't on a reload.
  const askedToEdit = open && searchParams.get("edit") === "1"
  const editAsAsked = useEffectEvent(() => {
    const address = new URL(window.location.href)
    address.searchParams.delete("edit")
    window.history.replaceState(null, "", address)
    openEditForm()
  })
  const pieceIsHere = !!item
  useEffect(() => {
    if (!askedToEdit || !pieceIsHere) return
    const timer = window.setTimeout(editAsAsked, 380)
    return () => window.clearTimeout(timer)
  }, [askedToEdit, pieceIsHere])

  // Clicking an unselected color appends it (making it the least prominent
  // so far); clicking a selected one removes it. The resulting array order
  // is what gets saved as the most-to-least-prominent order.
  function toggleEditColor(color: { name: string; hex: string }) {
    setEditColors((prev) => {
      const exists = prev.some((c) => c.name === color.name)
      if (exists) return prev.filter((c) => c.name !== color.name)
      return [...prev, color]
    })
  }

  async function handleAnalyze(at: AnalyzeSpot) {
    setIsAnalyzing(true)
    setAnalyzeError(null)
    try {
      await analyzeItem({ id })
    } catch (err) {
      // The server says why in words (convex/claudeFailure.ts): no credit
      // left, today's AI used up, a key that's wrong.
      if (!(err instanceof ConvexError)) console.error(err)
      setAnalyzeError({
        at,
        message: err instanceof ConvexError && typeof err.data === "string" ? err.data : "The analysis didn't work. Try again.",
      })
    } finally {
      setIsAnalyzing(false)
    }
  }

  // The actions on a wide screen: BUILD OUTFIT and ANALYTICS side by side,
  // under the name and colours, as the PIECE DETAILS mockup has them. A phone
  // has BUILD OUTFIT along the foot of the page.
  const wideActions = item && (
    <div className="hidden lg:mt-[24px] lg:grid lg:grid-cols-2 lg:gap-[15px]">
      {inBuilder && (
        <Link
          href={`/outfits/new?with=${id}`}
          aria-label="BUILD OUTFIT WITH THIS PIECE"
          className="flex h-[48px] items-center justify-center gap-[10px] rounded-[7px] bg-black text-[13px] tracking-[0.26em] text-white transition-opacity hover:opacity-90 dark:bg-[#e9e8e3] dark:text-black"
        >
          <AddIcon className="h-[18px] w-[18px]" />
          BUILD OUTFIT
        </Link>
      )}
      <button
        type="button"
        onClick={() => showDetails("analytics")}
        className="flex h-[48px] items-center justify-center gap-[10px] rounded-[7px] border border-black/20 text-[13px] tracking-[0.26em] transition-colors hover:border-black/45 dark:border-white/25 dark:hover:border-white/50"
      >
        <BarsIcon className="h-[17px] w-[17px]" />
        ANALYTICS
      </button>
    </div>
  )

  const analyzeErrorAt = (at: AnalyzeSpot) =>
    analyzeError?.at === at && (
      <p role="alert" className="sentence mt-3 max-w-[420px] text-red-500">
        {analyzeError.message}
      </p>
    )

  // STYLE WITH's VIEW ALL: STYLING, with every piece on show. On a phone the
  // colours are first, so down to the pieces.
  function viewAllPairs() {
    setAllPairs(true)
    if (wide) return showDetails("styling")
    pickTab("styling")
    requestAnimationFrame(() => document.getElementById(FROM_WARDROBE)?.scrollIntoView({ block: "start", behavior: "smooth" }))
  }

  // What it is, what it's called and who made it: over the tabs, and over the
  // details column on a wide screen.
  const heading = (
    <>
      <p className="text-[10.5px] leading-4 uppercase tracking-[0.09em] lg:text-[13px] lg:leading-normal lg:tracking-[0.26em] lg:text-black/45 dark:lg:text-white/45">
        {item ? (
          <>
            {categoryDisplayName(item.category)}
            {item.subcategory ? ` / ${item.subcategory}` : ""}
          </>
        ) : (
          <Skeleton fade className="my-[3px] h-2.5 w-32 rounded-full" />
        )}
      </p>
      <h1 className="mt-0.5 text-[18px] leading-[1.25] tracking-[0.04em] lg:mt-[10px] lg:text-[28px] lg:font-medium">
        {item && !unnamed ? (item.name ?? item.code) : <Skeleton fade className="my-1 h-6 w-3/5 rounded-md lg:h-9" />}
      </h1>
      {/* The brand, when analysis found one or it was set by hand. */}
      {item?.brand && (
        <p className="mt-0.5 text-[10.5px] leading-4 uppercase tracking-[0.1em] lg:mt-[12px] lg:text-[14px] lg:leading-normal lg:tracking-[0.07em] lg:text-black/55 dark:lg:text-white/55">
          {item.brand}
        </p>
      )}
      {/* The edit menu, where it was asked for, may have been closed since. */}
      {enhanceError && !showEditForm && (
        <p role="alert" className="sentence mt-2 max-w-[420px] text-red-500 dark:text-red-400">
          {`The photo wasn't enhanced. ${enhanceError}`}
        </p>
      )}
    </>
  )

  async function handleDelete() {
    if (!item) return
    setIsDeleting(true)
    try {
      await deleteItem({ id })
      router.push(backTo ?? `/?category=${item.category}`)
    } catch (err) {
      console.error(err)
      alert("Delete failed — check the terminal running npx convex dev for details.")
      setIsDeleting(false)
    }
  }

  // ENHANCED PHOTOS pressed: nothing's done till SAVE. With AI off, or not
  // asked about yet, that's asked now if any would be sent.
  async function setEnhanced(on: boolean, redo = false) {
    const sends = Object.values(enhancePlan(editPhotos, { on, touched: true, redo: on && redo })).includes("ENHANCE")
    if (sends && aiOff && !(await askForAi("pressed"))) return
    setEnhancedPressed((was) => ({ on, wentOff: was.wentOff || !on, redo: on && redo }))
  }

  // Splits a comma-separated note field into clean note names, dropping empty
  // fragments so a trailing comma or a double comma doesn't save a blank note.
  function parseNoteList(raw: string): string[] {
    return raw
      .split(",")
      .map((note) => note.trim().toLowerCase())
      .filter((note) => note.length > 0)
  }

  async function handleSaveEdit(e: React.FormEvent) {
    e.preventDefault()
    if (!item) return

    const top = parseNoteList(editNotesTop)
    const middle = parseNoteList(editNotesMiddle)
    const base = parseNoteList(editNotesBase)
    // null (clear) only when ALL three are empty. A partially-filled pyramid
    // is still saved as-is, so you can fill in just the tier you know.
    const editedFragranceNotes =
      top.length === 0 && middle.length === 0 && base.length === 0
        ? null
        : { top, middle, base }

    setIsSavingEdit(true)
    keepCutOut(editFrontImageFile)
    keepCutOut(editBackImageFile)
    try {
      // What becomes of each photo, by the switch. Those to be enhanced have
      // to be all right with AI first.
      const plan = enhancePlan(editPhotos, editEnhanced)
      const wanted = (["front", "back"] as const).filter((side) => plan[side] === "ENHANCE")
      const toEnhance = wanted.length > 0 && ENHANCE_ENABLED && (await askForAi("pressed")) ? wanted : []

      // A new photo's kept as it was taken, which is what it's enhanced from.
      // One that's to be is saved with only that, and its plain cut-out is
      // made after, with the menu closed (components/Enhancements.tsx). Any
      // other is cut out first, and saved with both.
      const taken = keepsTaken()
      const photoOptions = { category: editCategory, subcategory: editSubcategory, generateUploadUrl }
      const newPhoto = async (side: PhotoSide, file: File | null) => {
        if (!file) return {}
        const kept = taken ? await uploadImage(generateUploadUrl, await asTaken(file)) : undefined
        if (!kept || !toEnhance.includes(side)) return { cut: await cutOutPhoto(file, photoOptions), kept }
        keepFile(kept, file)
        return { kept }
      }
      const front = await newPhoto("front", editFrontImageFile)
      const back = await newPhoto("back", editBackImageFile)

      if (editName !== (item?.name ?? "")) nameIsHere(id)
      await updateItem({
        id,
        category: editCategory,
        subcategory: editSubcategory,
        name: editName || undefined,
        colors: editColors.length > 0 ? editColors : undefined,
        colorShade: editColorShade || undefined,
        frontImageId: front.cut,
        backImageId: back.cut,
        frontTakenImageId: front.kept,
        backTakenImageId: back.kept,
        materialHint: editMaterialHint || undefined,
        silhouetteHint: editSilhouetteHint || undefined,
        itemValue: priceText(editItemValue) || undefined,
        // Always sent, so emptying the field clears it.
        brand: editBrand,
        size: editSize,
        needsFlip: editCategory === "SHOES" ? editNeedsFlip : undefined,
        // The back can only go first when there is one.
        backFirst: editBackFirst && (editBackImageFile !== null || item?.backImageUrl != null || enhancing.back.bare),
        // Only sent for fragrances, so editing a shirt never touches this.
        // All three fields empty sends null, which clears stored notes — that
        // way emptying the fields is a real "remove these" action rather than
        // silently leaving the old pyramid in place.
        fragranceNotes: isFragrance(editCategory, editSubcategory)
          ? editedFragranceNotes
          : undefined,
      })

      for (const side of ["front", "back"] as const) {
        const version = plan[side]
        if (version !== "ORIGINAL" && version !== "ENHANCED") continue
        // Here before it's shown, or as good as.
        const [original, enhanced] = side === "front" ? [item.frontOriginalImageUrl, item.frontEnhancedImageUrl] : [item.backOriginalImageUrl, item.backEnhancedImageUrl]
        await Promise.race([loadPhoto(version === "ORIGINAL" ? original : enhanced), new Promise((resolve) => setTimeout(resolve, 2500))])
        await showPhotoVersion({ id, side, version })
      }
      if (toEnhance.length > 0) {
        // Nothing comes after their cut-outs here: it's not described afresh.
        for (const side of toEnhance) if (side === "front" ? editFrontImageFile : editBackImageFile) void whenCutOut(id, side)
        // Its silhouette's there from now. The server has it from here on, and
        // it's seen through whatever happens to this page.
        const letGo = toEnhance.map((side) => holdPhoto(id, side))
        try {
          await enhance({ id, sides: toEnhance })
        } finally {
          window.setTimeout(() => letGo.forEach((done) => done()), 600)
        }
      }
      setShowEditForm(false)
    } catch (err) {
      console.error(err)
      alert("Update failed — check the terminal running npx convex dev for details.")
    } finally {
      setIsSavingEdit(false)
    }
  }

  if (item === null) {
    return (
      <main className="min-h-screen bg-white text-black dark:bg-neutral-950 dark:text-white">
        <p className="sentence p-8 text-black/55 dark:text-white/50">Item not found.</p>
      </main>
    )
  }

  return (
    <main
      // Gone back from by its edge alone, where it's swiped to other pieces.
      data-swipe-edge={alone ? undefined : ""}
      className="flex h-dvh flex-col overflow-hidden bg-white text-black dark:bg-neutral-950 dark:text-white"
      style={
        {
          "--layout-width": `${Math.round(canvasWidth * scale)}px`,
          "--layout-gutter": `${Math.round(PAD_X * scale)}px`,
          "--canvas-width": `${canvasWidth}px`,
          "--canvas-height": `${canvasHeight}px`,
          "--card-height": `${cardHeight}px`,
          "--card-width": `${cardWidth}px`,
          "--scale": scale,
        } as CSSProperties
      }
    >
      {/* Shorter on a phone than the other pages' (60px), for the tabs' sake.
          On a wide screen it's their 72px, and the × and the buttons line up
          with the edges of the layout below. */}
      <header className="h-12 shrink-0 lg:h-[72px]">
        <div className="relative mx-auto flex h-full w-full items-center justify-between px-2.5 lg:max-w-[var(--layout-width)] lg:px-[var(--layout-gutter)]">
          <Link
            href={closeHref}
            data-back
            aria-label="Close"
            className="z-10 flex h-11 w-11 items-center justify-center lg:-ml-3 lg:text-black/70 lg:hover:text-black dark:lg:text-white/70 dark:lg:hover:text-white"
          >
            <ChevronIcon direction="left" className="h-6 w-6 lg:hidden" />
            <span aria-hidden className="hidden text-[22px] leading-none lg:inline">
              ×
            </span>
          </Link>

          <span className="pointer-events-none absolute inset-x-0 text-center text-[12px] tracking-[0.12em] lg:text-[11px] lg:tracking-[0.3em] lg:text-black/50 dark:lg:text-white/50">
            PIECE DETAILS
          </span>

          {/* A phone has these three behind •••; the dot says it's shared. */}
          <button
            type="button"
            onClick={() => setShowOptions(true)}
            disabled={!item}
            aria-label={item?.shareToken ? "Piece options. It's shared." : "Piece options"}
            aria-haspopup="dialog"
            className="relative z-10 flex h-11 w-11 items-center justify-center disabled:opacity-30 lg:hidden"
          >
            <MoreIcon className="h-[22px] w-[22px] [&_path]:[stroke-width:3.2]" />
            {item?.shareToken && <span aria-hidden className="absolute top-2.5 right-1.5 h-1.5 w-1.5 rounded-full bg-black dark:bg-white" />}
          </button>
          <div className="z-10 hidden items-center gap-2 lg:-mr-3 lg:flex">
            {/* SHARE, as on an outfit's page; the dot says it's shared. */}
            <button
              type="button"
              onClick={() => setSharing(true)}
              disabled={!item}
              aria-label={item?.shareToken ? "Shared: see its link" : "Share piece"}
              title={item?.shareToken ? "Shared: anyone with its link can see it" : "Share a link to it"}
              className="relative flex h-11 w-11 items-center justify-center text-black/70 hover:text-black disabled:opacity-30 dark:text-white/70 dark:hover:text-white"
            >
              <ShareIcon className="h-5 w-5" />
              {item?.shareToken && <span aria-hidden className="absolute top-2.5 right-2.5 h-1.5 w-1.5 rounded-full bg-black dark:bg-white" />}
            </button>
            <button
              onClick={openEditForm}
              disabled={!item}
              aria-label="Edit item"
              className="flex h-11 w-11 items-center justify-center text-black/70 hover:text-black disabled:opacity-30 dark:text-white/70 dark:hover:text-white"
            >
              <svg
                xmlns="http://www.w3.org/2000/svg"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.5"
                className="h-5 w-5"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M16.862 4.487l1.687-1.688a1.875 1.875 0 112.652 2.652L6.832 19.82a4.5 4.5 0 01-1.897 1.13l-2.685.8.8-2.685a4.5 4.5 0 011.13-1.897L16.863 4.487z"
                />
              </svg>
            </button>

            <button
              onClick={() => item && setShowDeleteConfirm(true)}
              disabled={!item}
              aria-label="Delete item"
              className="flex h-11 w-11 items-center justify-center text-black/70 hover:text-black disabled:opacity-30 dark:text-white/70 dark:hover:text-white"
            >
              <svg
                xmlns="http://www.w3.org/2000/svg"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.5"
                className="h-5 w-5"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M6 7h12M9 7V5a1 1 0 011-1h4a1 1 0 011 1v2m-8 0v12a2 2 0 002 2h6a2 2 0 002-2V7H8z"
                />
              </svg>
            </button>
          </div>
        </div>
      </header>

      {/* A phone: the photo, what it is, and the three tabs under it, in one
          scrolling page. A wide screen: the photo card on the left and
          the details on the right, laid out as on a 1440x829 window, and
          shrunk to fit a smaller one (see DESIGN_WIDTH). The lg: sizes inside
          are that window's pixels. */}
      <div ref={fadeWhenMoreBelow} className={`no-scrollbar min-h-0 flex-1 overflow-x-hidden overflow-y-auto lg:flex lg:justify-center ${wide ? "" : "fade-more"}`}>
        <div className="mx-auto w-full max-w-[560px] lg:mx-0 lg:flex lg:h-[var(--canvas-height)] lg:w-[var(--canvas-width)] lg:max-w-none lg:shrink-0 lg:flex-col lg:px-[55px] lg:pb-16 lg:pt-6 lg:[zoom:var(--scale)]">
          {/* A window taller than the layout puts a third of the spare
              height above it and two thirds below, which reads as centred
              under the header without floating away from it. */}
          <div aria-hidden className="hidden lg:block lg:flex-1" />
          <div className="lg:grid lg:grid-cols-[var(--card-width)_minmax(0,1fr)] lg:gap-x-[60px]">
            {/* The photos: front, and back when there is one (the other way
                round if the back's been put first), one at a time.
                The bars at the bottom switch between them, and so does a
                swipe across the photo, which keeps going round (on from the
                back comes to the front again) unless there are other pieces to
                go on to. A card on a wide screen; on a phone the photo sits on
                the page itself. */}
            <div
              data-swipes={photoSwipes}
              onPointerDown={handlePhotoPointerDown}
              onPointerUp={handlePhotoPointerUp}
              onPointerCancel={() => {
                photoSwipe.current = null
              }}
              // As tall on a phone as leaves room for what's under it, to the
              // foot of the pieces it goes with, and with room for the bars
              // when there are two.
              className={`relative w-full touch-pan-y select-none overflow-hidden [--photo:clamp(170px,calc(100dvh-env(safe-area-inset-top,0px)-env(safe-area-inset-bottom,0px)-520px),340px)] h-[var(--photo)] lg:h-[var(--card-height)] lg:rounded-[12px] lg:border lg:border-black/10 lg:bg-neutral-50 dark:lg:border-white/10 dark:lg:bg-[#141414]`}
            >
              {photos.length > 1 && (
                <span className="absolute left-[27px] top-[24px] z-10 hidden text-[12px] tracking-[0.2em] text-black/45 lg:block dark:text-white/45">
                  {String(shownPhoto + 1).padStart(2, "0")} / {String(photos.length).padStart(2, "0")}
                </span>
              )}

              {photos.length === 0 && !item ? (
                // Until it's here, and with no photo from the closet to show
                // meanwhile: where its photo will be.
                <Skeleton fade className="absolute inset-[10%] rounded-2xl lg:inset-[11%]" />
              ) : photos.length === 0 ? (
                <span className="absolute inset-0 flex items-center justify-center text-xs tracking-widest text-black/20 dark:text-white/20">
                  {item ? categoryDisplayName(item.category) : ""}
                </span>
              ) : (
                photos.map((photo, index) => (
                  // Keyed by place rather than side, so the photo it opens on
                  // stays put as the piece loads, whichever side it turns out
                  // to be.
                  <div
                    key={index}
                    className={`absolute inset-x-0 top-0 flex items-center justify-center transition-opacity duration-300 lg:bottom-0 lg:p-[11%] ${photos.length > 1 ? "bottom-[22px]" : "bottom-0"} ${
                      index === shownPhoto ? "opacity-100" : "pointer-events-none opacity-0"
                    }`}
                  >
                    {/* The first is the one that flies here from a closet tile,
                        an outfit or another piece. */}
                    <FlyingPhoto id={index === 0 ? id : null}>
                      {/* 20% over the space it's given on a phone, so only
                          its own transparent margin (12% all round, from
                          cropToContent) goes past it. On a wide screen 24%
                          over (1 / 0.806), so the piece itself fills the
                          space inside the 11% padding: 78% of the card
                          along its longer side, clear of the bars. */}
                      {/* Tapped, it opens by itself, to look at closer. */}
                      <button
                        type="button"
                        onClick={() => {
                          if (!photoSwiped.current && !loading[photo.side]) setViewingPhoto(true)
                        }}
                        aria-disabled={loading[photo.side]}
                        tabIndex={index === shownPhoto ? undefined : -1}
                        aria-hidden={index !== shownPhoto}
                        aria-label={`See the ${photos.length > 1 ? `${photo.side} ` : ""}photo closer`}
                        aria-haspopup="dialog"
                        className={`relative block aspect-square h-[120%] shrink-0 lg:aspect-auto lg:h-[124%] lg:w-[124%] ${loading[photo.side] ? "" : "cursor-zoom-in"}`}
                      >
                        {/* Footwear gets a horizontal flip when needsFlip was set
                            by the AI analysis, so every shoe reads as pointing
                            right — the same flip as its closet tile. */}
                        <span className={`block h-full w-full transition-opacity duration-300 ${loading[photo.side] ? "opacity-0" : ""}`}>
                          {photo.url && (
                            <img
                              ref={index === shownPhoto ? shownImage : undefined}
                              src={photo.url}
                              alt={photoWords(photo.side)}
                              draggable={false}
                              decoding="sync"
                              onLoad={dontWait}
                              // It's what's on show, while it is.
                              className={`h-full w-full object-contain ${viewingPhoto ? "opacity-0" : ""}`}
                              style={photo.side === "front" && item?.needsFlip ? { transform: "scaleX(-1)" } : undefined}
                            />
                          )}
                        </span>
                        {item && <EnhancingPhoto on={loading[photo.side]} category={item.category} subcategory={item.subcategory} />}
                      </button>
                    </FlyingPhoto>
                  </div>
                ))
              )}

              {photos.length > 1 && (
                <div className="absolute inset-x-0 bottom-0 z-10 flex justify-center gap-1 lg:bottom-[30px] lg:gap-[3px]">
                  {photos.map((photo, index) => (
                    <button
                      key={photo.side}
                      type="button"
                      onClick={() => setPhotoIndex(index)}
                      aria-label={`Show the ${photo.side} photo`}
                      aria-pressed={index === shownPhoto}
                      className="flex h-6 items-center px-1 lg:h-[24px] lg:px-[4px]"
                    >
                      <span
                        className={`block h-[3px] w-7 rounded-full transition-colors duration-200 lg:h-[4px] lg:w-[56px] ${
                          index === shownPhoto ? "bg-black dark:bg-white" : "bg-black/20 dark:bg-white/25"
                        }`}
                      />
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="min-w-0 lg:relative lg:h-[var(--card-height)]">
              {/* On a wide screen, everything about the piece at a glance, until
                  PIECE DETAILS takes its place. It scrolls on its own when it's
                  longer than the photo card (a fragrance's notes, say). */}
              <div
                ref={fadeWhenMoreBelow}
                className={`no-scrollbar fade-more hidden h-full overflow-y-auto ${detailsOpen ? "" : "lg:block"}`}
              >
                <div className="flex min-h-full flex-col pb-[2px] pt-[16px]">
                  {heading}
                  {item && fragrance ? (
                    // A fragrance's notes, performance and when to wear it, in
                    // place of the garment's chips and colours, none of which
                    // describe a scent.
                    <div>
                      {wideActions}
                      <div className="lg:mt-[30px]" />
                      <FragrancePanel
                        notes={item.fragranceNotes}
                        projection={item.projection}
                        longevity={item.longevity}
                        whenToApply={item.whenToApply}
                        analyzed={item.analyzedAt !== undefined}
                      />
                      {!item.analyzedAt && (
                        <button
                          onClick={() => handleAnalyze("fragrance")}
                          disabled={isAnalyzing}
                          className="mt-6 rounded-full bg-black px-5 py-2.5 text-[10px] tracking-[0.2em] text-white disabled:opacity-50 lg:rounded-[6px] lg:px-[18px] lg:py-[11px] lg:text-[12px] dark:bg-white dark:text-black"
                        >
                          {isAnalyzing ? "ANALYZING..." : "ANALYZE WITH AI"}
                        </button>
                      )}
                      {analyzeErrorAt("fragrance")}
                    </div>
                  ) : (
                    item && (
                      <>
                        {/* The silhouette, a phrase at a time: "wide, full
                            length" reads WIDE · FULL LENGTH. Until it's
                            analyzed, the button to do that. */}
                        {chips.length > 0 ? (
                          <div className="mt-[22px] flex flex-wrap gap-[12px]">
                            {chips.map((chip) => (
                              <span
                                key={chip}
                                className="rounded-[8px] border border-black/15 bg-black/[0.03] px-[22px] py-[10px] text-[12px] uppercase tracking-[0.12em] text-black/80 dark:border-white/15 dark:bg-white/[0.05] dark:text-white/85"
                              >
                                {chip}
                              </span>
                            ))}
                          </div>
                        ) : (
                          !item.analyzedAt && (
                            <>
                              <button
                                onClick={() => handleAnalyze("chips")}
                                disabled={isAnalyzing}
                                className="mt-5 self-start rounded-full bg-black px-5 py-2.5 text-[10px] tracking-[0.2em] text-white disabled:opacity-50 lg:mt-[22px] lg:rounded-[6px] lg:px-[18px] lg:py-[11px] lg:text-[12px] dark:bg-white dark:text-black"
                              >
                                {isAnalyzing ? "ANALYZING..." : "ANALYZE WITH AI"}
                              </button>
                              {analyzeErrorAt("chips")}
                            </>
                          )
                        )}

                        {/* The piece's colours in words, then
                            its material: Black · Leather. */}
                        {(displayColors.length > 0 || material) && (
                          <div className="as-typed hidden text-black/65 lg:mt-[16px] lg:flex lg:flex-wrap lg:items-center lg:gap-x-[18px] lg:gap-y-[8px] lg:text-[14px] dark:text-white/65">
                            {displayColors.map((color, index) => (
                              <span key={index} className="flex items-center gap-[9px]">
                                <span
                                  aria-hidden
                                  className="h-[20px] w-[20px] rounded-full border border-black/15 dark:border-white/25"
                                  style={{
                                    backgroundColor: index === 0 ? shadeHex(color.hex, item.colorShade) : color.hex,
                                  }}
                                />
                                {colorWords(color.name, index === 0 ? item.colorShade : undefined)}
                                {material && index === displayColors.length - 1 && ` · ${titleCase(material)}`}
                              </span>
                            ))}
                            {material && displayColors.length === 0 && <span>{titleCase(material)}</span>}
                          </div>
                        )}

                        {wideActions}

                        <hr className="mt-7 border-black/10 lg:mt-[30px] dark:border-white/10" />

                        {/* What to wear it with: the colours that suit it, then
                            the pieces in the closet in those colours, strongest
                            pairing first and one of each kind before any
                            seconds. VIEW ALL opens STYLING. */}
                        <section aria-labelledby="style-with" className="mt-6 lg:mt-[24px]">
                          <h2 id="style-with" className="text-[14px] font-medium tracking-[0.26em]">
                            STYLE WITH
                          </h2>
                          {pairColors.length > 0 ? (
                            <>
                              <p className="hidden text-black/50 lg:mt-[14px] lg:block lg:text-[12px] lg:tracking-[0.06em] dark:text-white/50">
                                Complementary colors
                              </p>
                              <div className="hidden lg:mt-[12px] lg:flex lg:flex-wrap lg:gap-[13px]">
                                {pairColors.map((color, index) => (
                                  <span
                                    key={index}
                                    title={color.tier ? `${color.name} · ${color.tier}` : color.name}
                                    className="block h-[34px] w-[34px] rounded-full border border-black/15 dark:border-white/15"
                                    style={{ backgroundColor: color.hex }}
                                  />
                                ))}
                              </div>
                              {allItems !== undefined && (
                                <>
                                  <div className="hidden lg:mt-[22px] lg:flex lg:items-baseline lg:justify-between">
                                    <p className="text-black/50 text-[12px] tracking-[0.06em] dark:text-white/50">FROM YOUR WARDROBE</p>
                                    <button
                                      type="button"
                                      onClick={viewAllPairs}
                                      className="text-[12px] tracking-[0.2em] text-black/50 transition-colors hover:text-black dark:text-white/50 dark:hover:text-white"
                                    >
                                      VIEW ALL ›
                                    </button>
                                  </div>
                                  {wardrobePairs.length > 0 ? (
                                    <div className="mt-4 grid grid-cols-4 gap-2.5 lg:mt-[12px] lg:gap-[15px]">
                                      {wardrobePairs.slice(0, 4).map((piece) => (
                                        <PieceTile key={piece._id} piece={piece} named flies={wide && !detailsOpen} from={herePath} />
                                      ))}
                                    </div>
                                  ) : (
                                    <p className={`mt-3 lg:mt-[10px] ${detailsNote}`}>
                                      Nothing in your closet in these colors yet.
                                    </p>
                                  )}
                                </>
                              )}
                            </>
                          ) : (
                            <p className={`mt-3 lg:mt-[14px] ${detailsNote}`}>
                              {item.analyzedAt ? "No colors to pair it with yet." : "Not analyzed yet."}
                            </p>
                          )}
                        </section>
                      </>
                    )
                  )}

                </div>
              </div>

              {/* PIECE DETAILS: a phone's page; in place of the column above on
                  a wide screen, where ‹ goes back to it. */}
              <section
                data-swipe={wide && detailsOpen ? "" : undefined}
                aria-label="Piece details"
                className={`${still ? "" : "piece-details-in"} flex flex-col lg:absolute lg:inset-0 ${detailsOpen ? "" : "lg:hidden"}`}
              >
                <div className="shrink-0 px-6 pt-2.5 lg:px-0 lg:pt-[16px]">{heading}</div>
                <div className="mt-3.5 flex shrink-0 items-center gap-[12px] px-5 lg:mt-[22px] lg:px-0">
                  <button
                    type="button"
                    onClick={hideDetails}
                    data-back
                    aria-label="Back to the piece"
                    className="hidden h-[46px] w-[46px] shrink-0 items-center justify-center rounded-full border border-black/15 text-black/70 transition-colors hover:text-black lg:flex dark:border-white/15 dark:text-white/70 dark:hover:text-white"
                  >
                    <ChevronIcon direction="left" className="h-5 w-5" />
                  </button>
                  <div role="tablist" aria-label="Piece details" className="relative flex flex-1 rounded-full border border-black/40 p-[2px] lg:p-1 dark:border-white/50">
                    {/* The pill behind the one that's open, which slides to the
                        next as the one in the bar along the bottom does. */}
                    <span aria-hidden className="pointer-events-none absolute inset-[2px] lg:inset-1">
                      <span
                        className="nav-slide block h-full w-1/3 rounded-full border border-black/40 bg-black/[0.08] dark:border-white/50 dark:bg-white/[0.17]"
                        style={{ transform: `translateX(${tabAt * 100}%)` }}
                      />
                    </span>
                    {DETAILS_TABS.map((tab) => (
                      <button
                        key={tab.key}
                        type="button"
                        role="tab"
                        id={`piece-tab-${tab.key}`}
                        aria-selected={tabShown === tab.key}
                        aria-controls="piece-tabpanel"
                        onClick={() => pickTab(tab.key)}
                        className="relative h-9 flex-1 rounded-full text-[10.5px] tracking-[0.11em] lg:h-[46px] lg:text-[12px]"
                      >
                        {tab.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div
                  key={tabShown}
                  ref={fadeWhenMoreBelow}
                  id="piece-tabpanel"
                  role="tabpanel"
                  aria-labelledby={`piece-tab-${tabShown}`}
                  className="no-scrollbar fade-more px-6 lg:min-h-0 lg:flex-1 lg:overflow-x-hidden lg:overflow-y-auto lg:px-0"
                >
                  <div className={`${enter} pt-[15px] lg:pt-[28px] lg:pb-[24px] ${inBuilder ? "pb-3" : "pb-[calc(2rem+env(safe-area-inset-bottom,0px))]"}`}>
                    {!item ? null : tabShown === "details" ? (
                      <DetailsTab
                        item={item}
                        fragrance={fragrance}
                        colors={displayColors}
                        pairs={allItems && wardrobePairs}
                        // Not the ones in the column beside these, on a wide
                        // screen: only one of each can.
                        flies={!wide || detailsOpen}
                        from={herePath}
                        onViewAll={viewAllPairs}
                        analyze={
                          item.analyzedAt === undefined && (
                            <div className="pt-5 [dl:empty+&]:pt-0">
                              <p className={detailsNote}>Not analyzed yet.</p>
                              <button
                                type="button"
                                onClick={() => handleAnalyze("details")}
                                disabled={isAnalyzing}
                                className="mt-4 rounded-full bg-black px-5 py-3 text-[11px] tracking-[0.2em] text-white disabled:opacity-50 dark:bg-white dark:text-black"
                              >
                                {isAnalyzing ? "ANALYZING..." : "ANALYZE WITH AI"}
                              </button>
                              {analyzeErrorAt("details")}
                            </div>
                          )
                        }
                      />
                    ) : tabShown === "styling" ? (
                      <StylingTab
                        item={item}
                        fragrance={fragrance}
                        pairs={allItems && wardrobePairs}
                        // Not the ones in the column beside these, on a wide
                        // screen: only one of each can.
                        flies={!wide || detailsOpen}
                        from={herePath}
                        all={allPairs}
                        onAll={setAllPairs}
                        onEdit={() => setEditingStyling(true)}
                      />
                    ) : (
                      <AnalyticsTab
                        item={item}
                        fragrance={fragrance}
                        analyze={
                          // Runs analysis (again), e.g. after the prompt changes.
                          <>
                            <WideButton round={!fragrance} onClick={() => handleAnalyze("analytics")} disabled={isAnalyzing}>
                              {item.analyzedAt
                                ? isAnalyzing
                                  ? "RE-ANALYZING..."
                                  : "RE-ANALYZE"
                                : isAnalyzing
                                  ? "ANALYZING..."
                                  : "ANALYZE WITH AI"}
                            </WideButton>
                            {analyzeErrorAt("analytics")}
                          </>
                        }
                      />
                    )}
                  </div>
                </div>
              </section>
            </div>
          </div>
          <div aria-hidden className="hidden lg:block lg:flex-[2]" />
        </div>
      </div>

      {viewingPhoto && viewable.length > 0 && (
        <PhotoViewer
          photos={viewable.map(({ side, url }) => ({ url, alt: photoWords(side), flip: side === "front" && item?.needsFlip === true }))}
          shown={allHere ? shownPhoto : 0}
          onShown={setPhotoIndex}
          from={() => shownImage.current}
          onClose={() => setViewingPhoto(false)}
        />
      )}

      {/* Along the foot of a phone's page, whichever tab's open. */}
      {inBuilder && (
        <div className="shrink-0 px-5 pt-2.5 pb-[max(1rem,calc(env(safe-area-inset-bottom,0px)+0.375rem))] lg:hidden">
          <Link
            href={`/outfits/new?with=${id}`}
            aria-label="BUILD OUTFIT WITH THIS PIECE"
            className="relative mx-auto flex h-[42px] w-full max-w-[520px] items-center justify-center rounded-full bg-black text-[12px] tracking-[0.16em] text-white transition-opacity hover:opacity-90 dark:bg-[#e9e8e3] dark:text-black"
          >
            BUILD OUTFIT
            <ChevronIcon direction="right" className="absolute right-5 h-[18px] w-[18px]" />
          </Link>
        </div>
      )}

      {/* Edit item overlay — a centered popup/modal (dimmed backdrop,
          click-outside-to-close, fade+scale entrance), and the same look as
          the closet's Add Item modal: a rounded card, small tracked labels
          over rounded fields, pills for the colours, a rounded ADDITIONAL
          DETAILS row, and SAVE and CANCEL as a pair along the bottom. Wider
          than Add Item, with the fields on the left and the photos on the
          right, since there's more of it. Clicking the dimmed backdrop
          closes it; clicking inside the card does not (the stopPropagation
          on the form). Still always mounted (rather than conditionally
          rendered) so it can fade/scale in and out instead of just popping. */}
      <div
        aria-hidden={!showEditForm}
        inert={!showEditForm}
        onClick={() => setShowEditForm(false)}
        className={`fixed inset-0 z-40 flex items-center justify-center bg-black/30 px-4 py-[max(1rem,env(safe-area-inset-top,0px))] transition-opacity duration-200 ${
          showEditForm ? "opacity-100" : "pointer-events-none opacity-0"
        }`}
      >
        <form
          onSubmit={handleSaveEdit}
          onClick={(e) => e.stopPropagation()}
          role="dialog"
          aria-modal="true"
          aria-labelledby="edit-item-title"
          className={`flex max-h-full w-[860px] max-w-full flex-col overflow-hidden rounded-2xl bg-white text-black shadow-lg transition-all duration-200 ease-out dark:bg-neutral-900 dark:text-white ${
            showEditForm ? "scale-100 opacity-100" : "scale-95 opacity-0"
          }`}
        >
          {/* Everything but SAVE and CANCEL, which stay along the bottom as
              this scrolls. */}
          <div ref={fadeWhenMoreBelow} className="fade-more min-h-0 overflow-y-auto overscroll-contain px-5 pt-5 pb-6 sm:px-8 sm:pt-8">
          <div className="flex flex-col gap-6">
          <h2 id="edit-item-title" className="text-xs tracking-widest">
            EDIT ITEM
          </h2>

          <div className="grid grid-cols-1 gap-6 text-[10px] tracking-widest text-black/60 md:grid-cols-2 md:gap-8 dark:text-white/60">
            <div className="flex flex-col gap-4">
              <div className="grid grid-cols-2 gap-3">
                <label className="flex min-w-0 flex-col gap-1.5">
                  CATEGORY
                  <select
                    value={editCategory}
                    onChange={(e) => {
                      const nextCategory = e.target.value as Category
                      setEditCategory(nextCategory)
                      setEditSubcategory(subcategoryOptions[nextCategory][0])
                    }}
                    className={editField}
                  >
                    {categories.map((category) => (
                      <option key={category} value={category}>
                        {categoryDisplayName(category)}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="flex min-w-0 flex-col gap-1.5">
                  TYPE
                  <select value={editSubcategory} onChange={(e) => setEditSubcategory(e.target.value)} className={editField}>
                    {subcategoryOptions[editCategory].map((subcategory) => (
                      <option key={subcategory} value={subcategory}>
                        {subcategory}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <label className="flex flex-col gap-1.5">
                NAME
                <input
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  placeholder="Grey Adidas Shirt"
                  className={editField}
                />
              </label>

              {/* Shown under the name and on PIECE DETAILS. Analysis fills
                  the brand in for footwear, hats and fragrances, and redoes
                  it when they're analyzed again; on anything else, what's
                  typed here stays. */}
              <div className="grid grid-cols-2 gap-3">
                <label className="flex min-w-0 flex-col gap-1.5">
                  BRAND
                  <input
                    value={editBrand}
                    onChange={(e) => setEditBrand(e.target.value)}
                    placeholder="Nike"
                    className={editField}
                  />
                </label>
                <label className="flex min-w-0 flex-col gap-1.5">
                  SIZE
                  <input
                    value={editSize}
                    onChange={(e) => setEditSize(e.target.value)}
                    placeholder="M"
                    className={editField}
                  />
                </label>
              </div>

              {/* COLOR(S) and TONE are hidden for fragrances. A perfume's
                  "color" is the bottle's, which says nothing about the scent
                  and isn't what the fragrance panel shows anyway.

                  The VALUES are still submitted unchanged on save: the state
                  stays prefilled from the item, and updateItem patches
                  `colors`/`colorShade` unconditionally, so sending undefined
                  here would clear them — and the grid tile still uses an
                  item's colors to render its silhouette. Hiding the control
                  is not the same as dropping the data.

                  A group rather than a label: a label holding buttons would
                  press the first of them (-) when its own text is clicked. */}
              {!isFragrance(editCategory, editSubcategory) && (
                <>
                  {/* A list that scrolls, each colour beside its name. Tapped
                      in order, most prominent first: each picked one shows
                      its place, and the picked ones show in that order
                      beside COLOR(S), with CLEAR to start again. */}
                  <div role="group" aria-labelledby="edit-colors" className="flex flex-col gap-1.5">
                    <div className="flex min-h-5 items-center justify-between gap-3">
                      <span id="edit-colors">COLOR(S)</span>
                      {editColors.length > 0 && (
                        <span className="flex items-center gap-2.5">
                          <span aria-hidden className="flex -space-x-1">
                            {editColors.map((color) => (
                              <span
                                key={color.name}
                                className="h-3.5 w-3.5 rounded-full border border-black/15 ring-2 ring-white dark:border-white/20 dark:ring-neutral-900"
                                style={{ backgroundColor: color.hex }}
                              />
                            ))}
                          </span>
                          <button
                            type="button"
                            onClick={() => setEditColors([])}
                            className="text-black/45 transition-colors hover:text-black dark:text-white/45 dark:hover:text-white"
                          >
                            CLEAR
                          </button>
                        </span>
                      )}
                    </div>
                    {/* The border outside the fade, so it stays whole. */}
                    <div className="overflow-hidden rounded-lg border border-black/10 dark:border-white/10">
                    <div ref={fadeWhenMoreBelow} className="fade-more max-h-[204px] overflow-y-auto overscroll-contain">
                      <ul className="flex flex-col py-1">
                        {editColorOptions.map((color) => {
                          const selectedIndex = editColors.findIndex((c) => c.name === color.name)
                          const isSelected = selectedIndex !== -1
                          return (
                            <li key={color.name}>
                              <button
                                type="button"
                                onClick={() => toggleEditColor(color)}
                                aria-pressed={isSelected}
                                className={`flex h-9 w-full items-center gap-3 px-3 text-left transition-colors duration-150 ${
                                  isSelected
                                    ? "bg-black/[0.05] text-black dark:bg-white/[0.08] dark:text-white"
                                    : "text-black/60 hover:bg-black/[0.03] hover:text-black dark:text-white/60 dark:hover:bg-white/[0.04] dark:hover:text-white"
                                }`}
                              >
                                <span
                                  aria-hidden
                                  className="h-5 w-5 shrink-0 rounded-full border border-black/15 dark:border-white/20"
                                  style={{ backgroundColor: color.hex }}
                                />
                                <span className="min-w-0 flex-1 truncate">{color.name}</span>
                                {isSelected && (
                                  <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-black px-1.5 tracking-normal text-white dark:bg-neutral-200 dark:text-black">
                                    {selectedIndex + 1}
                                  </span>
                                )}
                              </button>
                            </li>
                          )
                        })}
                      </ul>
                    </div>
                    </div>
                  </div>

                  <label className="flex flex-col gap-1.5">
                    TONE (PRIMARY)
                    <select value={editColorShade} onChange={(e) => setEditColorShade(e.target.value)} className={editField}>
                      <option value="">-</option>
                      <option value="LIGHT">LIGHT</option>
                      <option value="DARK">DARK</option>
                    </select>
                  </label>
                </>
              )}

              {/* Manual flip override — only makes sense for footwear, so
                  it's gated on editCategory here rather than always shown.
                  Toggling it immediately mirrors the FRONT preview (see the
                  style prop on that image) so you can see the result before
                  saving, same as how the flip actually renders on the grid
                  tile and this page's own display image once saved. */}
              {editCategory === "SHOES" && (
                <EditSwitch label="FLIP IMAGE (FACE RIGHT)" checked={editNeedsFlip} onChange={setEditNeedsFlip} />
              )}

              {/* Hand-written note pyramid — fragrances only. A note pyramid
                  is a factual claim about a specific product that the AI can
                  get wrong, or now honestly decline to guess at (see
                  FRAGRANCE_GUIDANCE in convex/analyze.ts), so there has to be
                  a way to just type the right answer. Comma-separated to stay
                  a plain text field rather than a tag editor, matching how
                  every other field in this form works.

                  Worth knowing: a re-analysis DOES overwrite what you type
                  here, unlike NAME, which analysis leaves alone once set. */}
              {isFragrance(editCategory, editSubcategory) && (
                <div className="flex flex-col gap-4">
                  {([
                    ["TOP NOTES", editNotesTop, setEditNotesTop, "bergamot, lemon, cardamom"],
                    ["MIDDLE NOTES", editNotesMiddle, setEditNotesMiddle, "sage, juniper, geranium"],
                    ["BASE NOTES", editNotesBase, setEditNotesBase, "amberwood, tonka, vetiver"],
                  ] as const).map(([label, value, setValue, placeholder]) => (
                    <label key={label} className="flex flex-col gap-1.5">
                      {label}
                      <input
                        type="text"
                        value={value}
                        onChange={(e) => setValue(e.target.value)}
                        placeholder={placeholder}
                        className={editField}
                      />
                    </label>
                  ))}
                  <HelpNote id="scentNotes">Separate them with commas. Leave all three empty to clear them.</HelpNote>
                </div>
              )}
            </div>

            <div className="flex flex-col gap-4">
              {/* The photos, each a rounded tile you tap to change, as the
                  Add Item modal's photo rows say. */}
              <div className="grid grid-cols-2 gap-3">
                {(
                  [
                    {
                      side: "front",
                      title: "FRONT PHOTO",
                      saved: item?.frontImageUrl ?? null,
                      original: item?.frontOriginalImageUrl ?? null,
                      enhanced: item?.frontEnhancedImageUrl ?? null,
                      picked: editFrontPreviewUrl,
                      chosen: editFrontImageFile !== null,
                      choose: setEditFrontImageFile,
                    },
                    {
                      side: "back",
                      title: "BACK PHOTO",
                      saved: item?.backImageUrl ?? null,
                      original: item?.backOriginalImageUrl ?? null,
                      enhanced: item?.backEnhancedImageUrl ?? null,
                      picked: editBackPreviewUrl,
                      chosen: editBackImageFile !== null,
                      choose: setEditBackImageFile,
                    },
                  ] as const
                ).map((photo, at) => {
                  // By the switch, though nothing's changed till SAVE: the
                  // other one's here to be faded to as soon as the menu's open.
                  const shows = shownInMenu(editPhotos[at], editEnhanced)
                  const making = !photo.chosen && (shows === "MAKING" || enhancing[photo.side].bare)
                  const { saved, original, enhanced } = photo
                  const preview = photo.picked ?? (shows === "ORIGINAL" ? original : shows === "ENHANCED" ? enhanced : null) ?? saved
                  const other = showEditForm && !photo.picked && original && enhanced ? (preview === enhanced ? original : enhanced) : null
                  return (
                    <div key={photo.side} className="flex min-w-0 flex-col gap-1.5">
                      <span>{photo.title}</span>
                      <label className="group block cursor-pointer overflow-hidden rounded-xl border border-black/10 transition-colors hover:border-black/30 has-[input:focus-visible]:border-black dark:border-white/10 dark:hover:border-white/30 dark:has-[input:focus-visible]:border-white">
                        {preview || making ? (
                          <span className="relative block bg-neutral-50 dark:bg-neutral-800">
                            {!preview && <span className="block aspect-square w-full" />}
                            {/* In one order whichever's showing, so that they
                                fade rather than trade places. */}
                            {(other ? [original!, enhanced!] : preview ? [preview] : []).map((url, layer) => (
                              <img
                                key={url}
                                src={url}
                                alt={url === preview ? `${photo.chosen ? "New" : "Current"} ${photo.side} photo` : ""}
                                aria-hidden={url === preview ? undefined : true}
                                className={`aspect-square w-full object-contain transition-opacity duration-300 ${layer > 0 ? "absolute inset-0" : ""} ${
                                  url !== preview || making ? "opacity-0" : ""
                                }`}
                                style={
                                  photo.side === "front" && editCategory === "SHOES" && editNeedsFlip
                                    ? { transform: "scaleX(-1)" }
                                    : undefined
                                }
                              />
                            ))}
                            {item && (
                              <EnhancingPhoto
                                on={making}
                                category={item.category}
                                subcategory={item.subcategory}
                              />
                            )}
                          </span>
                        ) : (
                          <span className="flex aspect-square w-full items-center justify-center bg-neutral-50 text-black/25 dark:bg-neutral-800 dark:text-white/25">
                            <svg
                              xmlns="http://www.w3.org/2000/svg"
                              viewBox="0 0 24 24"
                              fill="none"
                              stroke="currentColor"
                              strokeWidth="1.5"
                              strokeLinecap="round"
                              strokeLinejoin="round"
                              className="h-6 w-6"
                              aria-hidden
                            >
                              <path d="M3 8.5A1.5 1.5 0 014.5 7h2.3l1.4-2h7.6l1.4 2h2.3A1.5 1.5 0 0121 8.5v9a1.5 1.5 0 01-1.5 1.5h-15A1.5 1.5 0 013 17.5z" />
                              <circle cx="12" cy="13" r="3.5" />
                            </svg>
                          </span>
                        )}
                        <span className="block border-t border-black/10 px-3 py-2 text-black/45 transition-colors group-hover:text-black dark:border-white/10 dark:text-white/45 dark:group-hover:text-white">
                          {photo.chosen ? "NEW · TAP TO CHANGE" : preview || making ? "TAP TO CHANGE" : photo.side === "back" ? "OPTIONAL · TAP TO ADD" : "TAP TO ADD"}
                        </span>
                        <input
                          type="file"
                          accept="image/*"
                          onChange={(e) => photo.choose(e.target.files?.[0] ?? null)}
                          className="sr-only"
                        />
                      </label>
                    </div>
                  )
                })}
              </div>

              {/* Which photo goes first, on the closet tile and on this page:
                  only once there's a back photo, saved or just chosen. */}
              {(item?.backImageUrl || editBackImageFile || enhancing.back.bare) && (
                <div className="flex items-center justify-between gap-3">
                  <span id="first-photo-label">FIRST PHOTO</span>
                  <div role="radiogroup" aria-labelledby="first-photo-label" className="flex gap-1.5">
                    {([
                      ["FRONT", false],
                      ["BACK", true],
                    ] as const).map(([label, back]) => (
                      <button
                        key={label}
                        type="button"
                        role="radio"
                        aria-checked={editBackFirst === back}
                        onClick={() => setEditBackFirst(back)}
                        className={`rounded-full border px-3 py-1 transition-colors duration-150 ${
                          editBackFirst === back ? editPillOn : editPillOff
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Which of its photos the piece has, the AI clean-ups or the plain
                  ones, from SAVE on. Turned on again, the ones from before are
                  back, unless they're to be made anew. */}
              {editPhotos.some((photo) => photo.chosen || (photo.saved && (ENHANCE_ENABLED || photo.version !== null))) && (
                <div className="flex flex-col gap-2">
                  <EditSwitch label="ENHANCED PHOTOS" checked={editEnhanced.on} onChange={(on) => void setEnhanced(on)} />
                  <div className={`grid transition-[grid-template-rows] duration-300 ease-out ${redoOffered ? "grid-rows-[1fr]" : "grid-rows-[0fr]"}`}>
                    <div inert={!redoOffered} className="overflow-hidden">
                      <Check label="REDO ENHANCEMENT" checked={editEnhanced.redo} onChange={(redo) => void setEnhanced(true, redo)} />
                    </div>
                  </div>
                  <EnhancesLeft on={showEditForm && Object.values(enhancePlan(editPhotos, editEnhanced)).includes("ENHANCE")} />
                </div>
              )}

              {/* The Add Item modal's ADDITIONAL DETAILS row, folding open
                  in place. MATERIAL and SILHOUETTE are hints for the AI's
                  garment reading — "cotton", "oversized". Neither applies to
                  a scent, and the fragrance panel replaces both rows, so
                  they'd only be dead inputs there. PRICE stays, since a
                  bottle has a price like anything else. Same
                  prefilled-and-resubmitted behaviour as COLOR(S) above. */}
              <details className="group/info rounded-xl border border-black/10 transition-colors open:border-black/20 dark:border-white/10 dark:open:border-white/20">
                <summary className="flex cursor-pointer list-none items-center gap-4 rounded-xl p-4 [&::-webkit-details-marker]:hidden">
                  <span className="min-w-0 flex-1">
                    <span className="block text-xs text-black dark:text-white">ADDITIONAL DETAILS</span>
                    <span className="mt-1 block truncate text-black/40 dark:text-white/40">
                      {(isFragrance(editCategory, editSubcategory)
                        ? [editItemValue]
                        : [editMaterialHint, editSilhouetteHint, editItemValue]
                      )
                        .map((value) => value.trim())
                        .filter(Boolean)
                        .join(" · ")
                        .toUpperCase() ||
                        (isFragrance(editCategory, editSubcategory) ? "PRICE" : "MATERIAL, SILHOUETTE AND PRICE")}
                    </span>
                  </span>
                  <svg
                    xmlns="http://www.w3.org/2000/svg"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    className="h-4 w-4 shrink-0 text-black/30 transition-transform duration-200 group-open/info:rotate-90 dark:text-white/30"
                    aria-hidden
                  >
                    <path d="M9 6l6 6-6 6" />
                  </svg>
                </summary>
                <div className="flex flex-col gap-4 border-t border-black/10 p-4 dark:border-white/10">
                  {!isFragrance(editCategory, editSubcategory) && (
                    <div className="grid grid-cols-2 gap-3">
                      <label className="flex min-w-0 flex-col gap-1.5">
                        MATERIAL
                        <input
                          value={editMaterialHint}
                          onChange={(e) => setEditMaterialHint(e.target.value)}
                          placeholder="Cotton, denim"
                          className={editField}
                        />
                      </label>
                      <label className="flex min-w-0 flex-col gap-1.5">
                        SILHOUETTE
                        <input
                          value={editSilhouetteHint}
                          onChange={(e) => setEditSilhouetteHint(e.target.value)}
                          placeholder="Oversized, slim"
                          className={editField}
                        />
                      </label>
                    </div>
                  )}

                  <div className="flex flex-col gap-1.5">
                    <span className="flex items-center justify-between gap-3">
                      <label htmlFor={`price-${id}`}>PRICE</label>
                      <PriceInfo />
                    </span>
                    <input
                      id={`price-${id}`}
                      value={editItemValue}
                      onChange={(e) => setEditItemValue(typedPrice(e.target.value))}
                      onBlur={() => setEditItemValue(priceText(editItemValue))}
                      placeholder="$67"
                      className={editField}
                    />
                  </div>
                </div>
              </details>
            </div>
          </div>
          </div>
          </div>

          <div className="flex shrink-0 gap-3 px-5 pb-5 sm:px-8 sm:pb-8">
            <button
              type="submit"
              disabled={isSavingEdit}
              className="flex-1 rounded-lg bg-black py-2 text-xs tracking-widest text-white disabled:opacity-50 dark:bg-neutral-200 dark:text-black"
            >
              {isSavingEdit ? "SAVING..." : "SAVE"}
            </button>
            <button
              type="button"
              onClick={() => setShowEditForm(false)}
              className="flex-1 rounded-lg border border-black/10 py-2 text-xs tracking-widest dark:border-white/10"
            >
              CANCEL
            </button>
          </div>
        </form>
      </div>

      {showDeleteConfirm && item && (
        <DeletePopup
          what="PIECE"
          name={item.name ?? item.code}
          example={item.example === true}
          deleting={isDeleting}
          onDelete={handleDelete}
          onCancel={() => setShowDeleteConfirm(false)}
        />
      )}
      {sharing && item && (
        <PieceShareDialog
          id={item._id}
          title={item.name ?? item.code}
          token={item.shareToken}
          price={item.itemValue}
          sharePrice={item.sharePrice === true}
          onClose={() => setSharing(false)}
        />
      )}
      {showOptions && item && (
        <PieceOptions
          name={item.name ?? item.code}
          shared={item.shareToken !== undefined}
          onShare={() => setSharing(true)}
          onEdit={openEditForm}
          onDelete={() => setShowDeleteConfirm(true)}
          onClose={() => setShowOptions(false)}
        />
      )}
      {editingStyling && item && <EditStyling id={item._id} now={item.whenToApply} onClose={() => setEditingStyling(false)} />}
      {/* This page's small tutorial (components/Tips.tsx), out of the way of
          the edit menu. */}
      {open && !showEditForm && !askedToEdit && <Tips page="piece" />}
    </main>
  )
}

export default function ItemDetailPage() {
  return (
    <Suspense fallback={null}>
      <ItemDetailPages />
    </Suspense>
  )
}