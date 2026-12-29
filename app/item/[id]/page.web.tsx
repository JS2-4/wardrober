"use client"

import { Suspense, useEffect, useRef, useState, useSyncExternalStore, ViewTransition, type CSSProperties } from "react"
import Link from "next/link"
import { useRouter, useSearchParams } from "next/navigation"
import { ConvexError } from "convex/values"
import { useDeviceMutation, useDeviceQuery } from "@/contexts/device"
import { WhereItGoes } from "@/components/WhereItGoes"
import { useAiAction, useAskForAi } from "@/components/AiPermission"
import { api } from "@/convex/_generated/api"
import { Id } from "@/convex/_generated/dataModel"
import { ENHANCE_ENABLED, enhanceSavedPhoto, processPhoto, reasonOf } from "../../photoPipeline"
import { useObjectUrl } from "../../useObjectUrl"
import { categoryDisplayName, type Category, categories, subcategoryOptions, colorOptions, categoryColorOptions, shadeHex, formatDate, colorWords, titleCase, pairWords } from "./pieceInfo"
import { isFragrance, WHEN_TO_APPLY_CATEGORIES, FragrancePanel } from "./fragrance"
import { type PhotoSide, PhotoVersionControls, editField, editPillOn, editPillOff, EditSwitch, PieceTile, DetailRow, detailsHeading, detailsNote, ChevronIcon, BarsIcon, fadeWhenMoreBelow } from "./parts"
import { DETAILS_TABS, subscribeToHash, currentHash, showDetails, hideDetails } from "./detailsNav"
import { Tips } from "@/components/Tips"
import { AddIcon, ShareIcon } from "@/components/icons"
import { PieceShareDialog } from "./PieceShareDialog"
import { backPath } from "../../pieceHref"
import { Skeleton } from "@/components/Skeleton"
import { EnhancesLeft } from "@/components/EnhancesLeft"
import { useWhich } from "../../address"

// Photo processing — background removal, the free colour clean-up, framing,
// and the optional AI clean-up — lives in app/photoPipeline.ts, shared with
// the closet's Add Item form.

// Where an ANALYZE WITH AI button is: under a fragrance's notes, where a
// piece's chips will go, and in DETAILS.
type AnalyzeSpot = "fragrance" | "chips" | "details"

// ---- the window, for the wide layout --------------------------------------
// From 1024px wide the page is laid out as the PIECE DETAILS mockup is: the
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
const windowWidth = () => window.innerWidth
const windowHeight = () => window.innerHeight

