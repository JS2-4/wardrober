"use client"

import { useEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type PointerEvent as ReactPointerEvent } from "react"
import { CloseDown, useCloseDown } from "@/components/CloseDown"
import { edgeFade } from "@/components/EdgeFade"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { ConvexError } from "convex/values"
import type { FunctionReturnType } from "convex/server"
import { useDeviceAction, useDeviceMutation, useDeviceQuery } from "@/contexts/device"
import { useAiAction, useAskForAi } from "@/components/AiPermission"
import { api } from "@/convex/_generated/api"
import { Id } from "@/convex/_generated/dataModel"
import { OutfitModel, type ModelPart } from "@/components/OutfitModel"
import { FlatLay } from "@/components/FlatLay"
import { OutfitSlider, type SliderEntry } from "@/components/OutfitSlider"
import { questionLine, QuestionPopup } from "@/components/QuestionPopup"
import { Tips } from "@/components/Tips"
import { HeaderActionButton, TickIcon } from "@/components/HeaderActionButton"
import { ShuffleIcon, SlidersIcon } from "@/components/icons"
import { storedSetting } from "@/contexts/storedSetting"
import { GuidedShufflePanel } from "./GuidedShuffle"
import { PieceGrid, PieceStrip, type TileRow } from "./PieceTiles"
import { WhyThisOutfit } from "./WhyThisOutfit"
import { categoryIconSrc } from "../../closetCatalog"
import { mostWornFirst } from "../../closetSort"
import { smallFront } from "../../smallPhotos"
import { backToPosting } from "../../profile/postAsked"
import { dayFor } from "../dayAsked"
import { dayTitle } from "../WearCalendar"
import { tagsFrom } from "@/convex/stylist"
import { shuffleOutfit, tagsOf } from "./shuffle"
import { pageOf } from "../../address"

// BUILD OUTFIT. Every part of an outfit has its own slider, so there's no
// category to pick first: pick a piece in any row and that row lights up,
// along with the same part of the model drawing beside it. Clicking (or
// tapping) a part of the drawing does the same the other way round: it lights
// that part and brings up its row. Parts with a piece picked stay a shade
// lighter than the rest.
//
// Each row holds one piece, but for ACCESSORIES, which holds several:
// everything in the closet's accessories but hats, which have a row of
// their own (one hat to an outfit). Still one of each kind (one belt, one
// bag, one pair of sunglasses, one scarf, one fragrance): picking a second swaps it
// for the first. Only jewelry, and the OTHER kind, which is anything, take
// as many as you like. See `multi` in components/OutfitSlider.tsx
// for how picking several works.
//
// On a wide screen the rows are stacked on the left (they scroll), and on the
// right the outfit so far is laid out flat, as its card will show it, with
// the piece of the row being picked given a bright aura; the model stands
// small in the corner, lit the same way. A switch over it brings back the
// big model instead (VIEW, kept in this browser), but not for now: MODEL is
// there and can't be pressed (MODEL_READY). On a phone the outfit is
// laid flat on top too (or the model, by the same switch), with the model
// small beside its caption, and one row at a time sits in a sheet below it,
// with tabs to switch rows: its pieces in a strip, or, pulled up (or its tab
// tapped again), all of them in a grid grouped by type.
//
// Opened as /outfits/new?with=<piece>, it starts with that piece picked and
// its row lit (BUILD OUTFIT WITH THIS PIECE on a piece's page); with several,
// commas between, they all are, and the first's is lit
// (app/FirstLookLine.tsx). Opened as
// ?edit=<outfit> (the pencil on an outfit's page), it starts with that
// outfit's pieces picked, and saving changes that outfit; as ?copy=<outfit>
// (the copy icon), the same, saved as a new one.
//
// SHUFFLE and GUIDED SHUFFLE, under the model, put together an outfit that
// goes together, in the rows you haven't picked in yourself. SHUFFLE does it
// on this device (./shuffle.ts), by the pieces' colours and style tags; a
// closet with pieces not tagged yet has them tagged when this page opens
// (convex/pieceTags.ts). GUIDED SHUFFLE has AI pick for where you're wearing
// it (./GuidedShuffle.tsx, convex/pickOutfit.ts), and says why under the
// outfit, until a piece of it's changed.

type Item = FunctionReturnType<typeof api.items.getAllItems>[number]
type RowKey = "hoodie" | "jacket" | "longSleeve" | "shirt" | "pants" | "shoes" | "hat" | "accessories"
// The rows that hold one piece each.
type Slot = Exclude<RowKey, "accessories">
const SLOTS: Slot[] = ["hoodie", "jacket", "longSleeve", "shirt", "pants", "shoes", "hat"]

type Row = {
  key: RowKey
  // The parts of the drawing it dresses: lit while it's being picked, and
  // clicking one of them brings it up.
  parts: ModelPart[]
  // Under the model while this row is lit.
  caption: string
  // On the phone's tabs.
  tab: string
  // In "No hat" and "Previous hat".
  noun: string
  // What goes in this row.
  holds: (item: Item) => boolean
  // In the frame when the closet has nothing for this row.
  emptyNote: string
  // Takes several pieces, not one.
  multi?: true
}

// Outerwear is split in two layers: hoodies go under, everything else over.
// So are shirts: a long sleeve goes under a T-shirt or a button up, or is
// worn on its own, and an outfit can have both.
// Accessories are split too: the hat, and everything else. In the order
// every menu lists categories: outerwear, shirts, pants, footwear,
// accessories. The first row is the one lit to begin with.
const ROWS: Row[] = [
  {
    key: "hoodie",
    parts: ["hoodie"],
    caption: "OUTERWEAR 1",
    tab: "HOODIE",
    noun: "hoodie",
    holds: (item) => item.category === "OUTERWEAR" && item.subcategory === "HOODIES",
    emptyNote: "NO HOODIES YET",
  },
  {
    key: "jacket",
    parts: ["jacket"],
    caption: "OUTERWEAR 2",
    tab: "JACKET",
    noun: "jacket",
    holds: (item) => item.category === "OUTERWEAR" && item.subcategory !== "HOODIES",
    emptyNote: "NO JACKETS YET",
  },
  {
    key: "longSleeve",
    parts: ["shirt"],
    caption: "LONG SLEEVE",
    tab: "LONG SLEEVE",
    noun: "long sleeve",
    holds: (item) => item.category === "SHIRTS" && item.subcategory === "LONG SLEEVE",
    emptyNote: "NO LONG SLEEVES YET",
  },
  {
    key: "shirt",
    parts: ["shirt"],
    caption: "T-SHIRT / BUTTON UP",
    tab: "T-SHIRT / BUTTON UP",
    noun: "shirt",
    holds: (item) => item.category === "SHIRTS" && item.subcategory !== "LONG SLEEVE",
    emptyNote: "NO T-SHIRTS OR BUTTON UPS YET",
  },
  {
    key: "pants",
    parts: ["pants"],
    caption: "PANTS",
    tab: "PANTS",
    noun: "pants",
    holds: (item) => item.category === "PANTS",
    emptyNote: "NO PANTS YET",
  },
  {
    key: "shoes",
    parts: ["shoes"],
    caption: "FOOTWEAR",
    tab: "FOOTWEAR",
    noun: "footwear",
    holds: (item) => item.category === "SHOES",
    emptyNote: "NO FOOTWEAR YET",
  },
  {
    key: "hat",
    parts: ["hat"],
    caption: "HAT",
    tab: "HAT",
    noun: "hat",
    holds: (item) => item.category === "ACCESSORIES" && item.subcategory === "HATS",
    emptyNote: "NO HATS YET",
  },
  {
    key: "accessories",
    // The drawing's chain and bag. The rest (belts, sunglasses, scarves, fragrances)
    // have no place on it.
    parts: ["chain", "bag"],
    caption: "ACCESSORIES",
    tab: "ACCESSORIES",
    noun: "accessories",
    holds: (item) => item.category === "ACCESSORIES" && item.subcategory !== "HATS",
    emptyNote: "NO ACCESSORIES YET",
    multi: true,
  },
]

