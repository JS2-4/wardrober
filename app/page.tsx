"use client"

import { Suspense, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react"
import { useRouter, useSearchParams } from "next/navigation"
import Link from "next/link"
import { ConvexError } from "convex/values"
import { DeletePopup } from "@/components/DeletePopup"
import { PieceOptions } from "./item/[id]/PieceOptions"
import { PieceShareDialog } from "./item/[id]/PieceShareDialog"
import { problemText } from "@/components/problemText"
import { useDeviceMutation, useDeviceQuery } from "@/contexts/device"
import { useAiAction, useAskForAi } from "@/components/AiPermission"
import { useTypeHeadings } from "@/contexts/typeHeadings"
import { api } from "@/convex/_generated/api"
import { MenuPanel } from "@/components/MenuPanel"
import { HeaderActionButton, PlusIcon } from "@/components/HeaderActionButton"
import { NotificationBell } from "@/components/NotificationBell"
import { clearsPhoneNav, PhoneNav } from "@/components/PhoneNav"
import { CameraIcon, ChartIcon, CheckIcon, ChevronDownIcon, ChevronRightIcon, CloseIcon, PencilIcon } from "@/components/icons"
import { usePendingUploads } from "./PendingUploadsContext"
import { ENHANCE_ENABLED, processPhoto, smallJpeg } from "./photoPipeline"
import { EnhancesLeft } from "@/components/EnhancesLeft"
import { useObjectUrl } from "./useObjectUrl"
import { type Category, categories, categoryPrefix, categoryDisplayName, subcategoryOptions, pickerIcon, getImageScale } from "./closetCatalog"
import { ClosetTile, editPieceHref, LoadingTile, TypeHeading } from "./closetTiles"
import { sortOptions, useSortMode, typeRank, byRank, colorSortRank, lighterFirst } from "./closetSort"
import { priceText, typedPrice } from "./price"
import { addSheetClass, detailField, Optional, PhotoTile, SheetGrabber, SwitchRow, useSheetDrag } from "./addItemParts"
import { Tips, useTips } from "@/components/Tips"
import { FirstPhotoTutorial } from "./FirstPhotoTutorial"
import { hasOwnPiece } from "./firstPiece"
import { firstLook, suggestedCategory } from "./firstLook"
import { FirstLookLine } from "./FirstLookLine"
import { backToPosting } from "./profile/postAsked"
import { useSmallCopies } from "./smallPhotos"
import { storedSetting, useHydrated } from "@/contexts/storedSetting"
import { edgeFade } from "@/components/EdgeFade"
import { showTab, SwipeTabs } from "@/components/SwipeTabs"
import { SkeletonPage, SkeletonTile } from "@/components/Skeleton"
import { useAsLeft } from "@/components/asLeft"
import { dontWait, FlyingPhoto } from "@/components/FlyingPhoto"
import { pageOf } from "./address"

// Whether this browser has been given the example pieces yet (see the
// effect in HomePageContent), so it only happens once, on a new device.
const useExamplesGiven = storedSetting<boolean>("examplesGiven", false, (stored) => stored === "true")

// Photo processing — background removal, the free colour clean-up, framing,
// and the optional AI clean-up behind ENHANCE PHOTOS — lives in
// app/photoPipeline.ts, shared with the item page's edit menu.

// "1 piece", "12 pieces".
function countOf(count: number, noun: string): string {
  return `${count} ${noun}${count === 1 ? "" : "s"}`
}

type ReturnHint = {
  id: string
  code: string
  name: string | null
  category: Category
  img: string | null
}

function HomePageContent() {
  const searchParams = useSearchParams()
  const router = useRouter()
  const categoryParam = searchParams.get("category") as Category | null
  const backParam = searchParams.get("back")

  let returnHint: ReturnHint | null = null
  if (backParam) {
    try {
      const parsed = JSON.parse(backParam)
      if (parsed && typeof parsed === "object" && parsed.id && parsed.img) {
        returnHint = parsed as ReturnHint
      }
    } catch {
      // Malformed or missing hint — just skip the placeholder tile below.
    }
  }

  const [activeCategory, setActiveCategory] = useAsLeft<Category>(
    "closet tab",
    categories[0],
    categoryParam && categories.includes(categoryParam) ? categoryParam : undefined
  )
  // Whether that tab was tapped, since the last piece was added, rather than
  // only being where the closet opened: ADD ITEM goes by a tapped one.
  const [tabTapped, setTabTapped] = useState(false)
  // Opened as /?add=1 (ADD PIECES on the empty outfits page), the Add Item
  // form starts open.
  const [showAddForm, setShowAddForm] = useState(() => searchParams.get("add") === "1")
  // Opened from NEW POST, for a piece to post (app/profile/postAsked.ts):
  // it's back there once the piece is on its way, or if the form's closed.
  const [backToPost] = useState(() => backToPosting(searchParams, "CLOTHES"))
  const [newItemName, setNewItemName] = useState("")
  // The Add Item form's category and type: the pill at the top of the modal.
  const [newItemCategory, setNewItemCategory] = useState<Category>(categories[0])
  const [newItemSubcategory, setNewItemSubcategory] = useState<string>(subcategoryOptions[categories[0]][0])
  // Whether that's what a new closet needs next (./firstLook.ts) and nobody's
  // changed it: the pill says it's only a suggestion.
  const [categorySuggested, setCategorySuggested] = useState(false)
  // Remembers the last TYPE (subcategory) actually used in a submitted add
  // per category — e.g. once you've added a SHORTS item, opening the Add
  // Item form for PANTS again defaults TYPE to SHORTS instead of resetting
  // to LONG PANTS (that category's first option) every time. Updated in
  // saveItem right as a submission starts; read by openAddForm and
  // chooseAddCategory, both of which otherwise reset TYPE to the first one.
  const [lastSubcategoryByCategory, setLastSubcategoryByCategory] = useState<
    Partial<Record<Category, string>>
  >({})
  const [frontImageFile, setFrontImageFile] = useState<File | null>(null)
  const [backImageFile, setBackImageFile] = useState<File | null>(null)
  const [materialHint, setMaterialHint] = useState("")
  const [silhouetteHint, setSilhouetteHint] = useState("")
  const [itemValue, setItemValue] = useState("")
  // Previews of the photos picked, before they're uploaded.
  const frontPreviewUrl = useObjectUrl(frontImageFile)
  const backPreviewUrl = useObjectUrl(backImageFile)
  // The Add Item modal's category/type picker (the pill in its header) and
  // its ADDITIONAL DETAILS section, each folded away until asked for.
  const [addPickerOpen, setAddPickerOpen] = useState(false)
  const [addDetailsOpen, setAddDetailsOpen] = useState(false)
  // AI's look at the front photo, checking the category picked for it (see
  // startCategoryCheck). `guess` is undefined while it looks, null when it
  // couldn't say. `switchedFrom` is what the pill said before AI switched it
  // to what it saw; `answered` once the alert saying so has had OK or
  // REVERT, and a photo is only switched once.
  const [categoryCheck, setCategoryCheck] = useState<{
    file: File
    guess: { category: Category; subcategory: string } | null | undefined
    switchedFrom?: { category: Category; subcategory: string }
    answered: boolean
  } | null>(null)
  const categoryCheckRun = useRef<Promise<{ category: Category; subcategory: string } | null> | null>(null)
  // What the form says now, for the check when it comes back: the photo it's
  // still for, and the pill it may switch.
  const addFormNow = useRef<{ file: File | null; category: Category; subcategory: string }>({
    file: null,
    category: "SHIRTS",
    subcategory: "",
  })
  // ADD ITEM was pressed while the check still had to finish (the button
  // says CHECKING…), or while its alert was open; OK or REVERT then saves.
  const [checkingBeforeSave, setCheckingBeforeSave] = useState(false)
  const [saveAfterAnswer, setSaveAfterAnswer] = useState(false)
  // IS THIS ...? for a fragrance saved without a name (see continueSave):
  // what AI read off the bottle (null when it couldn't tell), the version
  // picked from those that share its bottle, and whether the dialog is
  // asking for the name to be typed instead.
  const [fragranceQuestion, setFragranceQuestion] = useState<{
    guess: { name: string; versions: string[]; likely: string | null } | null
    chosen: string | null
    typing: boolean
    typed: string
    category: Category
    subcategory: string
  } | null>(null)
  // Hidden file inputs behind the modal's photo rows.
  const frontPhotoInput = useRef<HTMLInputElement>(null)
  const backPhotoInput = useRef<HTMLInputElement>(null)
  // The AI clean-up for this upload's photos (see app/photoPipeline.ts): a
  // product-photo redraw via Cloudflare's free tier, on top of the cut-out.
  // On by default, and harmless when it can't run — not set up, or the day's
  // free allowance used — because the piece just keeps its plain cut-out.
  const [enhancePhotos, setEnhancePhotos] = useState(true)
  const [isSubmitting, setIsSubmitting] = useState(false)
  // Lives in PendingUploadsContext (provided from layout.tsx), not as local
  // state here — see that file's comment for why: local state would get
  // wiped every time this component unmounts, which happens on every
  // client-side navigation away from this page.
  const { pendingUploads, addPendingUpload, removePendingUpload, markRevealed, attachItemId } = usePendingUploads()
  // Bumped every time an add-item submission closes the modal, so the grid's
  // key changes and it remounts (replaying the fade-in-up stagger) even if
  // the active category didn't change — that's what gives the "refresh" feel.
  const [gridRefreshKey, setGridRefreshKey] = useState(0)
  // Toggled by the trash-can button in the header. While true, hovering an
  // individual tile covers it with an overlay and shows the delete icon;
  // while false, tiles never show the overlay no matter what.
  // Delete mode used to live here: a trash toggle in the header that armed a
  // hover overlay on every tile. It's gone, along with that overlay — each
  // tile's ••• menu already has DELETE, and two routes to the same
  // destructive action is one more than anyone needs.
  // No "+" tile in the grid: the header's ADD ITEM adds a piece.
  // Toggled by the filter (funnel) button in the header. Controls whether
  // the subcategory row below the category nav is shown. The row is always
  // mounted now (see the grid-rows wrapper below) so it can animate open
  // and closed instead of just popping in and out.
  const [showSubcategoryMenu, setShowSubcategoryMenu] = useAsLeft("closet types", false)
  // The subcategory currently filtering the grid, or null when no filter is
  // applied. There's no separate "ALL" option — clicking the already-active
  // subcategory again clears this back to null.
  const [subcategoryFilter, setActiveSubcategoryFilter] = useAsLeft<string | null>("closet type", null)
  // The one a tab that's being swiped away from was filtered by: it's still
  // on its way out.
  const [leftType, setLeftType] = useState<string | null>(null)
  // Gone back to from a piece that's been moved to another tab, it's on that
  // one, where the last one's types aren't.
  const activeSubcategoryFilter =
    subcategoryFilter !== null && subcategoryOptions[activeCategory].includes(subcategoryFilter) ? subcategoryFilter : null
  // Search-by-name box at the right end of the subcategory row. Expanded
  // state is purely visual — the typed query keeps filtering the grid even
  // while the box is collapsed.
  const [showSearchInput, setShowSearchInput] = useAsLeft("closet search", false)
  const [searchQuery, setSearchQuery] = useAsLeft("closet search for", "")
  const searchContainerRef = useRef<HTMLDivElement>(null)
  const searchInputRef = useRef<HTMLInputElement>(null)
  // A phone has no room for the box to grow beside the types, so it opens
  // its own full-width box on a line below them instead.
  const phoneSearchRef = useRef<HTMLDivElement>(null)
  const phoneSearchInputRef = useRef<HTMLInputElement>(null)
  // SORT BY button + dropdown. Lives in the header next to the menu button
  // (see the JSX below) rather than inside the collapsible subcategory row —
  // that row uses overflow-hidden for its open/close animation, which was
  // clipping the dropdown before it could fully show. RECENTLY ADDED until
  // it's sorted another way, which this browser remembers (useSortMode).
  const [sortMode, setSortMode] = useSortMode()
  const [showSortMenu, setShowSortMenu] = useState(false)
  // SETTINGS → GROUP BY TYPE: the grid grouped by type, a heading over each,
  // however it's sorted.
  const [typeHeadings] = useTypeHeadings()

  // Coming back to the closet from a piece's page (?category=…) opens that
  // piece's tab. Adjusted while rendering, when the address changes, rather
  // than in an effect after it.
  const [seenCategoryParam, setSeenCategoryParam] = useState(categoryParam)
  if (categoryParam !== seenCategoryParam) {
    setSeenCategoryParam(categoryParam)
    if (categoryParam && categories.includes(categoryParam)) setActiveCategory(categoryParam)
  }

  // A form opened by /?add=1 takes the 1 off the address, so a reload
  // doesn't open it again.
  useEffect(() => {
    if (searchParams.get("add") !== "1") return
    const address = new URL(window.location.href)
    address.searchParams.delete("add")
    address.searchParams.delete("post")
    window.history.replaceState(null, "", address)
  }, [searchParams])

  // Lets ESC close whichever overlay is on top: the Add Item modal's type
  // picker first, then the modal itself, then the SORT BY dropdown. (The
  // SWITCHED TO alert handles ESC itself, as an OK.)
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key !== "Escape" || e.defaultPrevented) return
      if (showAddForm && addPickerOpen) {
        setAddPickerOpen(false)
      } else if (showAddForm) {
        setShowAddForm(false)
        setAddDetailsOpen(false)
        if (backToPost) router.push(backToPost())
      } else if (showSortMenu) {
        setShowSortMenu(false)
      }
    }
    document.addEventListener("keydown", handleKeyDown)
    return () => document.removeEventListener("keydown", handleKeyDown)
  }, [showAddForm, showSortMenu, addPickerOpen, backToPost, router])

  // Focuses the search input the moment it expands, so pressing the search
  // icon lands you straight into typing.
  // Whichever box this screen shows: the hidden one has no offsetParent.
  // Not when the page is gone back to with it open already.
  const searchWasOpen = useRef(showSearchInput)
  useEffect(() => {
    const opened = showSearchInput && !searchWasOpen.current
    searchWasOpen.current = showSearchInput
    if (opened) {
      const shown = [phoneSearchInputRef.current, searchInputRef.current].find((input) => input?.offsetParent)
      shown?.focus()
    }
  }, [showSearchInput])

  // Collapses the search box when you click anywhere outside it, but only
  // if nothing's typed — if there's an active query, clicking away leaves
  // it open (and still filtering) rather than hiding it.
  useEffect(() => {
    if (!showSearchInput) return
    function handleClickOutside(e: MouseEvent) {
      if (searchQuery !== "") return
      const target = e.target as Node
      if (searchContainerRef.current?.contains(target) || phoneSearchRef.current?.contains(target)) return
      setShowSearchInput(false)
    }
    document.addEventListener("mousedown", handleClickOutside)
    return () => document.removeEventListener("mousedown", handleClickOutside)
  }, [showSearchInput, searchQuery, setShowSearchInput])

  // On a wide screen the TYPE row's options sit centred under the category
  // tabs. The tabs aren't in the middle of the page: they're centred in the
  // room the header's controls leave either side of them, which are different
  // widths. So where they are is measured, and measured again whenever
  // anything it depends on changes size (the window, the tabs, the controls
  // either side, which the FONT setting changes, the options themselves).
  // The options keep clear of the search box at the row's end (it grows to
  // the left as it opens), and where there isn't room for that they're back
  // in the row's flow, starting at the left and scrolling sideways, as on a
  // phone, where they start at the left like the tabs above them.
  const tabsRef = useRef<HTMLElement>(null)
  const typeRowRef = useRef<HTMLElement>(null)
  // On a phone both rows scroll sideways, and fade at an edge with more
  // beyond it (components/EdgeFade.ts).
  const tabsRow = useCallback((row: HTMLElement | null) => {
    tabsRef.current = row
    return edgeFade(row)
  }, [])
  const typeRow = useCallback((row: HTMLElement | null) => {
    typeRowRef.current = row
    return edgeFade(row)
  }, [])
  const typeListRef = useRef<HTMLDivElement>(null)
  const [typeListCentre, setTypeListCentre] = useState<number | null>(null)
  useLayoutEffect(() => {
    const tabs = tabsRef.current
    const row = typeRowRef.current
    const list = typeListRef.current
    const search = searchContainerRef.current
    if (!tabs || !row || !list || !search) return
    const wide = window.matchMedia("(min-width: 640px)")
    const place = () => {
      if (!wide.matches) return setTypeListCentre(null)
      // In the row's own terms, which is what the options' `left` is in. The
      // search box is where it sits at the row's end (ml-auto) with the
      // options out of the flow, so that where they go doesn't depend on
      // where they are.
      const style = getComputedStyle(row)
      const half = list.offsetWidth / 2
      const first = parseFloat(style.paddingLeft) + half
      // gap-6 before the search box.
      const last = row.clientWidth - parseFloat(style.paddingRight) - search.offsetWidth - 24 - half
      if (first > last) return setTypeListCentre(null)
      const tabsBox = tabs.getBoundingClientRect()
      const centre = tabsBox.left + tabsBox.width / 2 - row.getBoundingClientRect().left + row.scrollLeft
      setTypeListCentre(Math.round(Math.max(first, Math.min(last, centre))))
    }
    place()
    const observer = new ResizeObserver(place)
    for (const el of [row, list, search, ...Array.from(tabs.parentElement?.children ?? [])]) observer.observe(el)
    wide.addEventListener("change", place)
    return () => {
      observer.disconnect()
      wide.removeEventListener("change", place)
    }
  }, [])

  // Collapses the SORT BY dropdown when you click anywhere outside it.
  useEffect(() => {
    if (!showSortMenu) return
    function handleClickOutside(e: MouseEvent) {
      // Matched by attribute rather than against a ref, because the sort
      // control is rendered twice — once for each header layout — and a ref
      // can only ever point at whichever rendered last. Clicking inside the
      // visible one would then look like a click outside the other.
      if (!(e.target as Element).closest?.("[data-sort-menu]")) {
        setShowSortMenu(false)
      }
    }
    document.addEventListener("mousedown", handleClickOutside)
    return () => document.removeEventListener("mousedown", handleClickOutside)
  }, [showSortMenu])

  const items = useDeviceQuery(api.items.getAllItems)
  useSmallCopies(items)
  const createItem = useDeviceMutation(api.items.createItem)
  const generateUploadUrl = useDeviceMutation(api.items.generateUploadUrl)
  // Each asks before the first photo of yours goes to AI
  // (components/AiPermission.tsx): the category check, as one's picked.
  const analyzeItem = useAiAction(api.analyze.analyzeItem, "adding")
  const checkCategory = useAiAction(api.analyze.checkCategory, "adding")
  const identifyFragrance = useAiAction(api.analyze.identifyFragrance, "adding")
  const enhancePhoto = useAiAction(api.enhance.enhancePhoto, "adding")
  const askForAi = useAskForAi()
  const aiOff = useDeviceQuery(api.aiChoice.mine)?.on === false
  const toggleFavorite = useDeviceMutation(api.items.toggleFavorite)
  const deleteItem = useDeviceMutation(api.items.deleteItem)

  // A closet with nothing in it, not even a piece on its way in, offers the
  // sample closet (convex/sample.ts), when there is one: what a visitor
  // sees first, with something in it to look at.
  const closetEmpty = items !== undefined && items.length === 0 && pendingUploads.length === 0
  const sample = useDeviceQuery(api.sample.sampleInfo, closetEmpty ? {} : "skip")
  const loadSample = useDeviceMutation(api.sample.loadSample)
  const [loadingSample, setLoadingSample] = useState(false)
  const [sampleError, setSampleError] = useState<string | null>(null)

  // A new device starts with the example pieces (convex/examples.ts) rather
  // than an empty closet: the first time this browser finds its closet empty
  // and a sample to copy, it loads it, once. A closet that already has pieces
  // (one opened by its recovery code) is left as it is, and so is one emptied
  // later, which offers LOAD SAMPLE CLOSET instead. Until it's loaded the
  // empty closet's panel stays hidden, so it doesn't flash up first.
  const hydrated = useHydrated()
  const [examplesGiven, setExamplesGiven] = useExamplesGiven()

  // Until the closet has a piece of its own, ADD ITEM opens on how to
  // photograph one (./FirstPhotoTutorial.tsx) rather than the form, unless
  // tutorials are off (SETTINGS → TUTORIALS). ADD FIRST PHOTO or SKIP moves
  // on to the form for as long as it's open; it's back the next time ADD ITEM
  // opens, until a piece of your own is in. With tips switched back on it's
  // shown once more, whatever's in the closet.
  const { on: tipsOn, guide, guideShown } = useTips()
  const [pastPhotoTutorial, setPastPhotoTutorial] = useState(false)
  const ownPiece = items !== undefined && hasOwnPiece(items, pendingUploads.length)
  const photoTutorial = tipsOn && !pastPhotoTutorial && items !== undefined && (guide === "again" || !ownPiece)
  useEffect(() => {
    if (ownPiece && guide === "") guideShown(true)
  })
  const pastPhotos = () => {
    setPastPhotoTutorial(true)
    if (guide === "again") guideShown(ownPiece)
  }
  const givingExamples = useRef(false)
  const examplesPending = hydrated && !examplesGiven && closetEmpty && sample !== null
  useEffect(() => {
    if (!hydrated || examplesGiven || items === undefined || givingExamples.current) return
    if (items.length > 0) {
      setExamplesGiven(true)
      return
    }
    if (!closetEmpty || !sample) return
    givingExamples.current = true
    void loadSample()
      .catch((error) => console.warn("Couldn't load the example pieces:", error))
      .finally(() => setExamplesGiven(true))
  }, [hydrated, examplesGiven, items, closetEmpty, sample, loadSample, setExamplesGiven])

  // The COLOR sort goes by each tile photo's lightness, measured on the
  // server (convex/tone.ts). Whenever pieces have a photo that hasn't been
  // measured (just added, a new photo, the back put first), it's asked for,
  // once a photo per visit.
  const measureTones = useDeviceMutation(api.items.measureTones)
  const tonesAsked = useRef(new Set<string>())
  useEffect(() => {
    const unmeasured = (items ?? [])
      .map((item) => item.backFirst && item.backImageId ? item.backImageId : item.frontImageId)
      .filter((photo, i) => photo && photo !== items![i].toneOf && !tonesAsked.current.has(photo))
    if (unmeasured.length === 0) return
    for (const photo of unmeasured) tonesAsked.current.add(photo!)
    measureTones().catch((error) => console.warn("Couldn't ask for photo tones:", error))
  }, [items, measureTones])

  async function loadSampleCloset() {
    setLoadingSample(true)
    setSampleError(null)
    try {
      await loadSample()
    } catch (error) {
      if (!(error instanceof ConvexError)) console.error(error)
      setSampleError(
        problemText(error, "Couldn't load the sample. Try again.")
      )
    } finally {
      setLoadingSample(false)
    }
  }

  // Item pending delete-confirmation from the grid's delete button. Holds
  // the whole item (not just an id) so the confirmation dialog can show its
  // name/code without an extra lookup.
  const [itemPendingDelete, setItemPendingDelete] = useState<NonNullable<typeof items>[number] | null>(null)
  // Which tile's ••• menu is open, by item id. Typed as a plain string rather
  // than Id<"items"> to avoid pulling the dataModel import in for one
  // comparison — it is only ever compared against item._id, never passed to
  // Convex.
  const [menuItemId, setMenuItemId] = useState<string | null>(null)
  const [isDeletingItem, setIsDeletingItem] = useState(false)
  // On a phone it's a sheet instead, PIECE OPTIONS, of this piece; and the one
  // whose link's being shared, as it is now.
  const [optionsFor, setOptionsFor] = useState<NonNullable<typeof items>[number] | null>(null)
  const [sharingItem, setSharingItem] = useState<string | null>(null)
  const sharing = items?.find((item) => item._id === sharingItem)

  const trimmedSearchQuery = searchQuery.trim().toLowerCase()

  // Filtered by category/subcategory/search, then sorted according to
  // whichever SORT BY option is active: a tab's pieces, the one that's open or
  // one it's being swiped to or from. RECENTLY ADDED is oldest-first
  // (the item you added longest ago comes first, most recent comes last);
  // COLOR uses the rainbow-ish family order defined above; FAVORITES puts
  // the hearted pieces first. Ties go by when the piece was added, as in
  // RECENTLY ADDED. (Grouped by type, below, they're in this order within
  // each type.)
  const grouped = typeHeadings && items !== undefined
  function piecesOf(category: Category, type: string | null) {
    const visibleItems = (items ?? [])
      .filter(
        (item) =>
          item.category === category &&
          (type === null || item.subcategory === type) &&
          (trimmedSearchQuery === "" || (item.name ?? "").toLowerCase().includes(trimmedSearchQuery)) &&
          // Keep a freshly-created item out of the real grid for as long as
          // its matching pending upload is still tracking it (see itemId in
          // PendingUploadsContext.tsx) — that upload only attaches its itemId
          // once AI analysis (color/material/name) is actually in flight, and
          // only gets removed once that analysis settles. Without this, the
          // item would appear here — bare, mid-analysis — at the same time
          // its own skeleton tile is still showing further down.
          !pendingUploads.some((pending) => pending.itemId === item._id)
      )
      .sort((a, b) => {
        switch (sortMode) {
          case "NAME": {
            const aName = (a.name ?? a.code).toLowerCase()
            const bName = (b.name ?? b.code).toLowerCase()
            return aName.localeCompare(bName)
          }
          case "COLOR":
            // By the photo, lightest first; the colour names AI gave only
            // order pieces whose photos aren't measured yet.
            return lighterFirst(a, b) || byRank(colorSortRank(a), colorSortRank(b)) || a.createdAt - b.createdAt
          case "FAVORITES":
            return Number(!!b.favorite) - Number(!!a.favorite) || a.createdAt - b.createdAt
          case "RECENTLY_ADDED":
          default:
            return a.createdAt - b.createdAt
        }
      })
    // Pieces still being added, in this tab and, filtered by type, of that
    // type. A search doesn't hide them: most don't have their name yet.
    const visiblePendingUploads = pendingUploads.filter(
      (pending) =>
        pending.category === category &&
        (type === null || pending.subcategory === type)
    )

    // The grid, in order. With GROUP BY TYPE on (SETTINGS), each type's
    // pieces are together under a heading, the types in the TYPE filter's
    // order and the pieces sorted within each. A piece still being added has
    // its loading tile in its type's place, at the end of it: where it lands
    // in RECENTLY ADDED, which adding a piece switches to. Without headings,
    // it's all one list, the loading tiles last. While the closet loads there
    // are no groups to place anything in.
    type GridEntry =
      | { subcategory: string | undefined; item: (typeof visibleItems)[number] }
      | { subcategory: string | undefined; pending: (typeof visiblePendingUploads)[number] }
    const gridEntries: GridEntry[] = [
      ...visibleItems.map((item) => ({ subcategory: item.subcategory, item })),
      ...visiblePendingUploads.map((pending) => ({ subcategory: pending.subcategory, pending })),
    ]
    // A stable sort: each type keeps its pieces in their order, loading tiles
    // last.
    if (grouped) {
      gridEntries.sort(
        (a, b) =>
          byRank(typeRank(category, a.subcategory), typeRank(category, b.subcategory)) ||
          (a.subcategory ?? "").localeCompare(b.subcategory ?? "")
      )
    }
    // Each piece's place in the grid's entrance stagger, in grid order.
    const staggerOf = new Map(
      gridEntries.flatMap((entry) => ("item" in entry ? [entry.item._id] : [])).map((id, place) => [id, place])
    )
    return { gridEntries, staggerOf }
  }

  // ---- grid entrance replay ------------------------------------------------
  // Tiles already stagger in with animate-fade-in-up, but only on MOUNT. Since
  // each tile is keyed by item._id, changing the sort order or narrowing a
  // filter reuses the very same DOM nodes — React just moves them — so the
  // animation never replays and the grid silently rearranges. Prefixing the
  // key with a value that changes whenever the VIEW changes forces a remount,
  // and a fresh node always restarts a CSS animation from frame 0. (Same
  // reason the header's trash icon is keyed on a click counter.)
  //
  // Switching category already re-animated on its own, because a different
  // category yields entirely different item ids and therefore new keys. Sort,
  // subcategory and search were the three that didn't.
  //
  // Search is debounced and the other inputs are not, which is the whole point
  // of keeping them separate: sort and subcategory are single deliberate
  // clicks, so they should replay instantly, while a search query changes on
  // every keystroke. Feeding raw keystrokes in would restart the animation
  // mid-flight on each letter and make the grid strobe while you type. This
  // way results still filter live as you type, and the entrance plays once,
  // when you pause.
  const [debouncedSearchQuery, setDebouncedSearchQuery] = useState(trimmedSearchQuery)
  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearchQuery(trimmedSearchQuery), 200)
    return () => clearTimeout(timer)
  }, [trimmedSearchQuery])

  // GROUP BY TYPE too: switching it regroups the grid, or ungroups it.
  const epochOf = (category: Category, type: string | null) => `${category}|${type ?? ""}|${sortMode}|${typeHeadings}|${debouncedSearchQuery}`

  // While the real item list is still loading (e.g. right after navigating
  // back from an item page), show just the one item we came from — enough
  // for the reverse shared-element morph to have something to land on —
  // instead of a flash of an empty grid.
  const showReturnPlaceholder = (category: Category) => items === undefined && returnHint !== null && returnHint.category === category

  // Real items stagger in at 40ms apart. A freshly-created pending/loading
  // tile waits for all of those to finish, then a deliberate extra beat —
  // see revealDelayMs in handleAddItem below, where this same math is used
  // once, at creation time, instead of being recomputed here on every
  // render (recomputing it here was what made the delay replay every time
  // the grid remounted, e.g. from switching category tabs).
  const pendingStagger = 150

  // What a new closet needs next for its first outfit, for the form to start
  // on, unless you've gone to a tab yourself.
  const suggested = items === undefined || tabTapped ? null : suggestedCategory(items, pendingUploads)

  // Opens the Add Item form on that, or else the tab you're on, with the type
  // you last added there, from the header's ADD ITEM button (and the empty
  // closet's ADD A PIECE). Anything already typed or picked in the form stays.
  function openAddForm(asked: Category | null = suggested) {
    setPastPhotoTutorial(false)
    chooseAddCategory(asked ?? activeCategory)
    setCategorySuggested(asked !== null)
    setShowAddForm(true)
  }
  // Opened by the address (/?add=1), it's up before the closet's here to go by.
  const [addressWaiting, setAddressWaiting] = useState(showAddForm)
  if (addressWaiting && items !== undefined) {
    setAddressWaiting(false)
    if (suggested && !frontImageFile) {
      chooseAddCategory(suggested)
      setCategorySuggested(true)
    }
  }

  // Closing also folds the picker and the details away, so the form opens
  // tidy next time (it stays mounted, for its exit animation).
  function closeAddForm() {
    setShowAddForm(false)
    setAddPickerOpen(false)
    setAddDetailsOpen(false)
    setSaveAfterAnswer(false)
    setFragranceQuestion(null)
  }
  // Closed without adding anything.
  function leaveAddForm() {
    closeAddForm()
    if (backToPost) router.push(backToPost())
  }
  // A phone's sheet closes when dragged down by its top.
  const addSheetDrag = useSheetDrag(leaveAddForm)
  // ADD ITEM is grey until there's something to save: a photo, or a name.
  const canSaveNewItem = frontImageFile !== null || newItemName.trim() !== ""

  // TYPE options are category-specific, so a type from the old category
  // can't carry over. It falls back to the type last used for the new one
  // (see lastSubcategoryByCategory), the same as opening the form fresh via
  // openAddForm, rather than always the first option.
  function chooseAddCategory(category: Category) {
    setNewItemCategory(category)
    setNewItemSubcategory(lastSubcategoryByCategory[category] ?? subcategoryOptions[category][0])
    setCategorySuggested(false)
  }

  // ---- the category check ---------------------------------------------------
  // As soon as a front photo is picked, AI looks at a small copy of it
  // (checkCategory in convex/analyze.ts). When what it sees isn't the
  // category and type in the pill — a jacket set to go under HOODIES, say —
  // the pill switches to what it saw, and an alert says so (after the modal
  // below): OK keeps the switch, REVERT puts back what it said. One photo is
  // only switched once.
  useEffect(() => {
    addFormNow.current = { file: frontImageFile, category: newItemCategory, subcategory: newItemSubcategory }
  })

  function startCategoryCheck(file: File) {
    setCategoryCheck({ file, guess: undefined, answered: false })
    const run = (async () => {
      try {
        const small = await smallJpeg(file)
        const guess = await checkCategory({ image: await small.arrayBuffer(), contentType: small.type })
        return guess && categories.includes(guess.category as Category)
          ? { category: guess.category as Category, subcategory: guess.subcategory }
          : null
      } catch (err) {
        // Only a check: without it, the piece is added as picked.
        if (!(err instanceof ConvexError)) console.warn("Category check failed:", err)
        return null
      }
    })()
    categoryCheckRun.current = run
    void run.then((guess) => {
      // A photo changed since, or taken out, has its own check.
      if (addFormNow.current.file !== file) return
      const pill = { category: addFormNow.current.category, subcategory: addFormNow.current.subcategory }
      const switches = guess !== null && disagreesWith(guess, pill)
      if (switches) {
        setNewItemCategory(guess.category)
        setNewItemSubcategory(guess.subcategory)
        setCategorySuggested(false)
      }
      setCategoryCheck((current) =>
        current && current.file === file ? { ...current, guess, ...(switches ? { switchedFrom: pill } : {}) } : current
      )
    })
  }

  // Whether what AI saw isn't what the pill says: another category, or
  // another type in the same one. AI answering OTHER means none of the types
  // fit, which says nothing against the one picked, so that doesn't switch.
  const disagreesWith = (
    guess: { category: Category; subcategory: string },
    pill: { category: Category; subcategory: string }
  ) => guess.category !== pill.category || (guess.subcategory !== pill.subcategory && guess.subcategory !== "OTHER")

  // The switch AI made for the photo in the form, until its alert has had
  // OK or REVERT.
  const categorySwitch =
    categoryCheck && categoryCheck.file === frontImageFile && categoryCheck.switchedFrom && !categoryCheck.answered
      ? { from: categoryCheck.switchedFrom, to: { category: newItemCategory, subcategory: newItemSubcategory } }
      : null

  // What REVERT puts back, in a word: the category when that changed,
  // otherwise the type (REVERT TO HOODIES).
  const revertWord = categorySwitch
    ? categorySwitch.from.category === categorySwitch.to.category
      ? categorySwitch.from.subcategory
      : categoryDisplayName(categorySwitch.from.category)
    : null

  function answerCategorySwitch(revert: boolean) {
    if (!categorySwitch) return
    const { category, subcategory } = revert ? categorySwitch.from : categorySwitch.to
    if (revert) {
      setNewItemCategory(category)
      setNewItemSubcategory(subcategory)
    }
    setCategoryCheck((current) => current && { ...current, answered: true })
    if (saveAfterAnswer) {
      setSaveAfterAnswer(false)
      void continueSave(category, subcategory)
    }
  }

  // Clicking the already-active subcategory clears the filter; clicking any
  // other one switches to it. Either way, the search box collapses (it
  // keeps whatever was typed, it just visually tucks away).
  function toggleSubcategoryFilter(subcategory: string) {
    setActiveSubcategoryFilter((prev) => (prev === subcategory ? null : subcategory))
    setShowSearchInput(false)
  }

  async function handleConfirmDeleteFromGrid() {
    if (!itemPendingDelete) return
    setIsDeletingItem(true)
    try {
      await deleteItem({ id: itemPendingDelete._id })
      setItemPendingDelete(null)
    } catch (err) {
      console.error(err)
      alert("Delete failed — check the terminal running npx convex dev for details.")
    } finally {
      setIsDeletingItem(false)
    }
  }

  async function handleAddItem(e: React.FormEvent) {
    e.preventDefault()
    if (isSubmitting || checkingBeforeSave) return
    let guess = categoryCheck && categoryCheck.file === frontImageFile ? categoryCheck.guess : null
    // A check still under way for this photo gets a few seconds to finish
    // (the button says CHECKING…), so its switch comes before the piece is
    // filed rather than after.
    if (guess === undefined && categoryCheckRun.current) {
      setCheckingBeforeSave(true)
      guess = await Promise.race([
        categoryCheckRun.current,
        new Promise<null>((resolve) => setTimeout(() => resolve(null), 8000)),
      ])
      setCheckingBeforeSave(false)
    }
    // Switched, by the check that just finished or one before: its alert
    // shows (categorySwitch), and OK or REVERT saves.
    const pill = { category: newItemCategory, subcategory: newItemSubcategory }
    if ((guess && !categoryCheck?.switchedFrom && disagreesWith(guess, pill)) || categorySwitch) {
      setSaveAfterAnswer(true)
      return
    }
    await continueSave(newItemCategory, newItemSubcategory)
  }

  // ---- the fragrance name ---------------------------------------------------
  // A fragrance's notes and performance are looked up by name, so one saved
  // without a name is named first: AI reads the bottle (identifyFragrance in
  // convex/analyze.ts) and the form asks IS THIS ...? Yes saves it under that
  // name; no asks for the name to be typed, and the piece is analyzed as
  // that. A fragrance given a name in the form skips all this.
  async function continueSave(category: Category, subcategory: string) {
    const isFragrance = category === "ACCESSORIES" && subcategory === "FRAGRANCES"
    if (!isFragrance || newItemName.trim() !== "" || !frontImageFile) {
      await saveItem(category, subcategory)
      return
    }
    setCheckingBeforeSave(true)
    let guess: { name: string; versions: string[]; likely: string | null } | null = null
    try {
      const small = await smallJpeg(frontImageFile)
      guess = await identifyFragrance({ image: await small.arrayBuffer(), contentType: small.type })
    } catch (err) {
      // Only a suggestion: without it, the name is asked for.
      if (!(err instanceof ConvexError)) console.warn("Fragrance check failed:", err)
    }
    setCheckingBeforeSave(false)
    setFragranceQuestion({ guess, chosen: guess?.likely ?? null, typing: guess === null, typed: "", category, subcategory })
  }

  // Saves with the name given; null saves it without one (SKIP), and the
  // analysis then names it from the bottle if it can.
  function answerFragranceQuestion(name: string | null) {
    const question = fragranceQuestion
    if (!question) return
    setFragranceQuestion(null)
    void saveItem(question.category, question.subcategory, name)
  }

  // Files the piece under the category and type given, which are the pill's
  // unless the SWITCHED TO alert has just put them back.
  async function saveItem(categoryForUpload: Category, subcategoryForUpload: string, nameGiven?: string | null) {
    setIsSubmitting(true)

    const nameForUpload = (nameGiven ?? newItemName).trim() || null
    const frontFile = frontImageFile
    const backFile = backImageFile
    const materialForUpload = materialHint || undefined
    const silhouetteForUpload = silhouetteHint || undefined
    const itemValueForUpload = priceText(itemValue) || undefined
    const enhanceForUpload = ENHANCE_ENABLED && enhancePhotos && !aiOff

    // Remembers this TYPE as the one to default to next time the Add Item
    // form opens for this same category — see lastSubcategoryByCategory
    // above. Recorded here, right as the submission starts, rather than
    // e.g. only after a successful upload — the choice was still real even
    // if the upload happens to fail later.
    setLastSubcategoryByCategory((prev) => ({ ...prev, [categoryForUpload]: subcategoryForUpload }))

    // Computed up front so the skeleton tile and the real item end up
    // showing the same code (e.g. "SH-03") instead of the placeholder
    // saying something generic.
    const existingInCategory = (items ?? []).filter(
      (item) => item.category === categoryForUpload
    ).length
    const nextNumber = String(existingInCategory + 1).padStart(2, "0")
    const code = `${categoryPrefix[categoryForUpload]}-${nextNumber}`
    const localId = `pending-${Date.now()}-${Math.random().toString(36).slice(2)}`

    // One-time entrance delay for this tile — see the comment on
    // revealDelayMs in PendingUploadsContext.tsx. existingInCategory here
    // stands in for "how many real items this tile's entrance should wait
    // out"; pendingUploads.filter(...).length stands in for "how many
    // other pending tiles in this category are already mid-stagger",
    // mirroring the old index-based stagger but computed once, now,
    // instead of every render.
    const pendingInCategoryCount = pendingUploads.filter(
      (pending) => pending.category === categoryForUpload
    ).length
    const revealDelayMs = existingInCategory * 40 + 250 + pendingInCategoryCount * pendingStagger

    // Deliberate, visible pause — this is what lets "UPLOADING..." actually
    // show on the button for a beat before the modal closes. It's not
    // network/processing time (that happens further below).
    await new Promise((resolve) => setTimeout(resolve, 450))

    closeAddForm()
    setActiveCategory(categoryForUpload)
    setTabTapped(false)
    // Back to RECENTLY ADDED, where the new piece goes at the end of its
    // type; and off a TYPE filter that would hide it (one from another tab
    // would hide everything).
    setSortMode("RECENTLY_ADDED")
    if (activeCategory !== categoryForUpload || (activeSubcategoryFilter ?? subcategoryForUpload) !== subcategoryForUpload) {
      setActiveSubcategoryFilter(null)
    }
    setGridRefreshKey((key) => key + 1)
    // The skeleton tile is only added here, after the modal has actually
    // closed — so it appears as part of the freshly-refreshed grid instead
    // of sneaking into view while the popup is still open.
    addPendingUpload({
      localId,
      category: categoryForUpload,
      subcategory: subcategoryForUpload,
      code,
      name: nameForUpload,
      revealDelayMs,
      revealed: false,
      itemId: null,
    })
    // A plain setTimeout, not a React effect — it has to keep running
    // (and still flip this tile over to "already shown" once the delay is
    // up) even if this component unmounts before then, e.g. because you
    // switched category tabs or navigated to an item page. markRevealed
    // itself is a no-op if this upload has already finished and been
    // removed by the time it fires.
    setTimeout(() => markRevealed(localId), revealDelayMs)
    setNewItemName("")
    setCategoryCheck(null)
    categoryCheckRun.current = null
    setFrontImageFile(null)
    setBackImageFile(null)
    setMaterialHint("")
    setSilhouetteHint("")
    setItemValue("")
    setEnhancePhotos(true)
    setIsSubmitting(false)
    // What follows carries on whatever page is up.
    if (backToPost) router.push(backToPost())

    // Wait for the browser to actually paint the closed modal + refreshed
    // grid before starting the upload/processing pipeline below.
    await new Promise((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(resolve))
    )

    try {
      // Front and back one after the other, as before: each runs its own
      // background-removal model, and two at once would only halve the speed
      // of both on a phone.
      const photoOptions = {
        enhance: enhanceForUpload,
        category: categoryForUpload,
        subcategory: subcategoryForUpload,
        enhancePhoto,
        generateUploadUrl,
      }
      const front = frontFile ? await processPhoto(frontFile, { ...photoOptions, side: "FRONT" }) : undefined
      const back = backFile ? await processPhoto(backFile, { ...photoOptions, side: "BACK" }) : undefined

      const newItemId = await createItem({
        category: categoryForUpload,
        subcategory: subcategoryForUpload,
        code,
        name: nameForUpload || undefined,
        frontImageId: front?.imageId,
        backImageId: back?.imageId,
        frontOriginalImageId: front?.originalImageId,
        frontEnhancedImageId: front?.enhancedImageId,
        backOriginalImageId: back?.originalImageId,
        backEnhancedImageId: back?.enhancedImageId,
        materialHint: materialForUpload,
        silhouetteHint: silhouetteForUpload,
        itemValue: itemValueForUpload,
      })

      if (front) {
        // Attaches the real item's id to this still-alive pending upload —
        // see itemId in PendingUploadsContext.tsx — which hides the bare,
        // just-created row from the real grid (visibleItems above) so only
        // this skeleton tile shows for it. Analysis is awaited (rather than
        // fire-and-forget) specifically so the skeleton tile — and the
        // hiding it causes — lasts exactly as long as AI analysis actually
        // takes, whether that's a quick single pass or a couple of
        // validation retries inside analyzeItem. A failure here is caught
        // on its own, separately from the outer try/catch below, so an
        // analysis error (e.g. a rate limit) can't make a successful photo
        // upload look like a failed one — the item just ends up shown
        // without AI-filled fields, same fallback as before this change.
        attachItemId(localId, newItemId)
        try {
          await analyzeItem({ id: newItemId })
        } catch (err) {
          if (!(err instanceof ConvexError)) console.error("Analysis failed:", err)
        }
      }
    } catch (err) {
      console.error(err)
      alert("Upload failed — check the terminal running npx convex dev for details.")
    } finally {
      removePendingUpload(localId)
    }
  }

  // ---- header controls, authored once and placed twice -------------------
  // Each returns markup only; everything they read and write lives in the
  // component's own state, so rendering one of these on the phone layout and
  // another on the desktop layout keeps them in step for free.

  function goTo(category: Category) {
    setActiveCategory(category)
    setTabTapped(true)
    // Subcategory options are category-specific — clear any active filter
    // so a stale selection from the previous category can't silently keep
    // filtering the new one.
    setActiveSubcategoryFilter(null)
  }

  const categoryTabs = categories.map((category) => (
    <button
      key={category}
      data-tab={category}
      onClick={() => goTo(category)}
      className={`relative shrink-0 pb-1 text-xs tracking-widest transition-colors duration-200 ${
        category === activeCategory
          ? "text-black font-medium dark:text-white"
          : "text-black/30 hover:text-black/60 dark:text-white/30 dark:hover:text-white/60"
      }`}
    >
      {categoryDisplayName(category)}
      <span
        className={`absolute inset-x-0 -bottom-0.5 h-px origin-center bg-black transition-transform duration-300 dark:bg-white ${
          category === activeCategory ? "scale-x-100" : "scale-x-0"
        }`}
      />
    </button>
  ))

  // Toggles the TYPE row. Grouped with SORT BY because both change WHICH
  // pieces the grid shows or in what order — two halves of the same idea —
  // rather than changing the closet itself.
  const filterControl = (withLabel: boolean) => (
    <button
      type="button"
      onClick={() => setShowSubcategoryMenu((prev) => !prev)}
      aria-label={showSubcategoryMenu ? "Hide type filter" : "Filter by type"}
      aria-pressed={showSubcategoryMenu}
      className={`inline-flex items-center gap-2.5 transition-colors duration-200 ${
        showSubcategoryMenu || activeSubcategoryFilter
          ? "text-black dark:text-white"
          : "text-black/60 hover:text-black dark:text-white/60 dark:hover:text-white"
      }`}
    >
      <svg
        xmlns="http://www.w3.org/2000/svg"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        className="h-5 w-5"
      >
        <path strokeLinecap="round" strokeLinejoin="round" d="M4 5h16l-6 7.5V18l-4 2v-7.5L4 5z" />
      </svg>
      {withLabel && <span className="text-xs tracking-widest">FILTER</span>}
    </button>
  )

  // `align` is which edge the dropdown hangs from: the phone's sort control
  // sits at the right of its row, so a left-anchored panel would run off the
  // screen.
  const sortControl = (align: "left" | "right") => (
    <div data-sort-menu className="relative">
      <button
        type="button"
        onClick={() => setShowSortMenu((prev) => !prev)}
        aria-haspopup="listbox"
        aria-expanded={showSortMenu}
        /* pb-1 aligns this text with the category tabs, which carry pb-1 of
           their own to leave room for the active-tab underline. Without it
           SORT BY sits 2px below them. */
        className={`inline-flex shrink-0 items-center gap-2 pb-1 text-xs tracking-widest transition-colors duration-200 ${
          showSortMenu
            ? "text-black dark:text-white"
            : "text-black/60 hover:text-black dark:text-white/60 dark:hover:text-white"
        }`}
      >
        SORT BY
        <svg
          xmlns="http://www.w3.org/2000/svg"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
          className={`h-3.5 w-3.5 transition-transform duration-200 sm:hidden ${
            showSortMenu ? "rotate-180" : ""
          }`}
        >
          <path strokeLinecap="round" strokeLinejoin="round" d="M6 9l6 6 6-6" />
        </svg>
      </button>

      <div
        role="listbox"
        aria-label="Sort by"
        inert={!showSortMenu}
        className={`absolute top-full z-20 mt-2 w-44 border border-black/10 bg-white py-1 shadow-lg transition-all duration-150 ease-out dark:border-white/10 dark:bg-neutral-900 ${
          align === "right" ? "right-0 origin-top-right" : "left-0 origin-top-left"
        } ${showSortMenu ? "scale-100 opacity-100" : "pointer-events-none scale-95 opacity-0"}`}
      >
        {sortOptions.map((option) => (
          <button
            key={option.key}
            type="button"
            role="option"
            aria-selected={option.key === sortMode}
            onClick={() => {
              setSortMode(option.key)
              setShowSortMenu(false)
            }}
            className={`block w-full px-3 py-2 text-left text-xs tracking-widest transition-colors duration-200 ${
              option.key === sortMode
                ? "text-black font-medium dark:text-white"
                : "text-black/50 hover:text-black dark:text-white/50 dark:hover:text-white"
            }`}
          >
            {option.label}
          </button>
        ))}
      </div>
    </div>
  )

  const addItemButton = (
    <HeaderActionButton label="ADD ITEM" onClick={() => openAddForm()}>
      <PlusIcon />
    </HeaderActionButton>
  )

  // One category's pieces, which scroll by themselves under the header and the
  // TYPE row: flex-1 fills whatever height they don't take up, overflow-y-auto
  // lets them scroll when there are more than fit, and no-scrollbar keeps that
  // scrolling invisible instead of drawing a track. Each is put up afresh as
  // it's gone to, so it starts from its top.
  function closetPage(category: Category, leaving: boolean) {
    // Filtered by type, if it's the open one; or was, and is on its way out.
    const type = category === activeCategory ? activeSubcategoryFilter : leaving ? leftType : null
    const { gridEntries, staggerOf } = piecesOf(category, type)
    const epoch = epochOf(category, type)
    return (
      <div className="no-scrollbar flex-1 overflow-y-auto">
        {items !== undefined && <FirstLookLine look={firstLook(items, pendingUploads)} onAdd={openAddForm} />}
        {/* Item grid — keyed by its category + gridRefreshKey so switching
            tabs, or completing an add-item submission, both remount the grid
            and replay the entrance animation on the tiles */}
        <section
          key={`${category}-${gridRefreshKey}`}
          /* pt-4, down from the original py-14. 56px of clearance made sense
             when a rule sat above the grid and needed room to breathe; with
             the rule gone it just read as a gap, and 32px still did. The
             bottom keeps pb-14 — that one is scroll comfort at the end of the
             list, not separation from anything above it. */
          /* One gap in both directions now, not gap-x-6/gap-y-10. The old
             split existed because a tile was a bare image with its caption
             floating beneath it, so rows needed extra separation to stop the
             caption reading as part of the tile below. Tiles are bordered
             cards now and carry their own caption inside, so the frame does
             that work and an even 22px gutter is what the mockup shows. */
          /* Capped and centred rather than filling whatever width the window
             happens to be. Five columns across a 2560px monitor gave tiles
             nearly 500px wide — a t-shirt photo rendered larger than the
             garment, with the grid reading as a wall rather than a list. At
             1600px the same five columns land around 290px each, and below
             that nothing changes at all: a 1440 or 1512 laptop never reaches
             the cap, so the layout it had is the layout it keeps. */
          /* Closer under the TYPE row while it's open (it has room of its
             own below it), easing with it as it opens and closes. */
          className={`mx-auto grid w-full max-w-[1600px] grid-cols-2 gap-4 px-5 ${clearsPhoneNav} transition-[padding-top] duration-300 ease-out sm:grid-cols-3 sm:gap-[22px] sm:px-8 md:grid-cols-5 ${
            showSubcategoryMenu ? "pt-1 sm:pt-2" : "pt-4 sm:pt-6"
          }`}
        >
        {/* Until the closet's here, quiet tiles where it will be (not
            when coming back from a piece, which shows that one). */}
        {items === undefined && !showReturnPlaceholder(category) && (
          <SkeletonPage
            label="Loading your closet"
            className="col-span-full grid grid-cols-2 gap-4 sm:grid-cols-3 sm:gap-[22px] md:grid-cols-5"
          >
            {Array.from({ length: 10 }, (_, i) => (
              <SkeletonTile key={i} />
            ))}
          </SkeletonPage>
        )}
        {showReturnPlaceholder(category) && returnHint && (
          <Link
            key={returnHint.id}
            href={pageOf("item", returnHint.id, { img: returnHint.img ?? undefined })}
            className="flex flex-col tile-spotlight rounded-xl border border-black/10 bg-black/[0.02] p-3 dark:border-white/10 dark:bg-white/[0.02]"
          >
            <FlyingPhoto id={returnHint.id}>
              <div className="flex aspect-square w-full items-center justify-center overflow-hidden">
                {/* At its category's scale, like the tile it stands in for. */}
                <img
                  src={returnHint.img ?? undefined}
                  onLoad={dontWait}
                  alt={returnHint.name ?? returnHint.code}
                  className="h-full w-full object-contain"
                  style={{ transform: `scale(${getImageScale(returnHint.category)})` }}
                />
              </div>
            </FlyingPhoto>
            <span className="mt-3 truncate text-xs tracking-widest uppercase">
              {returnHint.name ?? returnHint.code}
            </span>
          </Link>
        )}
        {gridEntries.flatMap((entry, position) => {
          // A heading where each type's group starts (grouped: GROUP BY TYPE
          // on), across the whole grid, so each group starts a row of its
          // own. Filtered or not: what the TYPE filter or a search leaves
          // stays under its heading. It comes in with the first tile under
          // it (delayMs), or is just there over a loading tile that already
          // has (null).
          const headed = grouped && (position === 0 || gridEntries[position - 1].subcategory !== entry.subcategory)
          const heading = (delayMs: number | null) =>
            headed && <TypeHeading key={`${epoch}-type-${entry.subcategory ?? ""}`} type={entry.subcategory} delayMs={delayMs} first={position === 0} />

          if ("pending" in entry) {
            const pending = entry.pending
            // How its one-time entrance works: see LoadingTile.
            const tile = <LoadingTile key={pending.localId} pending={pending} />
            const top = heading(pending.revealed ? null : pending.revealDelayMs)
            return top ? [top, tile] : [tile]
          }

          const item = entry.item
          const index = staggerOf.get(item._id) ?? 0
          const tile = (
            <ClosetTile
              /* epoch prefix is what makes the entrance replay when the
                 view changes — see the comment where it's defined. The item
                 id stays in the key so tiles remain individually stable for
                 everything else React does with them. */
              key={`${epoch}-${item._id}`}
              item={item}
              delayMs={index * 40}
              menuOpen={menuItemId === item._id}
              onMenu={(open) => {
                if (open && window.matchMedia("(max-width: 639.98px)").matches) setOptionsFor(item)
                else setMenuItemId(open ? item._id : null)
              }}
              onShare={() => setSharingItem(item._id)}
              onDelete={() => setItemPendingDelete(item)}
              onFavorite={() => void toggleFavorite({ id: item._id })}
            />
          )
          const top = heading(index * 40)
          return top ? [top, tile] : [tile]
        })}
        </section>
      </div>
    )
  }

  return (
    /* h-screen + overflow-hidden (rather than the old min-h-screen, which
       let the whole page grow taller than the viewport and scroll as one
       block) pins this to exactly the viewport height. Combined with the
       flex-1 overflow-y-auto wrapper further down around just the grid,
       the header and TYPE filter row below it stay fixed in place while
       only the grid itself scrolls — and that inner scroll uses
       no-scrollbar (already used the same way on the item detail page's
       info panel) so scrolling still works but no scrollbar is ever
       visibly drawn. */
    <main className="flex h-screen flex-col overflow-hidden bg-white text-black dark:bg-neutral-950 dark:text-white">
      {/* Top nav — no bottom rule, so the header, the TYPE row and the grid
          read as one continuous surface instead of three stacked panels.

          py-3 rather than py-4 lifts the controls 4px: with the rule gone
          there was nothing for the extra padding to hold them away from, and
          they sat low in open space.

          This height matters beyond this page. The item detail header is
          pinned to match it (h-[48px] there) so the two align during the
          shared-element transition between the pages — change the padding here
          and that number has to move with it. */}
      {/* Height pinned explicitly rather than left to padding + whatever the
          tallest child happens to be. The item detail header has to match this
          one for the shared-element transition between the pages, and it used
          to do that by hard-coding h-[48px] against a GUESS that the tallest
          child here was 24px (MenuPanel). Measured, MenuPanel's trigger is two
          1px bars with a 6px gap — 8px — and the real tallest child is 21px
          (a 20px icon in a button that builds a 21px line box). So this header
          was 45px while the other claimed 48: a silent 3px mismatch.
          Both are now pinned to the same literal, which can't drift. */}
      {/* Header. Two arrangements of the same controls, not two sets of
          them: the tabs, the filter and the sort menu are each written once
          (above, as categoryTabs / filterControl / sortControl) and placed
          differently here.

            Phone      [analytics]  WARDROBE  [notifications]
                       OUTERWEAR  SHIRTS  PANTS …     ← scrolls sideways
                       ▽ FILTER                SORT BY ⌄

            Desktop    [menu ▽ SORT BY]   OUTERWEAR SHIRTS …   [notifications +]

          MenuPanel renders once and sits in the first row of both layouts,
          because a second instance would mean a second slide-out panel and a
          second ESC listener competing with it. The filter and sort controls
          are duplicated, which is fine: they hold no state of their own, and
          they genuinely differ between the two — the phone's filter carries a
          label and its sort menu opens right-aligned. */}
      {/* On a wide screen, three columns: the menu, filter and sort, the
          category tabs, and ADD ITEM. The outer two are as wide as each
          other (1fr each), so the tabs sit in the middle of the page however
          much wider the left group is than the right; only when the window's
          too narrow to fit them that way does the left column grow and push
          the tabs over, rather than overlap them. */}
      <header className="flex flex-col px-5 sm:grid sm:h-[72px] sm:grid-cols-[1fr_auto_1fr] sm:items-center sm:px-8">
        <div className="flex h-[60px] shrink-0 items-center justify-between sm:h-auto sm:justify-start sm:gap-10">
          {/* On a phone, the bar along the bottom (PhoneNav) is the way
              between sections instead. */}
          <div className="hidden sm:block">
            <MenuPanel />
          </div>
          <Link href="/analytics" aria-label="Analytics" className="-ml-2.5 flex h-11 w-11 items-center justify-center sm:hidden">
            <ChartIcon className="h-[22px] w-[22px]" />
          </Link>

          {/* The page has no title on desktop — the category tabs say where
              you are. A phone shows one row at a time, so it needs one. */}
          <h1 className="text-sm tracking-[0.2em] sm:hidden">WARDROBE</h1>

          <div className="hidden items-center gap-10 sm:flex">
            {filterControl(false)}
            {sortControl("left")}
          </div>

          {/* A phone's ADD ITEM floats above the bar at the bottom
              (PhoneNav). This and ANALYTICS are as wide as each other, so
              WARDROBE stays in the middle. */}
          <NotificationBell className="-mr-2.5 sm:hidden" />
        </div>

        {/* The negative margin lets the scroll area run to the screen edges
            while the first and last tab still clear the page gutter, so a tab
            scrolled half out of view is cut off by the screen rather than
            appearing to stop short of it.

            On a phone it scrolls sideways only. The active tab's underline
            hangs 2px under the tabs, and a box that scrolls sideways scrolls
            up and down too when anything pokes out of it, so the underline
            has 2px of padding to sit in (taken back by the margin, so
            nothing below moves) and the box doesn't scroll vertically at
            all. A vertical swipe on it does nothing, and a sideways one that
            runs off the end doesn't carry on into the page. */}
        <nav
          ref={tabsRow}
          className="edge-fade no-scrollbar -mx-5 -mb-0.5 flex shrink-0 touch-pan-x gap-9 overflow-x-auto overflow-y-hidden overscroll-x-contain px-5 pb-0.5 sm:mx-0 sm:mb-0 sm:touch-auto sm:gap-12 sm:overflow-visible sm:px-0 sm:pb-0"
        >
          {categoryTabs}
        </nav>

        <div className="flex items-center justify-between py-4 sm:hidden">
          {filterControl(true)}
          {sortControl("right")}
        </div>

        <div className="hidden items-center justify-end gap-3 sm:flex">
          <NotificationBell />
          {addItemButton}
        </div>
      </header>

      {/* Subcategory ("TYPE") filter row — always mounted so it can animate
          open/closed via the grid-template-rows trick (0fr collapsed, 1fr
          expanded, both transitioned) instead of just popping in and out.
          Same tab styling as the category nav above (text-xs
          tracking-widest, same active/inactive colors, same
          transition-colors duration-200), just without the underline
          indicator. Options come from subcategoryOptions[activeCategory],
          so they change automatically with the active category. Clicking
          the already-active subcategory clears the filter instead of
          leaving a separate "ALL" option to click. */}
      <div
        className={`grid overflow-hidden transition-[grid-template-rows] duration-300 ease-out ${
          showSubcategoryMenu ? "grid-rows-[1fr]" : "grid-rows-[0fr]"
        }`}
      >
        <div className="overflow-hidden">
          {/* No bottom rule here either — this row slides open between the
              header and the grid, and a rule under it re-drew the same
              boundary the header's rule used to draw, just lower down.

              Padding is deliberately asymmetric (pt-1 / pb-3): the row sits
              directly beneath the header's own bottom padding, so the space
              above it was already being paid for twice. The bottom keeps its
              full padding because nothing below is contributing any. */}
          <nav
            ref={typeRow}
            className="edge-fade no-scrollbar relative flex touch-pan-x items-center gap-6 overflow-x-auto overflow-y-hidden overscroll-x-contain px-5 pt-1 pb-3 sm:px-8"
          >
            {/* Centred under the category tabs on a wide screen (see
                typeListCentre); top-1 and h-5 line it up with the search
                icon, as pt-1 does the icon. */}
            <div
              ref={typeListRef}
              className={`flex shrink-0 items-center gap-6 ${
                typeListCentre === null ? "" : "absolute top-1 h-5 -translate-x-1/2"
              }`}
              style={typeListCentre === null ? undefined : { left: typeListCentre }}
            >
              {subcategoryOptions[activeCategory].map((subcategory) => (
                <button
                  key={subcategory}
                  onClick={() => toggleSubcategoryFilter(subcategory)}
                  className={`text-xs tracking-widest transition-colors duration-200 ${
                    subcategory === activeSubcategoryFilter
                      ? "text-black font-medium dark:text-white"
                      : "text-black/30 hover:text-black/60 dark:text-white/30 dark:hover:text-white/60"
                  }`}
                >
                  {subcategory}
                </button>
              ))}
            </div>

            {/* Search-by-name — the input's right edge stays fixed
                against the search icon, so growing its width visibly
                extends the box to the left instead of shifting the icon
                around. Collapses back to just the icon when it's empty
                and you click elsewhere, or the moment a subcategory is
                selected — either way, the icon stays tinted while a
                query is still active even though the box itself is
                tucked away. */}
            <div ref={searchContainerRef} className="ml-auto flex items-center gap-2">
              <input
                ref={searchInputRef}
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="SEARCH"
                aria-label="Search by name"
                tabIndex={showSearchInput ? undefined : -1}
                className={`hidden border-b border-black/20 bg-transparent text-xs tracking-widest text-black outline-none transition-all duration-300 ease-out placeholder:text-black/30 sm:block dark:border-white/20 dark:text-white dark:placeholder:text-white/30 ${
                  showSearchInput ? "w-32 opacity-100" : "w-0 opacity-0"
                }`}
              />
              <button
                type="button"
                onClick={() => setShowSearchInput(true)}
                aria-label="Search by name"
                aria-expanded={showSearchInput}
                className={`shrink-0 transition-colors duration-200 ${
                  showSearchInput || searchQuery
                    ? "text-black dark:text-white"
                    : "text-black/60 hover:text-black dark:text-white/60 dark:hover:text-white"
                }`}
              >
                <svg
                  xmlns="http://www.w3.org/2000/svg"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.5"
                  className="h-5 w-5"
                >
                  <circle cx="11" cy="11" r="7" />
                  <path strokeLinecap="round" d="M21 21l-4.35-4.35" />
                </svg>
              </button>
            </div>
          </nav>

          {/* A phone's search box: on its own line under the types, the full
              width of the page, sliding open as the row above does. × empties
              it and folds it away. */}
          <div
            ref={phoneSearchRef}
            className={`grid transition-[grid-template-rows] duration-300 ease-out sm:hidden ${
              showSearchInput ? "grid-rows-[1fr]" : "grid-rows-[0fr]"
            }`}
          >
            <div className="overflow-hidden">
              <div className="mx-5 mb-3 flex h-10 items-center gap-2.5 rounded-lg border border-black/15 px-3 dark:border-white/20">
                <svg
                  xmlns="http://www.w3.org/2000/svg"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.5"
                  aria-hidden
                  className="h-4 w-4 shrink-0 text-black/40 dark:text-white/40"
                >
                  <circle cx="11" cy="11" r="7" />
                  <path strokeLinecap="round" d="M21 21l-4.35-4.35" />
                </svg>
                <input
                  ref={phoneSearchInputRef}
                  type="search"
                  enterKeyHint="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="SEARCH BY NAME"
                  aria-label="Search by name"
                  tabIndex={showSearchInput ? 0 : -1}
                  className="min-w-0 flex-1 bg-transparent text-base tracking-wide text-black outline-none placeholder:text-xs placeholder:tracking-widest placeholder:text-black/35 dark:text-white dark:placeholder:text-white/35 [&::-webkit-search-cancel-button]:hidden"
                />
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery("")
                    setShowSearchInput(false)
                  }}
                  tabIndex={showSearchInput ? 0 : -1}
                  aria-label="Close search"
                  className="-mr-1 flex h-8 w-8 shrink-0 items-center justify-center text-black/45 transition-colors hover:text-black dark:text-white/45 dark:hover:text-white"
                >
                  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden className="h-4 w-4">
                    <path strokeLinecap="round" d="M6 6l12 12M18 6L6 18" />
                  </svg>
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* The pieces of the category that's open, swiped left and right to
          the ones beside it (components/SwipeTabs.tsx). Or, with none in the
          closet at all, how to start. */}
      {closetEmpty ? (
        <div className="no-scrollbar flex-1 overflow-y-auto">
          {!examplesPending && (
            <div className={`animate-fade-in-up mx-auto flex max-w-md flex-col items-center gap-5 px-6 pt-20 text-center sm:pt-28 ${clearsPhoneNav}`}>
              <p className="text-xs tracking-[0.3em] text-black/60 dark:text-white/60">BUILD YOUR FIRST LOOK</p>
              <p className="sentence text-balance text-black/55 dark:text-white/55">
                A shirt, pants and shoes you wear often are enough to start. Add the rest whenever you like.
              </p>
              <div className="flex flex-wrap justify-center gap-3">
                <button
                  type="button"
                  onClick={() => openAddForm()}
                  className="rounded-full bg-black px-5 py-2.5 text-[11px] tracking-[0.2em] text-white transition-opacity hover:opacity-85 dark:bg-white dark:text-black"
                >
                  ADD A PIECE
                </button>
                {sample && (
                  <button
                    type="button"
                    onClick={loadSampleCloset}
                    disabled={loadingSample}
                    title={`${countOf(sample.pieces, "piece")} and ${countOf(sample.outfits, "outfit")}, yours to sort, build with and delete`}
                    className="rounded-full border border-black/20 px-5 py-2.5 text-[11px] tracking-[0.2em] transition-colors hover:border-black/40 disabled:opacity-40 dark:border-white/20 dark:hover:border-white/40"
                  >
                    {loadingSample ? "LOADING…" : "LOAD SAMPLE CLOSET"}
                  </button>
                )}
              </div>
              {sampleError && (
                <p role="alert" className="sentence text-red-500">
                  {sampleError}
                </p>
              )}
            </div>
          )}
          {items !== undefined && <FirstLookLine look={firstLook(items, pendingUploads)} onAdd={openAddForm} />}
        </div>
      ) : (
        <SwipeTabs
          tabs={categories}
          at={activeCategory}
          onSwipe={(category) => {
            setLeftType(activeSubcategoryFilter)
            goTo(category)
            showTab(tabsRef.current, category)
          }}
        >
          {closetPage}
        </SwipeTabs>
      )}

      <PhoneNav current="wardrobe" add={{ label: "ADD ITEM", onClick: () => openAddForm() }} />

      {/* ADD ITEM. On a phone, a sheet that rises from the bottom edge, with
          a grabber to drag it back down by; on a wider screen, a card in the
          middle. Under its title (× closes it): CATEGORY, which opens the
          picker; a dashed box for the photo, which becomes the front and back
          once there's one; ADDITIONAL DETAILS, which folds open in place;
          and ADD ITEM, grey until there's a photo or a name to save. Always
          mounted (rather than conditionally rendered) so it can play an exit
          animation instead of just vanishing; it's invisible and
          non-interactive when closed. Clicking the backdrop closes it, and
          the form stops that click from bubbling up, so a click inside never
          does. ESC also closes it, wired up in the useEffect above. */}
      <div
        aria-hidden={!showAddForm}
        // Closed, it's still there to slide away: `inert` keeps the keyboard
        // out of it.
        inert={!showAddForm}
        onClick={leaveAddForm}
        className={`fixed inset-0 z-40 flex items-end justify-center bg-black/30 transition-opacity duration-200 sm:items-center sm:p-4 ${
          showAddForm ? "opacity-100" : "pointer-events-none opacity-0"
        }`}
      >
        {photoTutorial && (
          <FirstPhotoTutorial
            open={showAddForm}
            first={!ownPiece}
            onTakePhoto={() => {
              pastPhotos()
              frontPhotoInput.current?.click()
            }}
            onSkip={pastPhotos}
            onClose={leaveAddForm}
          />
        )}
        {/* Hidden, not taken away, while the tutorial stands in for it, so its
            photo input is there for ADD FIRST PHOTO to open. */}
        <form
          onSubmit={handleAddItem}
          onClick={(e) => e.stopPropagation()}
          role="dialog"
          aria-modal="true"
          aria-labelledby="add-item-title"
          style={addSheetDrag.style}
          className={`${photoTutorial ? "hidden" : "flex"} ${addSheetClass(showAddForm)}`}
        >
          {/* The top, which a phone's sheet is dragged down by. */}
          <div {...addSheetDrag.handle} className="-mx-5 -mt-2.5 flex touch-none flex-col gap-3 px-5 pt-2.5 select-none sm:m-0 sm:touch-auto sm:p-0 sm:select-auto">
            <SheetGrabber />
            <div className="relative flex min-h-9 items-center justify-center">
              <h2 id="add-item-title" className="text-sm tracking-[0.2em]">
                ADD ITEM
              </h2>
              <button
                type="button"
                onClick={leaveAddForm}
                aria-label="Close"
                className="absolute -right-2 flex h-10 w-10 items-center justify-center rounded-full text-black/80 transition-colors hover:bg-black/5 hover:text-black dark:text-white/80 dark:hover:bg-white/10 dark:hover:text-white"
              >
                <CloseIcon className="h-5 w-5" />
              </button>
            </div>
          </div>

          {/* What the piece is; tapping it opens the picker below. It starts
              on the tab you're on with the type you last added there (see
              openAddForm), and AI checks the photo against it (see
              startCategoryCheck). */}
          <button
            type="button"
            onClick={() => setAddPickerOpen((open) => !open)}
            aria-expanded={addPickerOpen}
            aria-controls="add-item-picker"
            className="flex min-h-11 items-center justify-between gap-4 border-b border-black/10 text-left dark:border-white/10"
          >
            <span className="flex min-w-0 flex-col gap-0.5 py-1.5">
              <span className="text-[11px] tracking-[0.16em] text-black/55 dark:text-white/55">CATEGORY</span>
              {categorySuggested && <span className="sentence text-[12px] text-black/50 dark:text-white/50">Suggested. Tap to change.</span>}
            </span>
            <span className="flex max-w-[68%] shrink-0 items-center gap-2.5 text-[11px] tracking-[0.16em]">
              <span className="truncate">
                {categoryDisplayName(newItemCategory)} / {newItemSubcategory}
              </span>
              <ChevronDownIcon
                className={`h-3.5 w-3.5 shrink-0 transition-transform duration-200 ${addPickerOpen ? "rotate-180" : ""}`}
              />
            </span>
          </button>

          {addPickerOpen && (
            <div
              id="add-item-picker"
              className="animate-fade-in -mt-2 rounded-xl border border-black/10 dark:border-white/10"
            >
              <div className="flex flex-wrap gap-1.5 border-b border-black/10 p-3 dark:border-white/10">
                {categories.map((category) => {
                  const active = category === newItemCategory
                  return (
                    <button
                      key={category}
                      type="button"
                      aria-pressed={active}
                      onClick={() => chooseAddCategory(category)}
                      className={`rounded-full px-2.5 py-1 text-[10px] tracking-widest transition-colors duration-150 ${
                        active
                          ? "bg-black text-white dark:bg-neutral-200 dark:text-black"
                          : "text-black/50 hover:text-black dark:text-white/50 dark:hover:text-white"
                      }`}
                    >
                      {categoryDisplayName(category)}
                    </button>
                  )
                })}
              </div>
              {/* Each type with its silhouette (pickerIcon in
                  ./closetCatalog.ts), as a reference for what goes where.
                  Picking one closes the picker. */}
              <ul className="max-h-60 overflow-y-auto py-1">
                {subcategoryOptions[newItemCategory].map((subcategory) => {
                  const icon = pickerIcon(newItemCategory, subcategory)
                  const active = subcategory === newItemSubcategory
                  return (
                    <li key={subcategory}>
                      <button
                        type="button"
                        aria-pressed={active}
                        onClick={() => {
                          setNewItemSubcategory(subcategory)
                          setCategorySuggested(false)
                          setAddPickerOpen(false)
                        }}
                        className="flex w-full items-center gap-3 px-4 py-2 text-left transition-colors hover:bg-black/[0.03] dark:hover:bg-white/5"
                      >
                        <span className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-md border border-black/10 bg-neutral-50 p-1 dark:border-white/10 dark:bg-neutral-800">
                          {/* Black silhouettes, so dark mode turns them
                              white to keep them legible. */}
                          {icon && <img src={icon} alt="" className="h-full w-full object-contain dark:invert" />}
                        </span>
                        <span
                          className={`flex-1 text-xs tracking-widest ${
                            active ? "" : "text-black/60 dark:text-white/60"
                          }`}
                        >
                          {subcategory}
                        </span>
                        {active && <CheckIcon className="h-4 w-4 shrink-0" />}
                      </button>
                    </li>
                  )
                })}
              </ul>
            </div>
          )}

          {/* Behind the photo rows. On a phone these offer the camera as well
              as the photo library. Emptied after each pick, so picking the
              same file again still counts. */}
          <input
            ref={frontPhotoInput}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0]
              e.target.value = ""
              if (file) {
                setFrontImageFile(file)
                startCategoryCheck(file)
              }
            }}
          />
          <input
            ref={backPhotoInput}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0]
              e.target.value = ""
              if (file) setBackImageFile(file)
            }}
          />

          {/* The photo: a dashed box to take or pick one, then the front and
              the back, which is optional, side by side. */}
          {frontImageFile ? (
            <div className="grid grid-cols-2 gap-3">
              <PhotoTile
                label="FRONT"
                preview={frontPreviewUrl}
                sub="Tap to change"
                onClick={() => frontPhotoInput.current?.click()}
              />
              <PhotoTile
                label="BACK"
                preview={backPreviewUrl}
                sub={backImageFile ? "Tap to change" : "Optional"}
                onClick={() => backPhotoInput.current?.click()}
                onRemove={backImageFile ? () => setBackImageFile(null) : undefined}
                removeLabel="Remove back photo"
              />
            </div>
          ) : (
            <button
              type="button"
              onClick={() => frontPhotoInput.current?.click()}
              className="flex flex-col items-center justify-center gap-1.5 rounded-2xl border border-dashed border-black/25 px-4 py-8 text-center transition-colors duration-150 hover:border-black/45 hover:bg-black/[0.02] dark:border-white/25 dark:hover:border-white/45 dark:hover:bg-white/[0.03]"
            >
              <CameraIcon className="mb-2 h-7 w-7 text-black/75 dark:text-white/75" />
              <span className="text-[13px] font-medium tracking-[0.2em]">ADD A PHOTO</span>
              <span className="sentence text-black/55 dark:text-white/55">Take a photo or choose from your library</span>
            </button>
          )}

          {/* Everything else, all optional, folded until it's asked for: a
              photo alone is enough to save. */}
          <div className="border-y border-black/10 dark:border-white/10">
            <button
              type="button"
              onClick={() => setAddDetailsOpen((open) => !open)}
              aria-expanded={addDetailsOpen}
              aria-controls="add-item-details"
              className="group flex min-h-[72px] w-full items-center gap-4 py-4 text-left"
            >
              <PencilIcon className="h-5 w-5 shrink-0 text-black/75 dark:text-white/75" />
              <span className="min-w-0 flex-1">
                <span className="block text-[13px] tracking-[0.16em]">ADDITIONAL DETAILS</span>
                {/* What's been filled in so far, so it shows even folded. */}
                <span className="mt-1.5 line-clamp-2 text-[10px] leading-relaxed tracking-[0.12em] break-words text-black/50 dark:text-white/50">
                  {[newItemName, materialHint, silhouetteHint, itemValue]
                    .map((value) => value.trim())
                    .filter(Boolean)
                    .join(" · ") || "OPTIONAL: NAME, MATERIAL, FIT AND PRICE"}
                </span>
              </span>
              <ChevronRightIcon
                className={`h-4 w-4 shrink-0 text-black/45 transition-transform duration-200 dark:text-white/45 ${
                  addDetailsOpen ? "rotate-90" : "group-hover:translate-x-0.5"
                }`}
              />
            </button>

            {/* Folds with a grid-rows transition, like the TYPE row above
                the grid. `inert` while folded, so tabbing skips the hidden
                fields. */}
            <div
              id="add-item-details"
              inert={!addDetailsOpen}
              className={`grid transition-[grid-template-rows] duration-300 ease-out ${
                addDetailsOpen ? "grid-rows-[1fr]" : "grid-rows-[0fr]"
              }`}
            >
              <div className="overflow-hidden">
                  <div className="flex flex-col gap-4 pb-5 text-[10px] tracking-widest text-black/60 dark:text-white/60">
                    <label className="flex flex-col gap-1.5">
                      <span>
                        NAME <Optional />
                      </span>
                      <input
                        value={newItemName}
                        onChange={(e) => setNewItemName(e.target.value)}
                        placeholder="Grey Adidas Shirt"
                        className={detailField}
                      />
                    </label>

                    {/* Hints for the AI's analysis rather than answers shown
                        as-is (see materialHint in convex/schema.ts). */}
                    <div className="grid grid-cols-2 gap-3">
                      <label className="flex min-w-0 flex-col gap-1.5">
                        <span className="whitespace-nowrap">
                          MATERIAL <Optional />
                        </span>
                        <input
                          value={materialHint}
                          onChange={(e) => setMaterialHint(e.target.value)}
                          placeholder="Cotton, denim"
                          className={detailField}
                        />
                      </label>
                      <label className="flex min-w-0 flex-col gap-1.5">
                        <span className="whitespace-nowrap">
                          SILHOUETTE <Optional />
                        </span>
                        <input
                          value={silhouetteHint}
                          onChange={(e) => setSilhouetteHint(e.target.value)}
                          placeholder="Oversized, slim"
                          className={detailField}
                        />
                      </label>
                    </div>

                    <label className="flex flex-col gap-1.5">
                      <span>
                        PRICE <Optional />
                      </span>
                      <input
                        value={itemValue}
                        onChange={(e) => setItemValue(typedPrice(e.target.value))}
                        onBlur={() => setItemValue(priceText(itemValue))}
                        placeholder="$67"
                        className={detailField}
                      />
                    </label>

                    {/* The AI clean-up of the photos into product shots (see
                        app/photoPipeline.ts). When it can't run, the piece
                        keeps its plain cut-out. */}
                    {ENHANCE_ENABLED && (
                      <div className="flex flex-col gap-2 border-t border-black/10 pt-4 dark:border-white/10">
                        {/* With AI off it's off too, and turning it on asks. */}
                        <SwitchRow
                          label="ENHANCE PHOTOS"
                          checked={enhancePhotos && !aiOff}
                          onChange={async (on) => setEnhancePhotos(on && (!aiOff || (await askForAi("pressed"))))}
                        />
                        <EnhancesLeft on={showAddForm && enhancePhotos && !aiOff} />
                      </div>
                    )}
                  </div>
              </div>
            </div>
          </div>

          {/* Grey until there's something to save: a photo, or at least a
              name. */}
          <button
            type="submit"
            disabled={!canSaveNewItem || isSubmitting || checkingBeforeSave}
            className={`min-h-12 rounded-xl text-xs tracking-[0.2em] transition-colors duration-150 ${
              canSaveNewItem
                ? "bg-black text-white disabled:opacity-60 dark:bg-neutral-200 dark:text-black"
                : "bg-[#8c8c8c] text-white dark:bg-[#7a7a7a] dark:text-black"
            }`}
          >
            {isSubmitting ? "UPLOADING..." : checkingBeforeSave ? "CHECKING…" : "ADD ITEM"}
          </button>
        </form>
      </div>

      {/* SWITCHED TO ..., over the Add Item modal, when AI saw a different
          category or type in the front photo than the pill said, and switched
          it (see startCategoryCheck). OK keeps the switch, and so does ESC;
          REVERT puts back what it said. Clicking around it does nothing, so
          the form can't be saved past it by accident. */}
      {showAddForm && categorySwitch && revertWord && (
        <div className="animate-fade-in fixed inset-0 z-50 flex items-center justify-center bg-black/20 p-4">
          <div
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="category-check-title"
            aria-describedby="category-check-detail"
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                e.preventDefault()
                answerCategorySwitch(false)
              }
            }}
            className="flex w-[360px] max-w-full flex-col gap-5 rounded-2xl border border-black/5 bg-white p-6 shadow-lg dark:border-white/10 dark:bg-neutral-900"
          >
            <div className="flex flex-col gap-2">
              <h3 id="category-check-title" className="text-xs tracking-widest">
                SWITCHED TO {categoryDisplayName(categorySwitch.to.category)} / {categorySwitch.to.subcategory}
              </h3>
              <p
                id="category-check-detail"
                className="sentence text-black/60 dark:text-white/60"
              >
                The photo looks like {categoryDisplayName(categorySwitch.to.category)} / {categorySwitch.to.subcategory}, so it&apos;s
                going there instead of {categoryDisplayName(categorySwitch.from.category)} / {categorySwitch.from.subcategory}.
              </p>
            </div>
            <div className="flex gap-3">
              <button
                type="button"
                autoFocus
                onClick={() => answerCategorySwitch(false)}
                className="flex-1 rounded-lg bg-black py-2 text-xs tracking-widest text-white dark:bg-neutral-200 dark:text-black"
              >
                OK
              </button>
              <button
                type="button"
                onClick={() => answerCategorySwitch(true)}
                className="flex-1 rounded-lg border border-black/10 py-2 text-xs tracking-widest dark:border-white/10"
              >
                REVERT TO {revertWord}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* IS THIS ...?, over the Add Item modal, for a fragrance saved without
          a name (see continueSave). YES saves it under the name read off the
          bottle; NO, or a bottle AI couldn't name, asks for the name instead,
          and SKIP saves it without one. ESC goes back to the form, unsaved. */}
      {showAddForm && fragranceQuestion && (
        <div className="animate-fade-in fixed inset-0 z-50 flex items-center justify-center bg-black/20 p-4">
          <div
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="fragrance-question-title"
            aria-describedby="fragrance-question-detail"
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                e.preventDefault()
                setFragranceQuestion(null)
              }
            }}
            className="flex w-[360px] max-w-full flex-col gap-5 rounded-2xl border border-black/5 bg-white p-6 shadow-lg dark:border-white/10 dark:bg-neutral-900"
          >
            {!fragranceQuestion.typing && fragranceQuestion.guess ? (
              <>
                <div className="flex flex-col gap-2">
                  <h3 id="fragrance-question-title" className="text-xs tracking-widest uppercase">
                    IS THIS {fragranceQuestion.guess.name}?
                  </h3>
                  <p
                    id="fragrance-question-detail"
                    className="sentence text-black/60 dark:text-white/60"
                  >
                    {fragranceQuestion.guess.versions.length === 0
                      ? "Read from the bottle. YES names it that and looks up its notes and performance."
                      : fragranceQuestion.guess.likely
                        ? "The label seems to say which one. Check it: these share a bottle but smell and last differently."
                        : "Which one? These share a bottle but smell and last differently."}
                  </p>
                </div>
                {/* The versions that share the bottle, by what follows the
                    fragrance's name ("ELIXIR"); the one the label showed, if
                    any, starts picked. */}
                {fragranceQuestion.guess.versions.length > 0 && (
                  <div role="group" aria-label="Version" className="flex flex-wrap gap-2">
                    {fragranceQuestion.guess.versions.map((version, index) => {
                      const picked = fragranceQuestion.chosen === version
                      const label = version.slice(fragranceQuestion.guess!.name.length).trim() || version
                      return (
                        <button
                          key={version}
                          type="button"
                          aria-pressed={picked}
                          // With none picked YES can't take focus, so the
                          // first version does, which keeps ESC working.
                          autoFocus={index === 0 && !fragranceQuestion.chosen}
                          onClick={() => setFragranceQuestion({ ...fragranceQuestion, chosen: version })}
                          className={`rounded-full border px-3 py-1.5 text-[10px] tracking-widest uppercase transition-colors duration-150 ${
                            picked
                              ? "border-black bg-black text-white dark:border-neutral-200 dark:bg-neutral-200 dark:text-black"
                              : "border-black/15 text-black/60 hover:border-black/40 hover:text-black dark:border-white/15 dark:text-white/60 dark:hover:border-white/40 dark:hover:text-white"
                          }`}
                        >
                          {label}
                        </button>
                      )
                    })}
                  </div>
                )}
                <div className="flex gap-3">
                  <button
                    type="button"
                    autoFocus={fragranceQuestion.guess.versions.length === 0 || !!fragranceQuestion.chosen}
                    disabled={fragranceQuestion.guess.versions.length > 0 && !fragranceQuestion.chosen}
                    onClick={() =>
                      answerFragranceQuestion(
                        fragranceQuestion.guess!.versions.length > 0
                          ? fragranceQuestion.chosen
                          : fragranceQuestion.guess!.name
                      )
                    }
                    className="flex-1 rounded-lg bg-black py-2 text-xs tracking-widest text-white disabled:opacity-40 dark:bg-neutral-200 dark:text-black"
                  >
                    YES
                  </button>
                  <button
                    type="button"
                    onClick={() => setFragranceQuestion({ ...fragranceQuestion, typing: true })}
                    className="flex-1 rounded-lg border border-black/10 py-2 text-xs tracking-widest dark:border-white/10"
                  >
                    NO
                  </button>
                </div>
              </>
            ) : (
              <form
                onSubmit={(e) => {
                  e.preventDefault()
                  if (fragranceQuestion.typed.trim()) answerFragranceQuestion(fragranceQuestion.typed.trim())
                }}
                className="flex flex-col gap-5"
              >
                <div className="flex flex-col gap-2">
                  <h3 id="fragrance-question-title" className="text-xs tracking-widest">
                    WHICH FRAGRANCE IS IT?
                  </h3>
                  <p
                    id="fragrance-question-detail"
                    className="sentence text-black/60 dark:text-white/60"
                  >
                    {fragranceQuestion.guess ? "" : "It couldn't be told from the bottle. "}Type its brand and name, and its notes and performance
                    are looked up for that.
                  </p>
                </div>
                <input
                  autoFocus
                  aria-label="Fragrance name"
                  value={fragranceQuestion.typed}
                  onChange={(e) => setFragranceQuestion({ ...fragranceQuestion, typed: e.target.value })}
                  placeholder="Dior Sauvage Elixir"
                  className={detailField}
                />
                <div className="flex gap-3">
                  <button
                    type="submit"
                    disabled={!fragranceQuestion.typed.trim()}
                    className="flex-1 rounded-lg bg-black py-2 text-xs tracking-widest text-white disabled:opacity-40 dark:bg-neutral-200 dark:text-black"
                  >
                    SAVE
                  </button>
                  <button
                    type="button"
                    onClick={() => answerFragranceQuestion(null)}
                    className="flex-1 rounded-lg border border-black/10 py-2 text-xs tracking-widest dark:border-white/10"
                  >
                    SKIP
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {itemPendingDelete && (
        <DeletePopup
          what="PIECE"
          name={itemPendingDelete.name ?? itemPendingDelete.code}
          example={itemPendingDelete.example === true}
          deleting={isDeletingItem}
          onDelete={handleConfirmDeleteFromGrid}
          onCancel={() => setItemPendingDelete(null)}
        />
      )}
      {/* A tile's ••• on a phone, and its SHARE PIECE. */}
      {optionsFor && (
        <PieceOptions
          name={optionsFor.name ?? optionsFor.code}
          shared={optionsFor.shareToken !== undefined}
          onShare={() => setSharingItem(optionsFor._id)}
          onEdit={() => router.push(editPieceHref(optionsFor))}
          onDelete={() => setItemPendingDelete(optionsFor)}
          onClose={() => setOptionsFor(null)}
        />
      )}
      {sharing && (
        <PieceShareDialog
          id={sharing._id}
          title={sharing.name ?? sharing.code}
          token={sharing.shareToken}
          price={sharing.itemValue}
          sharePrice={sharing.sharePrice === true}
          onClose={() => setSharingItem(null)}
        />
      )}
      {/* This page's small tutorial (components/Tips.tsx), out of the way
          while ADD ITEM's sheet is up. */}
      {!showAddForm && <Tips page="closet" />}
    </main>
  )
}

export default function HomePage() {
  return (
    <Suspense fallback={null}>
      <HomePageContent />
    </Suspense>
  )
}