function ItemDetailPageContent() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const id = useWhich("id") as Id<"items">
  const previewImageUrl = searchParams.get("img")

  const item = useDeviceQuery(api.items.getItem, { id })
  const analyzeItem = useAiAction(api.analyze.analyzeItem, "pressed")
  const deleteItem = useDeviceMutation(api.items.deleteItem)
  const updateItem = useDeviceMutation(api.items.updateItem)
  const generateUploadUrl = useDeviceMutation(api.items.generateUploadUrl)
  const enhancePhoto = useAiAction(api.enhance.enhancePhoto, "pressed")
  const askForAi = useAskForAi()
  const aiOff = useDeviceQuery(api.aiChoice.mine)?.on === false
  const setEnhancedPhoto = useDeviceMutation(api.items.setEnhancedPhoto)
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
  // The dot named beside COLOR on a phone.
  const [activeDot, setActiveDot] = useState(0)
  const allItems = useDeviceQuery(api.items.getAllItems)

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

  // PIECE DETAILS, when open, and on which tab.
  const hash = useSyncExternalStore(subscribeToHash, currentHash, () => "")
  const openTab = DETAILS_TABS.find((tab) => tab.key === hash)?.key ?? null
  const detailsOpen = openTab !== null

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
  // Whether newly chosen photos get the AI clean-up on SAVE — the edit menu's
  // twin of ENHANCE PHOTOS in the Add Item form, and on by default like it.
  const [editEnhance, setEditEnhance] = useState(true)
  // The per-photo controls under each preview act straight away rather than
  // on SAVE (see PhotoVersionControls), so each side tracks its own work.
  const [photoBusy, setPhotoBusy] = useState<Record<PhotoSide, boolean>>({ front: false, back: false })
  const [photoError, setPhotoError] = useState<Record<PhotoSide, string | null>>({ front: null, back: null })

  // The back photo goes first when the piece has one and it's been put first
  // (FIRST PHOTO in the edit menu), here and on its closet tile.
  const backFirst = item?.backFirst === true && !!item.backImageUrl
  // The photo that goes first. While the real item is still loading, fall
  // back to the image URL passed in from the grid tile (the tile's photo,
  // which is this one) so the shared-element morph has something to match
  // against right away. Once the Convex query resolves, the item's own URL
  // takes over (it'll be the same image, just from the authoritative source).
  const displayImageUrl = (backFirst ? item?.backImageUrl : item?.frontImageUrl) ?? previewImageUrl ?? undefined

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
  // the back's been put first.
  const photos: { side: PhotoSide; url: string }[] = []
  if (displayImageUrl) photos.push({ side: backFirst ? "back" : "front", url: displayImageUrl })
  const secondImageUrl = backFirst ? item?.frontImageUrl : item?.backImageUrl
  if (secondImageUrl) photos.push({ side: backFirst ? "front" : "back", url: secondImageUrl })
  const shownPhoto = Math.min(photoIndex, Math.max(0, photos.length - 1))

  function handlePhotoPointerDown(e: React.PointerEvent<HTMLDivElement>) {
    photoSwipe.current = { x: e.clientX, pointer: e.pointerId }
  }

  function handlePhotoPointerUp(e: React.PointerEvent<HTMLDivElement>) {
    const start = photoSwipe.current
    photoSwipe.current = null
    if (!start || start.pointer !== e.pointerId || photos.length < 2) return
    const dx = e.clientX - start.x
    if (Math.abs(dx) < 40) return
    // Round and round: swiping on from the last photo comes back to the
    // first, and back from the first goes to the last.
    setPhotoIndex((shownPhoto + (dx < 0 ? 1 : -1) + photos.length) % photos.length)
  }

  // The chips under the name: the silhouette, a phrase at a time, then the
  // material.
  // The silhouette, a phrase at a time, and the material: chips on a phone.
  // A wide screen has the material after the colour instead (see the
  // mockup), so its chip is the last, and phone-only.
  const silhouetteChips = item ? (item.silhouette ?? "").split(",").map((part) => part.trim()).filter(Boolean) : []
  const material = item?.material?.trim() || null
  const chips = material ? [...silhouetteChips, material] : silhouetteChips

  // STYLE WITH → From your wardrobe: the closet's other kinds of piece in any
  // of this one's complementary colours. The strongest pairings come first,
  // and one of each kind before any second of a kind, so four tiles show
  // four different things where the closet allows.
  const tierRank: Record<string, number> = { EXCELLENT: 3, STRONG: 2, GOOD: 1 }
  const pairingColors = new Map(
    (item?.complementaryColors ?? []).map((color) => [color.name.toUpperCase(), tierRank[color.tier ?? ""] ?? 1])
  )
  const scoredPairs = (allItems ?? [])
    .filter(
      (other) =>
        item &&
        other._id !== item._id &&
        other.category !== item.category &&
        !isFragrance(other.category, other.subcategory)
    )
    .map((other) => {
      const colors = other.colors?.length ? other.colors : other.primaryColor ? [other.primaryColor] : []
      return { other, score: Math.max(0, ...colors.map((color) => pairingColors.get(color.name.toUpperCase()) ?? 0)) }
    })
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score)
  const pairedKinds = new Set<string>()
  const firstOfKind: typeof scoredPairs = []
  const moreOfKind: typeof scoredPairs = []
  for (const entry of scoredPairs) {
    if (pairedKinds.has(entry.other.category)) moreOfKind.push(entry)
    else {
      pairedKinds.add(entry.other.category)
      firstOfKind.push(entry)
    }
  }
  const wardrobePairs = [...firstOfKind, ...moreOfKind].map((entry) => entry.other)
  const pairColors = item?.complementaryColors ?? []
  const fragrance = item ? isFragrance(item.category, item.subcategory) : false

  // COLOR on a phone: the piece's own colours, ringed when picked, then the
  // colours that go with it, five dots in all. The picked one is named
  // beside COLOR; it starts on the piece's main colour.
  const colorDots = [
    ...displayColors.slice(0, 3).map((color, index) => ({
      hex: index === 0 ? shadeHex(color.hex, item?.colorShade) : color.hex,
      words: colorWords(color.name, index === 0 ? item?.colorShade : undefined),
    })),
    ...pairColors
      .slice(0, Math.max(0, 5 - Math.min(3, displayColors.length)))
      .map((color) => ({ hex: color.hex, words: `${titleCase(color.name)} · ${pairWords(color.tier)}` })),
  ]
  const shownDot = Math.min(activeDot, colorDots.length - 1)

  // BUILD OUTFIT WITH THIS PIECE is for the pieces the outfit builder has a
  // row for.
  const inBuilder = item
    ? ["SHIRTS", "PANTS", "SHOES", "OUTERWEAR"].includes(item.category) ||
      (item.category === "ACCESSORIES" && ["HATS", "JEWELRY", "BAGS"].includes(item.subcategory ?? ""))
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
  // then the edit menu, then PIECE DETAILS, and only falls through to
  // leaving the page entirely if none of those are open. Computed above the
  // `item === null` early return below since hooks can't be called
  // conditionally.
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key !== "Escape") return
      if (sharing) {
        setSharing(false)
      } else if (showDeleteConfirm) {
        setShowDeleteConfirm(false)
      } else if (showEditForm) {
        setShowEditForm(false)
      } else if (detailsOpen) {
        hideDetails()
      } else {
        router.push(closeHref)
      }
    }
    document.addEventListener("keydown", handleKeyDown)
    return () => document.removeEventListener("keydown", handleKeyDown)
  }, [sharing, showDeleteConfirm, showEditForm, detailsOpen, closeHref, router])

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
    setEditEnhance(true)
    setPhotoError({ front: null, back: null })
    setShowEditForm(true)
  }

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
  // has them at the foot of the page.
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

  // Cleans up the photo that's already saved on one side, from its plain
  // original when it has one — a second clean-up starts from the real photo,
  // never from the first clean-up's output — and puts the result on show.
  async function handleEnhanceSaved(side: PhotoSide) {
    if (!item) return
    const source =
      side === "front"
        ? (item.frontOriginalImageUrl ?? item.frontImageUrl)
        : (item.backOriginalImageUrl ?? item.backImageUrl)
    if (!source) return
    setPhotoBusy((prev) => ({ ...prev, [side]: true }))
    setPhotoError((prev) => ({ ...prev, [side]: null }))
    try {
      const enhancedImageId = await enhanceSavedPhoto(source, {
        category: editCategory,
        subcategory: editSubcategory,
        side: side === "front" ? "FRONT" : "BACK",
        enhancePhoto,
        generateUploadUrl,
      })
      await setEnhancedPhoto({ id, side, enhancedImageId })
    } catch (err) {
      // Read the message out before the updater closes over it: capturing a
      // catch binding inside a closure trips an invariant in the React
      // Compiler, which then skips linting this whole component.
      const message = reasonOf(err)
      setPhotoError((prev) => ({ ...prev, [side]: message }))
    }
    // After the try rather than in a finally: the catch above never rethrows,
    // so this always runs, and the React Compiler can't yet handle finally.
    setPhotoBusy((prev) => ({ ...prev, [side]: false }))
  }

  async function handleShowVersion(side: PhotoSide, version: "ORIGINAL" | "ENHANCED") {
    setPhotoError((prev) => ({ ...prev, [side]: null }))
    try {
      await showPhotoVersion({ id, side, version })
    } catch (err) {
      // Read the message out before the updater closes over it: capturing a
      // catch binding inside a closure trips an invariant in the React
      // Compiler, which then skips linting this whole component.
      const message = reasonOf(err)
      setPhotoError((prev) => ({ ...prev, [side]: message }))
    }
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
    try {
      const photoOptions = {
        enhance: ENHANCE_ENABLED && editEnhance && !aiOff,
        category: editCategory,
        subcategory: editSubcategory,
        enhancePhoto,
        generateUploadUrl,
      }
      const front = editFrontImageFile ? await processPhoto(editFrontImageFile, { ...photoOptions, side: "FRONT" }) : undefined
      const back = editBackImageFile ? await processPhoto(editBackImageFile, { ...photoOptions, side: "BACK" }) : undefined

      await updateItem({
        id,
        category: editCategory,
        subcategory: editSubcategory,
        name: editName || undefined,
        colors: editColors.length > 0 ? editColors : undefined,
        colorShade: editColorShade || undefined,
        frontImageId: front?.imageId,
        backImageId: back?.imageId,
        frontOriginalImageId: front?.originalImageId,
        frontEnhancedImageId: front?.enhancedImageId,
        backOriginalImageId: back?.originalImageId,
        backEnhancedImageId: back?.enhancedImageId,
        materialHint: editMaterialHint || undefined,
        silhouetteHint: editSilhouetteHint || undefined,
        itemValue: editItemValue || undefined,
        // Always sent, so emptying the field clears it.
        brand: editBrand,
        size: editSize,
        needsFlip: editCategory === "SHOES" ? editNeedsFlip : undefined,
        // The back can only go first when there is one.
        backFirst: editBackFirst && (back !== undefined || item?.backImageUrl != null),
        // Only sent for fragrances, so editing a shirt never touches this.
        // All three fields empty sends null, which clears stored notes — that
        // way emptying the fields is a real "remove these" action rather than
        // silently leaving the old pyramid in place.
        fragranceNotes: isFragrance(editCategory, editSubcategory)
          ? editedFragranceNotes
          : undefined,
      })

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
      {/* Height is pinned explicitly rather than left to size itself from
          content, because this header's children (icon buttons) are shorter
          than the grid page's, so content-sizing makes the two pages' headers
          different heights — and they have to match, or the header visibly
          jumps during the shared-element transition between the pages.

          The grid header (app/page.tsx) is pinned to this SAME literal, so
          the only way they can drift apart is if someone edits one and not
          the other.

          On a wide screen the × and the edit and delete buttons line up with
          the edges of the layout below. On a phone it's the bar over the
          photo: ‹ back to the closet, and no title until PIECE DETAILS is
          open, when ‹ goes back to the piece. */}
      <header className="h-[72px] shrink-0">
        <div className="relative mx-auto flex h-full w-full items-center justify-between px-3 lg:max-w-[var(--layout-width)] lg:px-[var(--layout-gutter)]">
          {detailsOpen && (
            <button
              type="button"
              onClick={hideDetails}
              data-back
              aria-label="Back to the piece"
              className="z-10 flex h-11 w-11 items-center justify-center text-black/70 hover:text-black lg:hidden dark:text-white/70 dark:hover:text-white"
            >
              <ChevronIcon direction="left" className="h-6 w-6" />
            </button>
          )}
          <Link
            href={closeHref}
            data-back
            aria-label="Close"
            className={`z-10 h-11 w-11 items-center justify-center text-black/70 hover:text-black lg:-ml-3 dark:text-white/70 dark:hover:text-white ${
              detailsOpen ? "hidden lg:flex" : "flex"
            }`}
          >
            <ChevronIcon direction="left" className="h-6 w-6 lg:hidden" />
            <span aria-hidden className="hidden text-[22px] leading-none lg:inline">
              ×
            </span>
          </Link>

          <span
            className={`pointer-events-none absolute inset-x-0 text-center text-[12px] tracking-[0.2em] text-black/70 lg:text-[11px] lg:tracking-[0.3em] lg:text-black/50 dark:text-white/70 dark:lg:text-white/50 ${
              detailsOpen ? "" : "hidden lg:block"
            }`}
          >
            PIECE DETAILS
          </span>

          <div className="z-10 flex items-center lg:-mr-3 lg:gap-2">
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

      {/* A phone: the photo, then everything about the piece under it, in
          one scrolling page. A wide screen: the photo card on the left and
          the details on the right, laid out as on a 1440x829 window, and
          shrunk to fit a smaller one (see DESIGN_WIDTH). The lg: sizes inside
          are that window's pixels. */}
      <div className="no-scrollbar min-h-0 flex-1 overflow-y-auto lg:flex lg:justify-center">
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
                back comes to the front again). A card on a wide screen; on a phone
                the photo sits on the page itself. */}
            <div
              data-swipes={photos.length > 1}
              onPointerDown={handlePhotoPointerDown}
              onPointerUp={handlePhotoPointerUp}
              onPointerCancel={() => {
                photoSwipe.current = null
              }}
              className="relative aspect-[4/3] max-h-[440px] w-full touch-pan-y select-none overflow-hidden lg:aspect-auto lg:h-[var(--card-height)] lg:max-h-none lg:rounded-[12px] lg:border lg:border-black/10 lg:bg-neutral-50 dark:lg:border-white/10 dark:lg:bg-[#141414]"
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
                photos.map((photo, index) => {
                  const image = (
                    <div
                      className={`absolute inset-0 flex items-center justify-center px-[12%] pb-[12%] pt-[2%] transition-opacity duration-300 lg:p-[11%] ${
                        index === shownPhoto ? "opacity-100" : "pointer-events-none opacity-0"
                      }`}
                    >
                      {/* Footwear gets a horizontal flip when needsFlip was set
                          by the AI analysis, so every shoe reads as pointing
                          right — the same flip as its closet tile. */}
                      {/* 10% over the space it's given on a phone, so only
                          its own transparent margin (12% all round, from
                          cropToContent) goes past it. On a wide screen 24%
                          over (1 / 0.806), so the piece itself fills the
                          space inside the 11% padding: 78% of the card
                          along its longer side, clear of the bars. */}
                      <img
                        src={photo.url}
                        alt={`${item?.name ?? item?.code ?? "Item"}${photo.side === "back" ? " (back)" : ""}`}
                        draggable={false}
                        className="h-full w-full scale-110 object-contain lg:scale-[1.24]"
                        style={photo.side === "front" && item?.needsFlip ? { transform: "scaleX(-1)" } : undefined}
                      />
                    </div>
                  )
                  // The first photo is the one the closet tile morphs into.
                  // Keyed by place rather than side, so the closet tile's
                  // photo it opens on stays put as the piece loads, whichever
                  // side it turns out to be.
                  return index === 0 ? (
                    <ViewTransition key="first" name={`item-image-${id}`}>
                      {image}
                    </ViewTransition>
                  ) : (
                    <div key="second">{image}</div>
                  )
                })
              )}

              {photos.length > 1 && (
                <div className="absolute inset-x-0 bottom-1 z-10 flex justify-center gap-1 lg:bottom-[30px] lg:gap-[3px]">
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
              {/* Everything about the piece. On a wide screen it scrolls on
                  its own when it's longer than the photo card (a fragrance's
                  notes, say), and the actions sit at its foot. On a phone it
                  stays under PIECE DETAILS, which covers it. */}
              <div
                ref={fadeWhenMoreBelow}
                inert={detailsOpen}
                className={`no-scrollbar fade-more lg:h-full lg:overflow-y-auto ${detailsOpen ? "lg:hidden" : ""}`}
              >
                <div className="flex min-h-full flex-col px-6 pb-[calc(2.5rem+env(safe-area-inset-bottom))] pt-2 lg:px-0 lg:pb-[2px] lg:pt-[16px]">
                  <p className="text-[11px] uppercase tracking-[0.22em] text-black/45 lg:text-[13px] lg:tracking-[0.26em] dark:text-white/45">
                    {item ? (
                      <>
                        {categoryDisplayName(item.category)}
                        {item.subcategory ? ` / ${item.subcategory}` : ""}
                      </>
                    ) : (
                      <Skeleton fade className="my-[3px] h-2.5 w-32 rounded-full" />
                    )}
                  </p>
                  <h1 className="mt-2 text-[21px] font-medium leading-[1.25] tracking-[0.06em] lg:mt-[10px] lg:text-[28px]">
                    {item ? item.name ?? item.code : <Skeleton fade className="my-1 h-7 w-3/5 rounded-md lg:h-9" />}
                  </h1>

                  {/* The brand, when analysis found one or it was set by hand. */}
                  {item?.brand && (
                    <p className="mt-2 text-[11px] uppercase tracking-[0.16em] text-black/50 lg:mt-[12px] lg:text-[14px] lg:tracking-[0.07em] lg:text-black/55 dark:text-white/50 dark:lg:text-white/55">
                      {item.brand}
                    </p>
                  )}

                  {item && fragrance ? (
                    // A fragrance's notes, performance and when to wear it, in
                    // place of the garment's chips and colours, none of which
                    // describe a scent.
                    <div className="mt-7 lg:mt-0">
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
                        {/* Silhouette, a phrase at a time, then material: "wide,
                            full length" and "denim" read WIDE · FULL LENGTH ·
                            DENIM. Pills on a phone, as its mockup has them; a
                            wide screen has the material after the colour.
                            Until it's analyzed, the button to do that. */}
                        {chips.length > 0 ? (
                          <div
                            className={`mt-5 flex flex-wrap gap-2 lg:mt-[22px] lg:gap-[12px] ${
                              silhouetteChips.length === 0 ? "lg:hidden" : ""
                            }`}
                          >
                            {chips.map((chip, index) => (
                              <span
                                key={index}
                                className={`rounded-full border border-black/20 px-3.5 py-[7px] text-[10.5px] uppercase tracking-[0.1em] text-black/80 lg:rounded-[8px] lg:border-black/15 lg:bg-black/[0.03] lg:px-[22px] lg:py-[10px] lg:text-[12px] lg:tracking-[0.12em] dark:border-white/25 dark:text-white/85 dark:lg:border-white/15 dark:lg:bg-white/[0.05] ${
                                  index >= silhouetteChips.length ? "lg:hidden" : ""
                                }`}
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

                        {/* A phone's COLOR row (see colorDots). */}
                        {colorDots.length > 0 && (
                          <div className="mt-7 lg:hidden">
                            <p className="flex items-baseline gap-3">
                              <span className="text-[11px] tracking-[0.22em] text-black/70 dark:text-white/70">COLOR</span>
                              <span className="as-typed text-[13px] text-black/55 dark:text-white/55">{colorDots[shownDot].words}</span>
                            </p>
                            <div className="mt-3 flex flex-wrap gap-3.5">
                              {colorDots.map((dot, index) => (
                                <button
                                  key={index}
                                  type="button"
                                  onClick={() => setActiveDot(index)}
                                  aria-pressed={index === shownDot}
                                  aria-label={dot.words}
                                  className={`h-7 w-7 rounded-full border border-black/15 dark:border-white/20 ${
                                    index === shownDot
                                      ? "ring-[1.5px] ring-black ring-offset-[3px] ring-offset-white dark:ring-white dark:ring-offset-neutral-950"
                                      : ""
                                  }`}
                                  style={{ backgroundColor: dot.hex }}
                                />
                              ))}
                            </div>
                          </div>
                        )}

                        {/* A wide screen's: the piece's colours in words, then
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

                        {/* What to wear it with: on a wide screen the colours
                            that suit it and then the pieces in the closet in
                            those colours, strongest pairing first and one of each
                            kind before any seconds; on a phone just the pieces
                            (its colours are in the COLOR row). VIEW ALL opens
                            STYLING. */}
                        <section aria-labelledby="style-with" className="mt-6 lg:mt-[24px]">
                          <div className="flex items-center justify-between">
                            <h2 id="style-with" className="text-[12px] font-medium tracking-[0.25em] lg:text-[14px] lg:tracking-[0.26em]">
                              STYLE WITH
                            </h2>
                            {pairColors.length > 0 && (
                              <button
                                type="button"
                                onClick={() => showDetails("styling")}
                                className="flex items-center gap-1 text-[11px] tracking-[0.16em] text-black/55 transition-colors hover:text-black lg:hidden dark:text-white/55 dark:hover:text-white"
                              >
                                VIEW ALL
                                <ChevronIcon direction="right" className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </div>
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
                                      onClick={() => showDetails("styling")}
                                      className="text-[12px] tracking-[0.2em] text-black/50 transition-colors hover:text-black dark:text-white/50 dark:hover:text-white"
                                    >
                                      VIEW ALL ›
                                    </button>
                                  </div>
                                  {wardrobePairs.length > 0 ? (
                                    <div className="mt-4 grid grid-cols-4 gap-2.5 lg:mt-[12px] lg:gap-[15px]">
                                      {wardrobePairs.slice(0, 4).map((piece) => (
                                        <PieceTile key={piece._id} piece={piece} named="wide" />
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

                  {/* The actions, on a phone: under the rest. A wide screen has
                      them under the name and colours (wideActions). */}
                  <div className="mt-8 flex flex-col lg:hidden">
                    {item && inBuilder && (
                      <Link
                        href={`/outfits/new?with=${id}`}
                        aria-label="BUILD OUTFIT WITH THIS PIECE"
                        className="relative flex h-12 w-full items-center justify-center rounded-full bg-black text-[12px] tracking-[0.25em] text-white transition-opacity hover:opacity-90 dark:bg-[#e9e8e3] dark:text-black"
                      >
                        BUILD OUTFIT
                        <ChevronIcon direction="right" className="absolute right-5 h-4 w-4" />
                      </Link>
                    )}
                    <button
                      type="button"
                      onClick={() => showDetails("analytics")}
                      disabled={!item}
                      className="mt-5 flex items-center justify-center gap-2 self-center text-[11px] tracking-[0.2em] text-black/50 transition-colors hover:text-black disabled:opacity-30 dark:text-white/50 dark:hover:text-white"
                    >
                      <BarsIcon className="h-4 w-4" />
                      PIECE ANALYTICS
                      <ChevronIcon direction="right" className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              </div>

              {/* PIECE DETAILS: over the page on a phone, under the header;
                  in place of the column above on a wide screen. */}
              {detailsOpen && item && (
                <section
                  data-swipe
                  aria-label="Piece details"
                  className="piece-details-in fixed inset-x-0 bottom-0 top-[calc(72px+env(safe-area-inset-top,0px))] z-30 flex flex-col bg-white lg:absolute lg:inset-0 lg:z-auto lg:bg-transparent dark:bg-neutral-950 dark:lg:bg-transparent"
                >
                  <div className="mx-auto flex w-full max-w-[560px] items-center gap-3 px-5 pt-2 lg:max-w-none lg:gap-[12px] lg:px-0 lg:pt-[8px]">
                    <button
                      type="button"
                      onClick={hideDetails}
                      data-back
                      aria-label="Back to the piece"
                      className="hidden h-[46px] w-[46px] shrink-0 items-center justify-center rounded-full border border-black/15 text-black/70 transition-colors hover:text-black lg:flex dark:border-white/15 dark:text-white/70 dark:hover:text-white"
                    >
                      <ChevronIcon direction="left" className="h-5 w-5" />
                    </button>
                    <div
                      role="tablist"
                      aria-label="Piece details"
                      className="flex flex-1 rounded-full border border-black/15 p-1 dark:border-white/15"
                    >
                      {DETAILS_TABS.map((tab) => (
                        <button
                          key={tab.key}
                          type="button"
                          role="tab"
                          id={`piece-tab-${tab.key}`}
                          aria-selected={openTab === tab.key}
                          aria-controls="piece-tabpanel"
                          onClick={() => showDetails(tab.key)}
                          className={`h-10 flex-1 rounded-full border text-[11px] tracking-[0.16em] transition-colors duration-200 lg:h-[44px] lg:text-[12px] ${
                            openTab === tab.key
                              ? "border-black/20 bg-black/[0.06] text-black dark:border-white/25 dark:bg-white/[0.1] dark:text-white"
                              : "border-transparent text-black/55 hover:text-black dark:text-white/55 dark:hover:text-white"
                          }`}
                        >
                          {tab.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div
                    key={openTab}
                    ref={fadeWhenMoreBelow}
                    id="piece-tabpanel"
                    role="tabpanel"
                    aria-labelledby={`piece-tab-${openTab}`}
                    className="no-scrollbar fade-more mx-auto min-h-0 w-full max-w-[560px] flex-1 overflow-y-auto px-6 lg:max-w-none lg:px-0"
                  >
                    <div className="pb-[calc(2.5rem+env(safe-area-inset-bottom))] lg:pb-[24px]">
                      {openTab === "details" && (
                        <>
                          <h3 className={`mt-8 lg:mt-[30px] ${detailsHeading}`}>DETAILS</h3>
                          <dl className="mt-2 lg:mt-[6px]">
                            <DetailRow
                              label="Category"
                              value={`${titleCase(categoryDisplayName(item.category))}${
                                item.subcategory ? ` · ${titleCase(item.subcategory)}` : ""
                              }`}
                            />
                            {item.brand && <DetailRow label="Brand" value={item.brand} />}
                            {item.size && <DetailRow label="Size" value={item.size} />}
                            {fragrance ? (
                              <>
                                {item.projection && <DetailRow label="Projection" value={titleCase(item.projection)} />}
                                {item.longevity && <DetailRow label="Longevity" value={item.longevity.toLowerCase()} />}
                                {(["top", "middle", "base"] as const).map((tier) =>
                                  item.fragranceNotes?.[tier]?.length ? (
                                    <DetailRow
                                      key={tier}
                                      label={`${titleCase(tier)} notes`}
                                      value={titleCase(item.fragranceNotes[tier].join(", "))}
                                    />
                                  ) : null
                                )}
                              </>
                            ) : (
                              <>
                                {item.silhouette && <DetailRow label="Fit" value={titleCase(item.silhouette)} />}
                                {item.material && <DetailRow label="Material" value={titleCase(item.material)} />}
                                {displayColors.length > 0 && (
                                  <DetailRow
                                    label="Color"
                                    value={displayColors
                                      .map((color, index) => colorWords(color.name, index === 0 ? item.colorShade : undefined))
                                      .join(", ")}
                                  />
                                )}
                              </>
                            )}
                          </dl>

                          {!fragrance && (
                            <>
                              <h3 className={`mt-10 lg:mt-[36px] ${detailsHeading}`}>COLOR PAIRS</h3>
                              {pairColors.length > 0 ? (
                                <div className="mt-4 flex flex-wrap gap-3.5 lg:mt-[14px] lg:gap-[14px]">
                                  {pairColors.map((color, index) => (
                                    <span
                                      key={index}
                                      title={color.tier ? `${color.name} · ${color.tier}` : color.name}
                                      className="block h-8 w-8 rounded-full border border-black/15 lg:h-[34px] lg:w-[34px] dark:border-white/15"
                                      style={{ backgroundColor: color.hex }}
                                    />
                                  ))}
                                </div>
                              ) : (
                                <p className={`mt-3 ${detailsNote}`}>Not analyzed yet.</p>
                              )}

                              {pairColors.length > 0 && allItems !== undefined && (
                                <>
                                  <hr className="mt-8 border-black/10 lg:mt-[30px] dark:border-white/10" />
                                  <h3 className={`mt-7 lg:mt-[28px] ${detailsHeading}`}>PIECES TO PAIR</h3>
                                  {wardrobePairs.length > 0 ? (
                                    <div className="mt-4 grid grid-cols-4 gap-2.5 lg:mt-[14px] lg:gap-[15px]">
                                      {wardrobePairs.slice(0, 4).map((piece) => (
                                        <PieceTile key={piece._id} piece={piece} />
                                      ))}
                                    </div>
                                  ) : (
                                    <p className={`mt-3 ${detailsNote}`}>Nothing in your closet in these colors yet.</p>
                                  )}
                                </>
                              )}
                            </>
                          )}

                          {item.description && (
                            <>
                              <hr className="mt-8 border-black/10 lg:mt-[30px] dark:border-white/10" />
                              <h3 className={`mt-7 lg:mt-[28px] ${detailsHeading}`}>ABOUT</h3>
                              <p className="sentence mt-3 text-[14px] text-black/75 lg:mt-[12px] lg:text-[15px] dark:text-white/80">
                                {item.description}
                              </p>
                            </>
                          )}
                        </>
                      )}

                      {openTab === "styling" &&
                        (fragrance ? (
                          <>
                            <h3 className={`mt-8 lg:mt-[30px] ${detailsHeading}`}>WHEN TO APPLY</h3>
                            {item.whenToApply ? (
                              <dl className="mt-2 lg:mt-[6px]">
                                {WHEN_TO_APPLY_CATEGORIES.map((category) => (
                                  <DetailRow
                                    key={category.key}
                                    label={titleCase(category.label)}
                                    value={(item.whenToApply?.[category.key] ?? []).join(" · ") || "—"}
                                  />
                                ))}
                              </dl>
                            ) : (
                              <p className={`mt-3 ${detailsNote}`}>Not analyzed yet.</p>
                            )}
                          </>
                        ) : (
                          <>
                            <h3 className={`mt-8 lg:mt-[30px] ${detailsHeading}`}>COLOR PAIRS</h3>
                            {pairColors.length > 0 ? (
                              <ul className="mt-2 lg:mt-[6px]">
                                {pairColors.map((color, index) => (
                                  <li
                                    key={index}
                                    className="flex items-center gap-3 border-b border-black/10 py-3 lg:gap-[14px] lg:py-[13px] dark:border-white/10"
                                  >
                                    <span
                                      aria-hidden
                                      className="h-6 w-6 shrink-0 rounded-full border border-black/15 lg:h-[26px] lg:w-[26px] dark:border-white/15"
                                      style={{ backgroundColor: color.hex }}
                                    />
                                    <span className="flex-1 text-[12px] tracking-[0.08em] lg:text-[13px]">{titleCase(color.name)}</span>
                                    {color.tier && (
                                      <span className="text-[10px] tracking-[0.2em] text-black/50 lg:text-[11px] dark:text-white/50">
                                        {color.tier}
                                      </span>
                                    )}
                                  </li>
                                ))}
                              </ul>
                            ) : (
                              <p className={`mt-3 ${detailsNote}`}>Not analyzed yet.</p>
                            )}

                            {pairColors.length > 0 && allItems !== undefined && (
                              <>
                                <h3 className={`mt-9 lg:mt-[34px] ${detailsHeading}`}>
                                  FROM YOUR WARDROBE
                                  {wardrobePairs.length > 0 && (
                                    <span className="ml-2 font-normal text-black/40 dark:text-white/40">{wardrobePairs.length}</span>
                                  )}
                                </h3>
                                {wardrobePairs.length > 0 ? (
                                  <div className="mt-4 grid grid-cols-3 gap-x-2.5 gap-y-4 sm:grid-cols-4 lg:mt-[14px] lg:gap-x-[15px] lg:gap-y-[18px]">
                                    {wardrobePairs.map((piece) => (
                                      <PieceTile key={piece._id} piece={piece} named />
                                    ))}
                                  </div>
                                ) : (
                                  <p className={`mt-3 ${detailsNote}`}>Nothing in your closet in these colors yet.</p>
                                )}
                              </>
                            )}
                          </>
                        ))}

                      {openTab === "analytics" && (
                        <>
                          <h3 className={`mt-8 lg:mt-[30px] ${detailsHeading}`}>ANALYTICS</h3>
                          <dl className="mt-2 lg:mt-[6px]">
                            <DetailRow label="Date added" value={formatDate(item.createdAt)} />
                            <DetailRow label="Times worn" value={item.timesWorn ?? 0} />
                            <DetailRow label="Price" value={item.itemValue ?? "Not set"} />
                            <DetailRow label="Last analyzed" value={item.analyzedAt ? formatDate(item.analyzedAt) : "Not yet"} />
                          </dl>
                          {/* Runs analysis (again), e.g. after the prompt changes. */}
                          <button
                            type="button"
                            onClick={() => handleAnalyze("details")}
                            disabled={isAnalyzing}
                            className="mt-6 h-11 w-full rounded-full border border-black/20 text-[11px] tracking-[0.2em] transition-colors hover:border-black/40 disabled:opacity-50 lg:mt-[24px] lg:h-[46px] lg:text-[12px] dark:border-white/20 dark:hover:border-white/40"
                          >
                            {item.analyzedAt
                              ? isAnalyzing
                                ? "RE-ANALYZING..."
                                : "RE-ANALYZE"
                              : isAnalyzing
                                ? "ANALYZING..."
                                : "ANALYZE WITH AI"}
                          </button>
                          {analyzeErrorAt("details")}
                        </>
                      )}
                    </div>
                  </div>
                </section>
              )}
            </div>
          </div>
          <div aria-hidden className="hidden lg:block lg:flex-[2]" />
        </div>
      </div>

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
          className={`flex max-h-full w-[860px] max-w-full flex-col gap-6 overflow-y-auto rounded-2xl bg-white p-5 text-black shadow-lg transition-all duration-200 ease-out sm:p-8 dark:bg-neutral-900 dark:text-white ${
            showEditForm ? "scale-100 opacity-100" : "scale-95 opacity-0"
          }`}
        >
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
                  <p className="sentence text-black/55 dark:text-white/55">Separate them with commas. Leave all three empty to clear them.</p>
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
                      preview: editFrontPreviewUrl ?? item?.frontImageUrl ?? null,
                      chosen: editFrontImageFile !== null,
                      choose: setEditFrontImageFile,
                      saved: item?.frontImageUrl,
                      version: item?.frontPhotoVersion ?? null,
                    },
                    {
                      side: "back",
                      title: "BACK PHOTO",
                      preview: editBackPreviewUrl ?? item?.backImageUrl ?? null,
                      chosen: editBackImageFile !== null,
                      choose: setEditBackImageFile,
                      saved: item?.backImageUrl,
                      version: item?.backPhotoVersion ?? null,
                    },
                  ] as const
                ).map((photo) => (
                  <div key={photo.side} className="flex min-w-0 flex-col gap-1.5">
                    <span>{photo.title}</span>
                    <label className="group block cursor-pointer overflow-hidden rounded-xl border border-black/10 transition-colors hover:border-black/30 has-[input:focus-visible]:border-black dark:border-white/10 dark:hover:border-white/30 dark:has-[input:focus-visible]:border-white">
                      {photo.preview ? (
                        <img
                          src={photo.preview}
                          alt={`${photo.chosen ? "New" : "Current"} ${photo.side} photo`}
                          className="aspect-square w-full bg-neutral-50 object-contain dark:bg-neutral-800"
                          style={
                            photo.side === "front" && editCategory === "SHOES" && editNeedsFlip
                              ? { transform: "scaleX(-1)" }
                              : undefined
                          }
                        />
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
                        {photo.chosen ? "NEW · TAP TO CHANGE" : photo.preview ? "TAP TO CHANGE" : photo.side === "back" ? "OPTIONAL · TAP TO ADD" : "TAP TO ADD"}
                      </span>
                      <input
                        type="file"
                        accept="image/*"
                        onChange={(e) => photo.choose(e.target.files?.[0] ?? null)}
                        className="sr-only"
                      />
                    </label>
                    {!photo.chosen && photo.saved && (ENHANCE_ENABLED || photo.version !== null) && (
                      <PhotoVersionControls
                        version={photo.version}
                        busy={photoBusy[photo.side]}
                        error={photoError[photo.side]}
                        onEnhance={ENHANCE_ENABLED ? () => handleEnhanceSaved(photo.side) : undefined}
                        onShow={(version) => handleShowVersion(photo.side, version)}
                      />
                    )}
                  </div>
                ))}
              </div>

              {/* Which photo goes first, on the closet tile and on this page:
                  only once there's a back photo, saved or just chosen. */}
              {(item?.backImageUrl || editBackImageFile) && (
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

              {/* Only when there's a new photo for it to apply to. */}
              {ENHANCE_ENABLED && (editFrontImageFile || editBackImageFile) && (
                <div className="flex flex-col gap-2">
                  <EditSwitch
                    label="ENHANCE NEW PHOTOS"
                    checked={editEnhance && !aiOff}
                    onChange={async (on) => setEditEnhance(on && (!aiOff || (await askForAi("pressed"))))}
                  />
                  <EnhancesLeft on={showEditForm && editEnhance && !aiOff} />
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

                  <label className="flex flex-col gap-1.5">
                    PRICE
                    <input
                      value={editItemValue}
                      onChange={(e) => setEditItemValue(e.target.value)}
                      placeholder="$67"
                      className={editField}
                    />
                  </label>
                </div>
              </details>
            </div>
          </div>

          <div className="flex gap-3">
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

      {/* Delete confirmation, in the closet's SWITCHED TO alert's style. */}
      {showDeleteConfirm && item && (
        <div className="animate-fade-in fixed inset-0 z-50 flex items-center justify-center bg-black/20 p-4">
          <div
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="delete-item-title"
            className="flex w-[360px] max-w-full flex-col gap-5 rounded-2xl border border-black/5 bg-white p-6 shadow-lg dark:border-white/10 dark:bg-neutral-900"
          >
            <div className="flex flex-col gap-2">
              <h2 id="delete-item-title" className="text-xs tracking-widest">
                DELETE ITEM
              </h2>
              <p className="sentence text-black/60 dark:text-white/60">
                Delete {item.name ?? item.code}? <WhereItGoes example={item.example === true} />
              </p>
            </div>
            <div className="flex gap-3">
              <button
                onClick={handleDelete}
                disabled={isDeleting}
                className="flex-1 rounded-lg bg-black py-2 text-xs tracking-widest text-white disabled:opacity-50 dark:bg-neutral-200 dark:text-black"
              >
                {isDeleting ? "DELETING..." : "DELETE"}
              </button>
              <button
                type="button"
                onClick={() => setShowDeleteConfirm(false)}
                className="flex-1 rounded-lg border border-black/10 py-2 text-xs tracking-widest dark:border-white/10"
              >
                CANCEL
              </button>
            </div>
          </div>
        </div>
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
      {/* This page's small tutorial (components/Tips.tsx). */}
      <Tips page="piece" />
    </main>
  )
}

export default function ItemDetailPage() {
  return (
    <Suspense fallback={null}>
      <ItemDetailPageContent />
    </Suspense>
  )
}