// What a row's slider offers, by type in the order the closet's TYPE filter
// lists them (LONG PANTS, then SHORTS; JACKETS, VESTS, COATS), and in each the
// ones worn most first, then the newest.
const choicesOf = (row: Row, items: Item[]): Item[] => items.filter(row.holds).sort(mostWornFirst)

// The kinds of accessory an outfit has one of, and how the note that a
// second one swapped for the first names each.
const ONE_OF: Record<string, string> = {
  BELTS: "BELT",
  SUNGLASSES: "PAIR OF SUNGLASSES",
  SCARVES: "SCARF",
  BAGS: "BAG",
  FRAGRANCES: "FRAGRANCE",
}

// What a full outfit has, the rows it can come from, and how each is named.
// Any of it can be left out, once SAVE has asked if that's what's meant.
const FULL: { slots: Slot[]; words: string; name: string }[] = [
  { slots: ["shirt", "longSleeve"], words: "A SHIRT", name: "SHIRT" },
  { slots: ["pants"], words: "PANTS", name: "PANTS" },
  { slots: ["shoes"], words: "FOOTWEAR", name: "FOOTWEAR" },
]

// GUIDED SHUFFLE's tags, as typed, kept in this browser for next time. The
// occasion isn't: next time is another one.
const useStoredTags = storedSetting<string>("guidedTags", "", (stored) => stored ?? "")

// Tags it suggests: the closet's own styles, commonest first, then a few for
// the shape and the colours.
const MOST_STYLES_SUGGESTED = 6
const LOOKS = ["oversized", "relaxed", "monochrome", "earth tones"]

// How many of the outfits it's picked for one ask it's told of, so another is
// another (MOST_SHOWN in convex/pickOutfit.ts).
const MOST_SHOWN = 5

// Today, here: "2026-12-28".
function todayHere(): string {
  const now = new Date()
  return [now.getFullYear(), now.getMonth() + 1, now.getDate()].map((part) => String(part).padStart(2, "0")).join("-")
}

// What the right of a wide screen shows: the outfit laid flat with the model
// small in the corner, or the big model as it was. Kept in this browser.
type BuilderView = "flatLay" | "model"
// The big model's off for now, as in SETTINGS (OUTFIT VIEW,
// components/SettingsModal.tsx). Whoever had it up has the flat lay meanwhile.
const MODEL_READY: boolean = false
const useBuilderView = storedSetting<BuilderView>("builderView", "flatLay", (stored) =>
  stored === "model" ? "model" : "flatLay"
)

// What each one-piece row is worn as, for the flat lay (app/outfits/flatLay.ts).
const WORN_AS: Record<Slot, string> = {
  hoodie: "OUTERWEAR 1",
  jacket: "OUTERWEAR 2",
  longSleeve: "LONG SLEEVE",
  shirt: "SHIRT",
  pants: "PANTS",
  shoes: "FOOTWEAR",
  hat: "ACCESSORY",
}

// The window's size, for scaling the wide-screen layout to it. The server
// has no window; it renders as a 1440x900 one, and the browser corrects that
// as it takes over.
function subscribeToResize(onChange: () => void): () => void {
  window.addEventListener("resize", onChange)
  return () => window.removeEventListener("resize", onChange)
}
const windowWidth = () => window.innerWidth
const windowHeight = () => window.innerHeight
// The page's query string, read the same way: the server renders without it.
const noSubscription = () => () => {}
const windowSearch = () => window.location.search

// The wide-screen layout is drawn for a 1440x900 window (rows 780 wide,
// sliders 120, the model 710 tall, and so on) and scaled as a whole to fit the
// window it's in, so it keeps the same spacing on any screen. When the
// window is a wider shape than that, the extra goes to even margins either
// side. The header above it stays 77px.
const DESIGN_WIDTH = 1440
const DESIGN_HEIGHT = 900
const HEADER_HEIGHT = 77

function errorText(error: unknown, fallback: string): string {
  if (error instanceof ConvexError && typeof error.data === "string") return error.data.toUpperCase()
  return fallback
}

// The same for the same pieces, whatever order they're in.
const outfitKey = (ids: string[]) => [...ids].sort().join(" ")

// "A SHIRT", "A SHIRT AND PANTS", "A SHIRT, PANTS AND FOOTWEAR"
function listWords(words: string[]): string {
  if (words.length <= 1) return words.join("")
  return `${words.slice(0, -1).join(", ")} AND ${words[words.length - 1]}`
}

export default function NewOutfitPage() {
  const router = useRouter()
  // Its × and SAVE close it, down off the page it was opened from.
  const { closing, close } = useCloseDown()
  const items = useDeviceQuery(api.items.getAllItems)
  const createOutfit = useDeviceMutation(api.outfits.createOutfit)
  const updateOutfit = useDeviceMutation(api.outfits.updateOutfit)

  // Picks made here. A row missing from it hasn't been touched, and starts
  // on nothing, or on the piece this page was opened with.
  const [picks, setPicks] = useState<Partial<Record<Slot, Id<"items"> | null>>>({})
  // The piece taken out of a row, by a press on it: a wide screen's slider
  // stays on it, to be put back.
  const [takenOut, setTakenOut] = useState<Partial<Record<Slot, Id<"items">>>>({})
  // The accessories picked, in the order they were. undefined until the row
  // is touched, like a row missing from picks.
  const [accessoryPicks, setAccessoryPicks] = useState<Id<"items">[] | undefined>(undefined)
  // Where the ACCESSORIES row is: the entry in its frame. undefined until it
  // moves, for the piece this page was opened with, or "nothing".
  const [accessoryFrame, setAccessoryFrame] = useState<number | undefined>(undefined)
  // The row being picked, lit on the model. null shows the whole outfit
  // (click the board around the laid-out pieces to get there); undefined until
  // anything's clicked, for the row of the piece it was opened with, or the
  // first row.
  const [chosenLit, setLit] = useState<RowKey | null | undefined>(undefined)
  const [isSaving, setIsSaving] = useState(false)
  // SAVE pressed without a shirt, pants or footwear: whether that's what's meant.
  const [asking, setAsking] = useState(false)
  const [note, setNote] = useState<string | null>(null)
  const noteTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  // The rows the last shuffle filled (or left empty): the next one picks
  // them afresh. A pick of your own in one takes it off.
  const [shuffled, setShuffled] = useState<RowKey[]>([])
  const [guidedOpen, setGuidedOpen] = useState(false)
  const pickOutfit = useAiAction(api.pickOutfit.pickOutfit, "pressed")
  const askForAi = useAskForAi()
  const [occasion, setOccasion] = useState("")
  const [guidedTags, setGuidedTags] = useStoredTags()
  const [picking, setPicking] = useState(false)
  const [pickProblem, setPickProblem] = useState<string | null>(null)
  // Counts the picks asked for: one that comes back after the menu's been
  // closed, or another asked for, is let go.
  const pickAsked = useRef(0)
  // Why AI picked the outfit it did, and which pieces that was said of.
  const [reason, setReason] = useState<{ why: string; of: string } | null>(null)
  // What it's picked for the same ask, for another to be another.
  const pickShown = useRef<{ ask: string; outfits: Id<"items">[][] }>({ ask: "", outfits: [] })
  // The phone's sheet, pulled up to show all of a row's pieces.
  const [sheetOpen, setSheetOpen] = useState(false)
  // Whether the last press on the sheet's top was a swipe (see swipeStart).
  const swiped = useRef(false)
  const guidedButton = useRef<HTMLButtonElement | null>(null)
  const tagPieces = useDeviceAction(api.pieceTags.tagPieces)
  // Tagging the closet's untagged pieces: once a visit, when there are any.
  const taggingAsked = useRef(false)
  const [viewKept, setView] = useBuilderView()
  const view = MODEL_READY ? viewKept : "flatLay"

  const width = useSyncExternalStore(subscribeToResize, windowWidth, () => DESIGN_WIDTH)
  const height = useSyncExternalStore(subscribeToResize, windowHeight, () => DESIGN_HEIGHT)
  const scale = Math.min(width / DESIGN_WIDTH, (height - HEADER_HEIGHT) / (DESIGN_HEIGHT - HEADER_HEIGHT))
  // A length from the 1440x900 layout, at this window's scale.
  const px = (length: number) => Math.round(length * scale)

  const itemsById = new Map((items ?? []).map((item) => [item._id, item]))

  // The piece this page was opened with, and the row it goes in.
  const search = useSyncExternalStore(noSubscription, windowSearch, () => "")
  const query = new URLSearchParams(search)
  const withIds = (query.get("with") ?? "").split(",")
  // The outfit this page was opened to change (edit) or copy.
  const editId = query.get("edit") as Id<"outfits"> | null
  const fromId = editId ?? (query.get("copy") as Id<"outfits"> | null)
  const fromOutfit = useDeviceQuery(api.outfits.getOutfit, fromId ? { id: fromId } : "skip")
  // The day of the calendar it's for, opened from there (../dayAsked.ts).
  const forDay = fromId ? null : dayFor(query)
  // Or to be posted, opened from NEW POST (app/profile/postAsked.ts).
  const toPost = fromId || forDay ? null : backToPosting(query, "OUTFITS")
  // Its pieces, row by row: what each untouched row starts on. The HAT row
  // takes its hat, and ACCESSORIES the rest of its accessories.
  const fromPieces: Partial<Record<Slot, Id<"items">>> = {}
  let fromAccessories: Id<"items">[] | undefined
  if (fromOutfit) {
    // A long sleeve on its own is the outfit's shirt.
    const onlyLongSleeve = !fromOutfit.longSleeveId && items?.find((piece) => piece._id === fromOutfit.shirtId)?.subcategory === "LONG SLEEVE"
    Object.assign(fromPieces, {
      hoodie: fromOutfit.hoodieId,
      jacket: fromOutfit.jacketId,
      longSleeve: onlyLongSleeve ? fromOutfit.shirtId : fromOutfit.longSleeveId,
      shirt: onlyLongSleeve ? undefined : fromOutfit.shirtId,
      pants: fromOutfit.pantsId,
      shoes: fromOutfit.shoesId,
    })
    fromAccessories = []
    for (const id of fromOutfit.accessoryIds) {
      const item = items?.find((piece) => piece._id === id)
      if (item && ROWS.find((row) => row.key === "hat")!.holds(item) && !fromPieces.hat) fromPieces.hat = id
      else fromAccessories.push(id)
    }
  }
  const withItems = withIds.flatMap((id) => itemsById.get(id as Id<"items">) ?? [])
  const withIn = (key: RowKey) => withItems.find(ROWS.find((row) => row.key === key)!.holds)
  const withRow = withItems.length > 0 ? ROWS.find((row) => row.holds(withItems[0]))?.key : undefined
  // A wide screen starts on the first row; a phone on the shirt, where an
  // outfit starts (its empty flat lay says so).
  // On the long sleeves, if they're all there are.
  const holdsAny = (key: RowKey) => items?.some(ROWS.find((row) => row.key === key)!.holds)
  const firstShirt: Slot = !holdsAny("shirt") && holdsAny("longSleeve") ? "longSleeve" : "shirt"
  const startRow: RowKey = width < 1024 ? firstShirt : ROWS[0].key
  const lit = chosenLit !== undefined ? chosenLit : (withRow ?? startRow)

  // A pick whose piece has since been deleted counts as nothing.
  const picked = (slot: Slot): Item | null => {
    const id = slot in picks ? picks[slot] : (fromPieces[slot] ?? withIn(slot)?._id)
    return id ? (itemsById.get(id) ?? null) : null
  }
  // The accessories, in the order they were picked, without any deleted since.
  const accessories = (
    accessoryPicks ?? fromAccessories ?? [withIn("accessories")?._id].filter((id) => id !== undefined)
  ).flatMap(
    (id) => itemsById.get(id) ?? []
  )

  useEffect(() => () => {
    if (noteTimer.current) clearTimeout(noteTimer.current)
  }, [])

  // ESC folds the phone's sheet back down (the guided panel, over it, takes
  // its own first).
  useEffect(() => {
    if (!sheetOpen) return
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape" && !event.defaultPrevented) setSheetOpen(false)
    }
    document.addEventListener("keydown", onKey)
    return () => document.removeEventListener("keydown", onKey)
  }, [sheetOpen])

  // Pieces from before pieces had style tags, or whose analysis gave none
  // yet, are tagged now, all in one go (one of the day's AI uses), so the
  // shuffles can go by them. If that can't be done (no AI left today),
  // SHUFFLE goes by colour alone for those pieces.
  const untaggedCount = (items ?? []).filter((item) => item.tags === undefined).length
  useEffect(() => {
    if (untaggedCount === 0 || taggingAsked.current) return
    taggingAsked.current = true
    tagPieces({}).catch(() => {})
  }, [untaggedCount, tagPieces])

  // The tags GUIDED SHUFFLE suggests.
  const styleCounts = new Map<string, number>()
  for (const style of (items ?? []).flatMap(tagsOf)) styleCounts.set(style, (styleCounts.get(style) ?? 0) + 1)
  const suggestedTags = [
    ...[...styleCounts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, MOST_STYLES_SUGGESTED).map(([style]) => style),
    ...LOOKS,
  ]

  function showNote(text: string) {
    setNote(text)
    if (noteTimer.current) clearTimeout(noteTimer.current)
    noteTimer.current = setTimeout(() => setNote(null), 3200)
  }

  // Bring the lit row into view: its row in the rows column on a wide screen,
  // its tab in the tab strip on a phone. Only that column or strip scrolls:
  // scrollIntoView would scroll the page too, and while the phone's sheet is
  // still rising into place (builder-sheet-in) that dragged the whole page up.
  // Whichever isn't on screen is display:none, and is skipped.
  useEffect(() => {
    if (!lit) return
    for (const el of document.querySelectorAll<HTMLElement>(`[data-row="${lit}"], [data-tab="${lit}"]`)) {
      const box = el.parentElement
      if (!box || el.offsetParent === null) continue
      const outer = box.getBoundingClientRect()
      const inner = el.getBoundingClientRect()
      if (el.dataset.tab) {
        // Clear of the strip's faded ends too.
        const clear = 44
        const by = Math.min(0, inner.left - outer.left - clear) || Math.max(0, inner.right - outer.right + clear)
        if (by) box.scrollBy({ left: by, behavior: "smooth" })
      } else {
        const by = inner.top < outer.top ? inner.top - outer.top : inner.bottom > outer.bottom - 48 ? inner.bottom - outer.bottom + 48 : 0
        if (by) box.scrollBy({ top: by, behavior: "smooth" })
      }
    }
  }, [lit])

  const rows = ROWS.map((row) => {
    const choices = choicesOf(row, items ?? [])
    const entries: SliderEntry[] = [
      {
        key: "none",
        label: items !== undefined && choices.length === 0 ? `No ${row.noun} in the closet yet` : `No ${row.noun}`,
        empty: true,
      },
      ...choices.map((item) => ({
        key: item._id,
        label: item.name ?? item.code,
        img: smallFront(item),
        flip: item.category === "SHOES" && item.needsFlip === true,
        code: item.code,
      })),
    ]
    const swatchOf = (item: Item) => item.colors?.[0]?.hex ?? item.primaryColor?.hex ?? null
    // Each entry's type, for the phone's grid of them (./PieceTiles.tsx).
    const kinds = ["", ...choices.map((item) => item.subcategory ?? "")]
    if (row.multi) {
      const inOutfit = new Set<string>(accessories.map((item) => item._id))
      const startOn = withIn(row.key)?._id ?? fromAccessories?.[0]
      const opened = startOn ? 1 + choices.findIndex((item) => item._id === startOn) : 0
      const only = accessories.length === 1 ? accessories[0] : null
      return {
        row,
        entries,
        kinds,
        // Pieces deleted from the end of the row leave it on the last one.
        index: Math.min(accessoryFrame ?? opened, choices.length),
        out: false,
        pieceName: accessories.length === 0 ? "Nothing picked" : only ? (only.name ?? only.code) : `${accessories.length} pieces`,
        swatch: only ? swatchOf(only) : null,
        pick: (index: number) => setAccessoryFrame(index),
        multi: {
          isChecked: (index: number) => {
            const id = choices[index - 1]?._id
            return id === undefined ? inOutfit.size === 0 : inOutfit.has(id)
          },
          // "nothing" takes them all out. A second of a kind an outfit
          // has one of (ONE_OF) takes the first's place.
          onToggle: (index: number) => {
            const piece = choices[index - 1]
            const ids = accessories.map((item) => item._id)
            if (piece === undefined) setAccessoryPicks([])
            else if (inOutfit.has(piece._id)) setAccessoryPicks(ids.filter((other) => other !== piece._id))
            else {
              const one = piece.subcategory ? ONE_OF[piece.subcategory] : undefined
              const swapped = one ? accessories.filter((item) => item.subcategory === piece.subcategory) : []
              setAccessoryPicks([...accessories.filter((item) => !swapped.includes(item)).map((item) => item._id), piece._id])
              if (swapped.length > 0) showNote(`ONE ${one} TO AN OUTFIT · SWAPPED`)
            }
            setShuffled((rows) => rows.filter((key) => key !== row.key))
            setLit(row.key)
          },
        },
      }
    }
    const piece = picked(row.key as Slot)
    const last = piece?._id ?? takenOut[row.key as Slot]
    const index = last ? 1 + choices.findIndex((item) => item._id === last) : 0
    return {
      row,
      entries,
      kinds,
      // The piece that's picked, or was till it was taken out. 0 if that's
      // been deleted since, as its place is -1.
      index,
      out: piece === null && index > 0,
      pieceName: piece ? (piece.name ?? piece.code) : "Nothing picked",
      swatch: piece ? swatchOf(piece) : null,
      pick: (index: number) =>
        setPicks((current) => ({ ...current, [row.key]: index === 0 ? null : (choices[index - 1]?._id ?? null) })),
      multi: undefined,
    }
  })

  function choose(key: RowKey, pick: (index: number) => void, index: number) {
    pick(index)
    setTakenOut((current) => ({ ...current, [key]: undefined }))
    // A pick of your own, which shuffling leaves alone from now on. In
    // ACCESSORIES this only moves along the row; its ticks are the picks.
    if (!ROWS.find((row) => row.key === key)?.multi) setShuffled((rows) => rows.filter((other) => other !== key))
    setLit(key)
  }

  // What SHUFFLE and GUIDED SHUFFLE pick for: the rows that are empty, or
  // that the last of either filled, afresh, around your own picks. null, and
  // a note, when every row's one of your own.
  function toFill(): { fill: RowKey[]; kept: Item[] } | null {
    const isEmpty = (key: RowKey) => (key === "accessories" ? accessories.length === 0 : picked(key) === null)
    const fill = ROWS.map((row) => row.key).filter((key) => shuffled.includes(key) || isEmpty(key))
    if (fill.length === 0) {
      showNote("EVERY ROW HAS A PICK OF YOUR OWN")
      return null
    }
    const kept = [
      ...SLOTS.filter((slot) => !fill.includes(slot)).flatMap((slot) => picked(slot) ?? []),
      ...(fill.includes("accessories") ? [] : accessories),
    ]
    return { fill, kept }
  }

  // Puts what either picked in its rows.
  function putIn(fill: RowKey[], picks_: Partial<Record<Slot, Id<"items"> | null>>, accessories_: Id<"items">[] | undefined) {
    setPicks((current) => ({ ...current, ...picks_ }))
    setTakenOut({})
    if (accessories_) {
      setAccessoryPicks(accessories_)
      const choices = choicesOf(ROWS.find((row) => row.key === "accessories")!, items ?? [])
      setAccessoryFrame(accessories_.length > 0 ? 1 + choices.findIndex((item) => item._id === accessories_[0]) : 0)
    }
    setShuffled(fill)
    // The whole outfit, to see what came up.
    setLit(null)
  }

  function shuffle() {
    const rows = items && toFill()
    if (!rows) return
    const result = shuffleOutfit({ rows: ROWS, items, ...rows })
    // Not AI's any more, even if it lands on the same pieces.
    setReason(null)
    putIn(rows.fill, result.picks as Partial<Record<Slot, Id<"items"> | null>>, result.accessories as Id<"items">[] | undefined)
  }

  // GUIDED SHUFFLE: AI's pick, for the occasion and the tags.
  async function pickForMe() {
    const rows = items && toFill()
    if (!rows) return closeGuided()
    const asked = ++pickAsked.current
    const tags = tagsFrom(guidedTags)
    const ask = JSON.stringify([occasion.trim().toLowerCase(), tags])
    if (pickShown.current.ask !== ask) pickShown.current = { ask, outfits: [] }
    setPickProblem(null)
    setPicking(true)
    try {
      const keep = rows.kept.map((item) => item._id)
      const { picks: got, accessories: extras, why } = await pickOutfit({
        occasion,
        tags,
        fill: rows.fill,
        keep,
        shown: pickShown.current.outfits,
        today: todayHere(),
      })
      if (asked !== pickAsked.current) return
      const ids = [...Object.values(got).filter((id): id is Id<"items"> => !!id), ...(extras ?? [])]
      pickShown.current.outfits = [...pickShown.current.outfits, ids].slice(-MOST_SHOWN)
      putIn(rows.fill, got, extras)
      setReason({ why, of: outfitKey([...keep, ...ids]) })
      closeGuided()
    } catch (error) {
      if (asked !== pickAsked.current) return
      const said = error instanceof ConvexError && typeof error.data === "string" ? error.data : null
      if (!said) console.error(error)
      setPickProblem(said ? `${said.replace(/\.$/, "")}.` : "That didn't work. Check your connection, and try again.")
      setPicking(false)
    }
  }

  function closeGuided() {
    pickAsked.current++
    setPicking(false)
    setPickProblem(null)
    setGuidedOpen(false)
  }

  // The piece that's picked, pressed in its row: it's taken out, as an
  // accessory is, or, taken out, put back. A row with nothing in it is lit.
  function pressPicked({ row, index, out, pick }: (typeof rows)[number]) {
    if (row.multi) return
    const slot = row.key as Slot
    const piece = picked(slot)
    if (piece) {
      choose(slot, pick, 0)
      setTakenOut((current) => ({ ...current, [slot]: piece._id }))
    } else if (out && index > 0) choose(slot, pick, index)
    else setLit(slot)
  }

  // A piece pressed where it's laid out: its row's brought up, on that piece.
  // Pressing the board around them shows the whole outfit.
  function bringUp(id: string | null) {
    const piece = layPieces.find((one) => one._id === id)
    if (!piece) return setLit(null)
    if (piece.row === "accessories") setAccessoryFrame(rows.find(({ row }) => row.multi)!.entries.findIndex((entry) => entry.key === id))
    setLit(piece.row)
  }

  const litRow = rows.find((entry) => entry.row.key === lit) ?? null
  const wornCount = SLOTS.filter((slot) => picked(slot)).length + accessories.length
  const caption = litRow
    ? { label: litRow.row.caption, name: litRow.pieceName, swatch: litRow.swatch }
    : { label: "WHOLE OUTFIT", name: wornCount === 1 ? "1 piece" : `${wornCount} pieces`, swatch: null }
  const modelLabel = litRow
    ? `The model, with the ${litRow.row.caption.toLowerCase()} lit up`
    : "The model, with the whole outfit"
  // The model lights the lit row's parts, and a part clicked on it brings up
  // its row.
  const litParts = litRow ? litRow.row.parts : null
  const pickPart = (part: ModelPart) => {
    const row = ROWS.filter(({ parts }) => parts.includes(part)).map(({ key }) => key)
    // The shirt's two rows: the one with something in it, or, with something
    // in both or neither, each in turn.
    const full = row.filter((key) => key !== "accessories" && picked(key))
    const from = full.length === 1 ? full : [...row].reverse()
    setLit(from[(from.indexOf(lit!) + 1) % from.length])
  }
  // The drawing's chain is any jewelry picked, and its bag any bag.
  const worn = (part: ModelPart) =>
    part === "chain"
      ? accessories.some((item) => item.subcategory === "JEWELRY")
      : part === "bag"
        ? accessories.some((item) => item.subcategory === "BAGS")
        : picked(part) !== null || (part === "shirt" && picked("longSleeve") !== null)

  // The outfit so far, laid flat, and which of its pieces are the lit row's.
  const layPieces = [
    ...SLOTS.flatMap((slot) => {
      const item = picked(slot)
      return item ? [{ ...item, slot: WORN_AS[slot], row: slot as RowKey }] : []
    }),
    ...accessories.map((item) => ({ ...item, slot: "ACCESSORY", row: "accessories" as RowKey })),
  ]
  const litPieces = new Set(layPieces.filter((piece) => piece.row === lit).map((piece) => piece._id))

  // Under the whole outfit, folded into WHY THIS OUTFIT, while it's still the
  // one AI picked.
  const why = reason && !litRow && reason.of === outfitKey(layPieces.map((piece) => piece._id)) ? reason.why : null

  const missing = FULL.filter(({ slots }) => !slots.some(picked))
  const canSave = layPieces.length > 0

  // Under a phone's SHUFFLE: where the three of a full outfit are at.
  // "SHIRT, PANTS AND FOOTWEAR SELECTED", or what isn't:
  // "SHIRT SELECTED · NO PANTS OR FOOTWEAR YET".
  const listed = (names: string[]) =>
    names.length > 1 ? `${names.slice(0, -1).join(", ")} AND ${names[names.length - 1]}` : (names[0] ?? "")
  const chosenNames = FULL.filter((part) => !missing.includes(part)).map(({ name }) => name)
  const notYet = missing.length > 0 ? `NO ${listed(missing.map(({ name }) => name)).replace(" AND ", " OR ")} YET` : null
  const partsLine = [chosenNames.length > 0 ? `${listed(chosenNames)} SELECTED` : null, notYet].filter(Boolean).join(" · ")

  // The first thing that's missing, brought up to be picked.
  const goToMissing = () => {
    if (missing.length > 0) setLit(missing[0].slots.includes("shirt") ? firstShirt : missing[0].slots[0])
  }

  async function handleSave(asItIs = false) {
    if (isSaving) return
    if (!canSave) {
      goToMissing()
      showNote("PICK A PIECE FIRST")
      return
    }
    if (missing.length > 0 && !asItIs) return setAsking(true)
    setAsking(false)
    setIsSaving(true)
    // Saving has it rated. A no only saves it.
    await askForAi("own").catch(() => false)
    const [shirt, longSleeve] = [picked("shirt")?._id, picked("longSleeve")?._id]
    const pieces = {
      shirtId: shirt ?? longSleeve,
      longSleeveId: shirt && longSleeve,
      pantsId: picked("pants")?._id,
      shoesId: picked("shoes")?._id,
      hoodieId: picked("hoodie")?._id,
      jacketId: picked("jacket")?._id,
      accessoryIds: [picked("hat")?._id, ...accessories.map((item) => item._id)].filter(
        (id): id is Id<"items"> => id !== undefined
      ),
    }
    try {
      if (editId) {
        // Back to the outfit, which is rated and drawn again.
        await updateOutfit({ id: editId, ...pieces })
        close()
        router.push(pageOf("outfit", editId))
      } else if (fromId) {
        // The copy's own page.
        const made = await createOutfit(pieces)
        close()
        router.push(pageOf("outfit", made))
      } else {
        const made = await createOutfit({
          ...pieces,
          ...(forDay && { wornOn: { day: forDay.day, tzOffset: new Date().getTimezoneOffset() } }),
        })
        close()
        router.push(forDay ? forDay.back : toPost ? toPost(made) : "/outfits")
      }
    } catch (error) {
      // The server's own refusals are said on screen; anything else is a bug.
      if (!(error instanceof ConvexError)) console.error(error)
      showNote(errorText(error, "SAVE FAILED. TRY AGAIN"))
      setIsSaving(false)
    }
  }

  // The phone shows one row at a time: the lit one, or the first.
  const sheet = litRow ?? rows[0]
  const rowLabel = (row: Row) => row.caption.charAt(0) + row.caption.slice(1).toLowerCase()

  // The page's arrival (see builder-draw-in in app/globals.css): the model
  // is drawn in straight away, the rows slide in once the closet is here to
  // fill them, and the caption follows the model.
  const ready = items !== undefined

  const captionBlock = (
    <div
      className="builder-fade-in relative flex min-h-11 shrink-0 flex-col items-center gap-2 text-center"
      style={{ "--delay": "900ms" } as CSSProperties}
    >
      <span className="text-[10px] tracking-[0.3em] text-black/50 lg:text-[11px] lg:tracking-[0.25em] dark:text-white/50">
        {caption.label}
      </span>
      {why ? (
        <WhyThisOutfit key={why} why={why} card="left-1/2 mb-3 w-[22rem] -translate-x-1/2" />
      ) : (
        <span className="flex items-center gap-2 text-[13px] tracking-[0.1em]">
          {caption.swatch && (
            <span
              aria-hidden
              className="h-2.5 w-2.5 shrink-0 rounded-full border border-black/20 dark:border-white/25"
              style={{ background: caption.swatch }}
            />
          )}
          {caption.name}
        </span>
      )}
    </div>
  )

  // SHUFFLE and GUIDED SHUFFLE, under the model's caption. GUIDED shows a
  // dot while there's something typed in it.
  // On a phone the two share the width.
  const shuffleButton = (wide: boolean) =>
    `flex items-center justify-center gap-2 border border-black/20 text-black/80 transition-colors duration-150 hover:border-black/45 hover:text-black disabled:opacity-40 dark:border-white/20 dark:text-white/80 dark:hover:border-white/45 dark:hover:text-white ${
      wide ? "h-10 rounded-lg px-4 text-[11px] tracking-[0.18em]" : "h-[42px] rounded-[10px] px-3 text-[10px] tracking-[0.18em]"
    }`
  const shuffleButtons = (wide: boolean) => (
    <div
      className={`builder-fade-in shrink-0 ${wide ? "flex items-center justify-center gap-2.5" : "grid grid-cols-2 gap-2"}`}
      style={{ "--delay": "1000ms" } as CSSProperties}
    >
      <button
        type="button"
        onClick={shuffle}
        disabled={!ready}
        className={shuffleButton(wide)}
      >
        <ShuffleIcon className="h-4 w-4" />
        SHUFFLE
      </button>
      <button
        type="button"
        ref={wide ? guidedButton : undefined}
        onClick={() => setGuidedOpen(true)}
        disabled={!ready}
        aria-haspopup="dialog"
        aria-label="Guided shuffle"
        className={`relative ${shuffleButton(wide)}`}
      >
        <SlidersIcon className="h-4 w-4" />
        GUIDED SHUFFLE
        {(occasion.trim() || tagsFrom(guidedTags).length > 0) && (
          <span aria-hidden className="absolute right-1.5 top-1.5 h-1.5 w-1.5 rounded-full bg-black dark:bg-white" />
        )}
      </button>
    </div>
  )

  // VIEW: the outfit laid flat, or the big model as it was. Over the right
  // of a wide screen; over the outfit on a phone.
  const viewSwitch = (className: string) => (
    <div role="group" aria-label="View" className={`flex rounded-lg border border-black/15 p-0.5 dark:border-white/15 ${className}`}>
      {(
        [
          ["flatLay", "FLAT LAY"],
          ["model", "MODEL"],
        ] as const
      ).map(([key, words]) => (
        <button
          key={key}
          type="button"
          aria-pressed={view === key}
          disabled={key === "model" && !MODEL_READY}
          onClick={() => setView(key)}
          className={`h-7 rounded-md px-3 text-[10px] tracking-[0.16em] transition-colors duration-150 ${
            view === key
              ? "bg-black text-white dark:bg-white dark:text-black"
              : key === "model" && !MODEL_READY
                ? "text-black/35 disabled:cursor-not-allowed dark:text-white/35"
                : "text-black/55 hover:text-black dark:text-white/55 dark:hover:text-white"
          }`}
        >
          {words}
        </button>
      ))}
    </div>
  )

  // The phone's sheet: the lit row's pieces as tiles. A tap picks one (in
  // ACCESSORIES, ticks it), and the picked one tapped again is taken out.
  const sheetTiles: TileRow = {
    entries: sheet.entries,
    kinds: sheet.kinds,
    at: sheet.out ? 0 : sheet.index,
    isPicked: (index) => (sheet.multi ? sheet.multi.isChecked(index) : index === (sheet.out ? 0 : sheet.index)),
    onTap: (index) => {
      if (sheet.multi) {
        sheet.pick(index)
        sheet.multi.onToggle(index)
      } else if (index > 0 && index === sheet.index) pressPicked(sheet)
      else choose(sheet.row.key, sheet.pick, index)
    },
    emptyNote: items === undefined ? undefined : sheet.row.emptyNote,
  }
  // A swipe up the sheet's top pulls it up; down, folds it.
  // A press on the sheet's top, then its lift anywhere (the window hears
  // it): a swipe up pulls the sheet up, down folds it. A tap that doesn't
  // move is an ordinary tap (DONE, the handle); the click a swipe ends in
  // doesn't also toggle the handle.
  const swipeStart = (event: ReactPointerEvent) => {
    const from = { x: event.clientX, y: event.clientY }
    swiped.current = false
    const end = (lift: PointerEvent) => {
      window.removeEventListener("pointerup", end)
      window.removeEventListener("pointercancel", cancel)
      const dy = lift.clientY - from.y
      if (Math.abs(dy) < 24 || Math.abs(dy) < Math.abs(lift.clientX - from.x)) return
      swiped.current = true
      setSheetOpen(dy < 0)
    }
    const cancel = () => {
      window.removeEventListener("pointerup", end)
      window.removeEventListener("pointercancel", cancel)
    }
    window.addEventListener("pointerup", end)
    window.addEventListener("pointercancel", cancel)
  }

  // The model, small, to tap for the big one (once it's back): beside the caption on a phone,
  // or in the corner of the outfit while the sheet's pulled up.
  const modelTile = (className: string) => (
    <button
      type="button"
      disabled={!MODEL_READY}
      onClick={() => setView("model")}
      aria-label={MODEL_READY ? "Show the model" : undefined}
      title={MODEL_READY ? "Show the model" : undefined}
      className={`flex shrink-0 items-center justify-center rounded-[10px] border border-black/10 bg-white p-1 dark:border-white/15 dark:bg-neutral-950 ${className}`}
    >
      <OutfitModel lit={litParts} worn={worn} label={modelLabel} className="h-full" />
    </button>
  )

  // The outfit laid flat on a phone; before anything's picked, faint shapes
  // of the three it needs, and where to start.
  const phoneFlatLay = layPieces.some((piece) => piece.frontImageUrl) ? (
    <div className="absolute inset-0">
      <FlatLay
        pieces={layPieces}
        label={wornCount === 1 ? "The outfit so far: 1 piece, laid out" : `The outfit so far: ${wornCount} pieces, laid out`}
        lit={litPieces}
        moving
        // The board around them does nothing here: a phone always has a row up.
        onTap={(id) => id && bringUp(id)}
      />
    </div>
  ) : wornCount === 0 ? (
    <div className="absolute inset-0">
      <div aria-hidden className="flex h-full w-full items-center justify-center [container-type:size]">
        <div className="relative h-[min(100cqh,125cqw)] w-[min(100cqw,80cqh)] shrink-0 opacity-[0.07] dark:invert">
          <img src={categoryIconSrc.SHIRTS} alt="" className="absolute left-[29%] top-[9%] h-[30%] w-[42%] object-contain" />
          <img src={categoryIconSrc.PANTS} alt="" className="absolute left-[36%] top-[41%] h-[37%] w-[28%] object-contain" />
          <img src={categoryIconSrc.SHOES} alt="" className="absolute left-[33%] top-[80%] h-[11%] w-[34%] object-contain" />
        </div>
      </div>
      <div className="absolute inset-x-0 top-1/2 flex -translate-y-1/2 flex-col items-center gap-2 px-10 text-center">
        <p className="text-[11px] tracking-[0.22em]">START WITH A SHIRT</p>
        <p className="sentence text-black/60 dark:text-white/60">
          Pick a shirt, pants and footwear below, or let SHUFFLE pick for you.
        </p>
      </div>
    </div>
  ) : (
    <p className="absolute inset-0 flex items-center justify-center px-10 sentence text-center text-black/45 dark:text-white/45">
      Your outfit lays itself out here as you pick.
    </p>
  )

  return (
    <CloseDown closing={closing}>
    <main
      // Only from the edge, or a slip of the thumb could lose the outfit.
      data-swipe-edge
      className="flex h-dvh flex-col overflow-hidden bg-white text-black dark:bg-neutral-950 dark:text-white"
      style={{ "--layout-width": `${px(DESIGN_WIDTH)}px`, "--layout-gutter": `${px(32)}px` } as CSSProperties}
    >
      {/* The title is centred against the screen, not the space left between
          the × and SAVE, which are different widths. On a wide screen the ×
          and SAVE line up with the edges of the layout below. */}
      <header className="shrink-0 border-b border-black/10 dark:border-white/10">
        <div className="relative mx-auto flex w-full items-center justify-between px-2 py-2 lg:max-w-[var(--layout-width)] lg:px-[var(--layout-gutter)] lg:py-4">
          <Link
            href={fromId ? pageOf("outfit", fromId) : (forDay?.back ?? toPost?.() ?? "/outfits")}
            data-back
            onNavigate={close}
            aria-label="Close"
            className="z-10 flex h-11 w-11 items-center justify-center text-3xl leading-none text-black/70 hover:text-black lg:-ml-3 dark:text-white/70 dark:hover:text-white"
          >
            ×
          </Link>

          <span className="pointer-events-none absolute inset-x-0 text-center text-xs tracking-[0.3em] text-black/60 lg:tracking-[0.2em] dark:text-white/60">
            {editId ? "EDIT OUTFIT" : fromId ? "COPY OUTFIT" : "BUILD OUTFIT"}
            {(forDay || toPost) && (
              <span className="block pt-1 text-[10px] tracking-[0.18em]">{forDay ? `FOR ${dayTitle(forDay.day, "short")}` : "TO POST"}</span>
            )}
          </span>

          {/* SAVE OUTFIT: a square with a tick, like the closet's ADD ITEM.
              Dimmed, not disabled, with nothing picked. Without all of a
              full outfit, it asks first (asking). */}
          <div className="mr-1 flex lg:mr-0">
            <HeaderActionButton
              label={isSaving ? "SAVING" : "SAVE OUTFIT"}
              ariaLabel={isSaving ? "Saving" : "Save outfit"}
              onClick={() => void handleSave()}
              muted={!canSave || isSaving}
              title={canSave ? undefined : "Pick a piece first"}
            >
              <TickIcon />
            </HeaderActionButton>
          </div>

          <p
            role="status"
            className={`pointer-events-none absolute left-1/2 top-full z-30 mt-3 w-max max-w-[calc(100vw-2rem)] -translate-x-1/2 rounded-full bg-black px-4 py-2 text-center text-[10px] tracking-widest text-white transition-opacity duration-200 dark:bg-white dark:text-black ${
              note ? "opacity-100" : "opacity-0"
            }`}
          >
            {note}
          </p>
        </div>
      </header>

      {/* Wide screens: the rows, then the model, laid out as on a 1440x900
          window and scaled to fit this one (see DESIGN_WIDTH). */}
      <div className="hidden min-h-0 flex-1 lg:flex">
        <div
          className="mx-auto flex min-h-0 w-full flex-1"
          style={{ maxWidth: px(DESIGN_WIDTH), padding: `${px(24)}px ${px(32)}px`, gap: px(32) }}
        >
          {/* Scrolls without a scrollbar. The last rows fade out at the
              bottom edge, which is the sign there's more; the padding under
              them lets the last one scroll clear of the fade. */}
          <div
            className="no-scrollbar flex min-h-0 shrink-0 flex-col overflow-y-auto pb-12 [mask-image:linear-gradient(to_bottom,black_calc(100%_-_48px),transparent)]"
            style={{ width: px(780), maxWidth: "62%", gap: px(10), paddingRight: px(6) }}
          >
            {rows.map((entry, order) => {
              const { row, entries, index, out, pick, multi } = entry
              const on = lit === row.key
              return (
                <div
                  key={row.key}
                  data-row={row.key}
                  className={`relative shrink-0 border transition-colors duration-200 ${
                    on
                      ? "border-black/50 bg-black/[0.03] dark:border-white/55 dark:bg-white/[0.045]"
                      : "border-black/10 dark:border-white/10"
                  } ${ready ? "builder-row-in" : "builder-waiting"}`}
                  style={{ padding: `${px(12)}px ${px(8)}px`, borderRadius: px(18), "--row": order } as CSSProperties}
                >
                  {/* The row's name, small and faint in its top corner: the
                      slider says it to screen readers already. */}
                  <span
                    aria-hidden
                    className={`pointer-events-none absolute text-[9px] tracking-[0.25em] transition-colors duration-200 ${
                      on ? "text-black/55 dark:text-white/55" : "text-black/30 dark:text-white/30"
                    }`}
                    style={{ left: px(22), top: px(14) }}
                  >
                    {row.tab}
                  </span>
                  <OutfitSlider
                    entries={entries}
                    index={index}
                    onPick={(next) => choose(row.key, pick, next)}
                    onPickedClick={() => pressPicked(entry)}
                    out={out}
                    multi={multi}
                    size={px(120)}
                    label={rowLabel(row)}
                    lit={on}
                    arrows
                    emptyNote={items === undefined ? undefined : row.emptyNote}
                  />
                </div>
              )
            })}
          </div>

          <aside
            className="relative flex min-w-0 flex-1 flex-col items-center justify-center border-l border-black/10 dark:border-white/10"
            style={{ paddingLeft: px(32), gap: px(18) }}
          >
            {/* VIEW: the outfit laid flat, or the big model as it was. */}
            {viewSwitch("absolute right-0 top-0 z-10")}

            {view === "flatLay" ? (
              <>
                {/* The outfit so far, as its card will show it. A piece moves
                    to its place as others come and go, and the lit row's piece
                    has an aura. */}
                <div
                  className="builder-draw-in relative shrink-0 overflow-hidden rounded-2xl border border-black/10 bg-black/[0.025] dark:border-white/10 dark:bg-white/[0.03]"
                  style={{ height: px(560), width: px(448) }}
                >
                  {layPieces.some((piece) => piece.frontImageUrl) ? (
                    <FlatLay
                      pieces={layPieces}
                      label={wornCount === 1 ? "The outfit so far: 1 piece, laid out" : `The outfit so far: ${wornCount} pieces, laid out`}
                      lit={litPieces}
                      moving
                      onTap={bringUp}
                    />
                  ) : (
                    <p className="absolute inset-0 flex items-center justify-center px-10 sentence text-center text-black/45 dark:text-white/45">
                      Your outfit lays itself out here as you pick.
                    </p>
                  )}
                </div>
                {captionBlock}
                {shuffleButtons(true)}
                {/* The model, small in the corner: lit as it is in the big
                    view, and a part clicked still brings up its row. */}
                <OutfitModel
                  lit={litParts}
                  worn={worn}
                  label={modelLabel}
                  onPick={pickPart}
                  className="builder-draw-in absolute bottom-0 right-0"
                  style={{ height: px(150) }}
                />
              </>
            ) : (
              <>
                <OutfitModel
                  lit={litParts}
                  worn={worn}
                  label={modelLabel}
                  onPick={pickPart}
                  className="builder-draw-in shrink-0"
                  style={{ height: px(630) }}
                />
                {captionBlock}
                {shuffleButtons(true)}
              </>
            )}
          </aside>
        </div>
      </div>

      {/* Phones and narrow windows: the outfit laid flat (or the model) on
          top, and the lit row's pieces in the sheet under it, which pulls up
          to show them all. */}
      <div className="flex min-h-0 flex-1 flex-col lg:hidden">
        <div className="flex min-h-0 flex-1 flex-col gap-2.5 px-4 pb-3 pt-2.5">
          {!sheetOpen && <div className="flex shrink-0 justify-end">{viewSwitch("")}</div>}
          <div className="builder-draw-in relative min-h-0 flex-1 overflow-hidden rounded-2xl border border-black/10 bg-black/[0.025] dark:border-white/10 dark:bg-white/[0.03]">
            {view === "flatLay" ? (
              phoneFlatLay
            ) : (
              <OutfitModel
                lit={litParts}
                worn={worn}
                label={modelLabel}
                onPick={pickPart}
                className="absolute inset-y-3 left-1/2 -translate-x-1/2"
              />
            )}
            {sheetOpen && view === "flatLay" && modelTile("absolute bottom-2.5 right-2.5 h-[60px] w-10")}
          </div>
          {!sheetOpen && (
            <>
              <div
                className="builder-fade-in relative flex shrink-0 items-center justify-between gap-3"
                style={{ "--delay": "900ms" } as CSSProperties}
              >
                <div className={`flex min-w-0 flex-col ${why ? "items-start gap-2" : "gap-1.5"}`}>
                  <span className="text-[10px] tracking-[0.22em] text-black/55 dark:text-white/55">{caption.label}</span>
                  {why ? (
                    // Its card's as wide as the outfit it opens over.
                    <WhyThisOutfit key={why} why={why} card="inset-x-0 mb-2" />
                  ) : (
                    <span className="flex min-w-0 items-center gap-2 text-[14px] tracking-[0.1em]">
                      {caption.swatch && (
                        <span
                          aria-hidden
                          className="h-2 w-2 shrink-0 rounded-full border border-black/20 dark:border-white/25"
                          style={{ background: caption.swatch }}
                        />
                      )}
                      <span className="truncate">{caption.name}</span>
                    </span>
                  )}
                </div>
                {view === "flatLay" && modelTile("h-[70px] w-[46px]")}
              </div>
              {shuffleButtons(false)}
              <p
                aria-live="polite"
                className="builder-fade-in -mt-0.5 shrink-0 truncate text-[10px] tracking-[0.2em] text-black/50 dark:text-white/50"
                style={{ "--delay": "1050ms" } as CSSProperties}
              >
                {partsLine}
              </p>
            </>
          )}
        </div>

        <div
          className="builder-sheet-in flex shrink-0 flex-col overflow-hidden rounded-t-[20px] border-t border-black/10 bg-white shadow-[0_-10px_30px_rgba(0,0,0,0.06)] transition-[height] duration-300 ease-out dark:border-white/10 dark:bg-neutral-900"
          style={{ height: sheetOpen ? "64dvh" : "calc(224px + env(safe-area-inset-bottom))" }}
        >
          <div className="shrink-0 touch-none" onPointerDown={swipeStart}>
            <button
              type="button"
              onClick={() => {
                if (swiped.current) swiped.current = false
                else setSheetOpen(!sheetOpen)
              }}
              aria-expanded={sheetOpen}
              aria-label={sheetOpen ? "Show fewer" : `Show all the ${sheet.row.noun}`}
              className="mx-auto flex h-5 w-20 items-end justify-center"
            >
              <span aria-hidden className="block h-1 w-[38px] rounded-full bg-black/15 dark:bg-white/20" />
            </button>
            {sheetOpen && (
              <div className="flex items-center justify-between gap-3 px-4 pt-2.5">
                <div className="flex min-w-0 flex-col gap-1.5">
                  <span className="text-[10px] tracking-[0.22em] text-black/55 dark:text-white/55">{sheet.row.caption}</span>
                  <span className="truncate text-[14px] tracking-[0.1em]">{sheet.pieceName}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setSheetOpen(false)}
                  className="h-[34px] shrink-0 rounded-full border border-black/15 px-4 text-[10px] tracking-[0.18em] dark:border-white/20"
                >
                  DONE
                </button>
              </div>
            )}
          </div>
          {/* Scrolls sideways only, like the closet's category tabs. A dot:
              something's picked; a ring: a full outfit has one.
              The lit row's tab, tapped again, pulls the sheet up or down. */}
          <div
            ref={edgeFade}
            className="edge-fade no-scrollbar flex shrink-0 touch-pan-x gap-1.5 overflow-x-auto overflow-y-hidden overscroll-x-contain px-4 pt-3"
          >
            {rows.map(({ row }) => {
              const on = sheet.row.key === row.key
              const has = row.multi ? accessories.length > 0 : picked(row.key as Slot) !== null
              const without = !has && missing.some(({ slots }) => slots.some((slot) => slot === row.key))
              return (
                <button
                  key={row.key}
                  type="button"
                  data-tab={row.key}
                  aria-pressed={on}
                  onClick={() => (on ? setSheetOpen(!sheetOpen) : setLit(row.key))}
                  className={`relative flex h-[34px] shrink-0 items-center gap-1.5 rounded-[10px] border px-3 text-[10px] tracking-[0.14em] transition-colors duration-200 ${
                    on
                      ? "border-black bg-black text-white dark:border-white dark:bg-white dark:text-black"
                      : "border-black/10 text-black/75 dark:border-white/15 dark:text-white/75"
                  }`}
                >
                  {row.tab}
                  {has && <span aria-hidden className={`h-[5px] w-[5px] rounded-full ${on ? "bg-white dark:bg-black" : "bg-black dark:bg-white"}`} />}
                  {without && (
                    <span
                      aria-hidden
                      className={`h-[5px] w-[5px] rounded-full border ${on ? "border-white dark:border-black" : "border-black/50 dark:border-white/50"}`}
                    />
                  )}
                  <span className="sr-only">{has ? ", picked" : without ? ", not picked yet" : ""}</span>
                </button>
              )
            })}
          </div>
          {sheetOpen ? (
            <div key={sheet.row.key} className="no-scrollbar min-h-0 flex-1 overflow-y-auto px-4 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-4">
              <PieceGrid row={sheetTiles} />
            </div>
          ) : (
            <PieceStrip key={sheet.row.key} row={sheetTiles} className={`mt-3.5 ${ready ? "builder-fade-in" : "builder-waiting"}`} />
          )}
        </div>
      </div>
      {asking && (
        <QuestionPopup
          title={editId ? "SAVE THE OUTFIT AS IT IS?" : "BUILD THE OUTFIT AS IT IS?"}
          yes={editId ? "SAVE AS IS" : "BUILD AS IS"}
          onYes={() => void handleSave(true)}
          onNo={() => {
            setAsking(false)
            goToMissing()
          }}
        >
          <p className={questionLine}>YOU&apos;RE MISSING {listWords(missing.map(({ words }) => words))}.</p>
          <p className={questionLine}>ARE YOU SURE YOU WANT TO {editId ? "SAVE" : "BUILD"} IT WITHOUT {missing.length === 1 && missing[0].name === "SHIRT" ? "ONE" : "THEM"}?</p>
        </QuestionPopup>
      )}
      {guidedOpen && (
        <GuidedShufflePanel
          occasion={occasion}
          tags={guidedTags}
          suggestions={suggestedTags}
          picking={picking}
          problem={pickProblem}
          onOccasion={setOccasion}
          onTags={setGuidedTags}
          onPick={pickForMe}
          onClose={closeGuided}
          anchor={guidedButton}
        />
      )}
      {/* This page's small tutorial (components/Tips.tsx). */}
      <Tips page="builder" />
    </main>
    </CloseDown>
  )
}
