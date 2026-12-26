"use client"

import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type CSSProperties } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { ConvexError } from "convex/values"
import type { FunctionReturnType } from "convex/server"
import { useDeviceAction, useDeviceMutation, useDeviceQuery } from "@/contexts/device"
import { api } from "@/convex/_generated/api"
import { Id } from "@/convex/_generated/dataModel"
import { OutfitModel, type ModelPart } from "@/components/OutfitModel"
import { FlatLay } from "@/components/FlatLay"
import { OutfitSlider, type SliderEntry } from "@/components/OutfitSlider"
import { Tips } from "@/components/Tips"
import { HeaderActionButton, TickIcon } from "@/components/HeaderActionButton"
import { ShuffleIcon, SlidersIcon } from "@/components/icons"
import { storedSetting } from "@/contexts/storedSetting"
import { GuidedShufflePanel } from "./GuidedShuffle"
import { byRank, typeRank } from "../../closetSort"
import { NO_PREFERENCES, STYLES, hasPreferences, parsePreferences, shuffleOutfit, tagsOf, type ShufflePreferences } from "./shuffle"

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
// bag, one pair of sunglasses, one fragrance): picking a second swaps it
// for the first. Only jewelry, and the OTHER kind, which is anything, take
// as many as you like. See `multi` in components/OutfitSlider.tsx
// for how picking several works.
//
// On a wide screen the rows are stacked on the left (they scroll), and on the
// right the outfit so far is laid out flat, as its card will show it, with
// the piece of the row being picked given a bright aura; the model stands
// small in the corner, lit the same way. A switch over it brings back the
// big model instead (VIEW, kept in this browser). On a phone the model is on
// top and one row at a time sits in a sheet below it, with tabs to switch
// rows.
//
// Opened as /outfits/new?with=<piece>, it starts with that piece picked and
// its row lit (BUILD OUTFIT WITH THIS PIECE on a piece's page). Opened as
// ?edit=<outfit> (the pencil on an outfit's page), it starts with that
// outfit's pieces picked, and saving changes that outfit; as ?copy=<outfit>
// (the copy icon), the same, saved as a new one.
//
// SHUFFLE and GUIDED SHUFFLE, under the model, put together an outfit that
// goes together, in the rows you haven't picked in yourself (see
// ./shuffle.ts). They go by the pieces' style tags; a closet with pieces not
// tagged yet has them tagged when this page opens (convex/pieceTags.ts).

type Item = FunctionReturnType<typeof api.items.getAllItems>[number]
type RowKey = "hoodie" | "jacket" | "shirt" | "pants" | "shoes" | "hat" | "accessories"
// The rows that hold one piece each.
type Slot = Exclude<RowKey, "accessories">
const SLOTS: Slot[] = ["hoodie", "jacket", "shirt", "pants", "shoes", "hat"]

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
    key: "shirt",
    parts: ["shirt"],
    caption: "SHIRT",
    tab: "SHIRT",
    noun: "shirt",
    holds: (item) => item.category === "SHIRTS",
    emptyNote: "NO SHIRTS YET",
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
    // The drawing's chain and bag. The rest (belts, sunglasses, fragrances)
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
// lists them (LONG PANTS, then SHORTS; JACKETS, VESTS, COATS), and in the
// order they were added within each, as the slider always had them.
function choicesOf(row: Row, items: Item[]): Item[] {
  return items
    .filter(row.holds)
    .sort((a, b) => byRank(typeRank(a.category, a.subcategory), typeRank(b.category, b.subcategory)))
}

// The kinds of accessory an outfit has one of, and how the note that a
// second one swapped for the first names each.
const ONE_OF: Record<string, string> = {
  BELTS: "BELT",
  SUNGLASSES: "PAIR OF SUNGLASSES",
  BAGS: "BAG",
  FRAGRANCES: "FRAGRANCE",
}

// The row a part of the drawing belongs to.
const rowOfPart = (part: ModelPart): RowKey => ROWS.find((row) => row.parts.includes(part))!.key

// What an outfit can't be saved without, and how the reminder names each.
const NEEDED: { slot: Slot; words: string }[] = [
  { slot: "shirt", words: "A SHIRT" },
  { slot: "pants", words: "PANTS" },
  { slot: "shoes", words: "FOOTWEAR" },
]

// GUIDED SHUFFLE's choices, kept in this browser for next time (a JSON
// string, read guardedly by parsePreferences).
const useStoredPreferences = storedSetting<string>("guidedShuffle", "", (stored) => stored ?? "")

// What the right of a wide screen shows: the outfit laid flat with the model
// small in the corner, or the big model as it was. Kept in this browser.
type BuilderView = "flatLay" | "model"
const useBuilderView = storedSetting<BuilderView>("builderView", "flatLay", (stored) =>
  stored === "model" ? "model" : "flatLay"
)

// What each one-piece row is worn as, for the flat lay (app/outfits/flatLay.ts).
const WORN_AS: Record<Slot, string> = {
  hoodie: "OUTERWEAR 1",
  jacket: "OUTERWEAR 2",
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

// "A SHIRT", "A SHIRT AND PANTS", "A SHIRT, PANTS AND FOOTWEAR"
function listWords(words: string[]): string {
  if (words.length <= 1) return words.join("")
  return `${words.slice(0, -1).join(", ")} AND ${words[words.length - 1]}`
}

export default function NewOutfitPage() {
  const router = useRouter()
  const items = useDeviceQuery(api.items.getAllItems)
  const createOutfit = useDeviceMutation(api.outfits.createOutfit)
  const updateOutfit = useDeviceMutation(api.outfits.updateOutfit)

  // Picks made here. A row missing from it hasn't been touched, and starts
  // on nothing, or on the piece this page was opened with.
  const [picks, setPicks] = useState<Partial<Record<Slot, Id<"items"> | null>>>({})
  // The accessories picked, in the order they were. undefined until the row
  // is touched, like a row missing from picks.
  const [accessoryPicks, setAccessoryPicks] = useState<Id<"items">[] | undefined>(undefined)
  // Where the ACCESSORIES row is: the entry in its frame. undefined until it
  // moves, for the piece this page was opened with, or "nothing".
  const [accessoryFrame, setAccessoryFrame] = useState<number | undefined>(undefined)
  // The row being picked, lit on the model. null shows the whole outfit
  // (click the big piece of the lit row to get there); undefined until
  // anything's clicked, for the row of the piece it was opened with, or the
  // first row.
  const [chosenLit, setLit] = useState<RowKey | null | undefined>(undefined)
  const [isSaving, setIsSaving] = useState(false)
  const [note, setNote] = useState<string | null>(null)
  const noteTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  // The rows the last shuffle filled (or left empty): the next one picks
  // them afresh. A pick of your own in one takes it off.
  const [shuffled, setShuffled] = useState<RowKey[]>([])
  const [guidedOpen, setGuidedOpen] = useState(false)
  const guidedButton = useRef<HTMLButtonElement | null>(null)
  const tagPieces = useDeviceAction(api.pieceTags.tagPieces)
  // Tagging the closet's untagged pieces: once a visit, when there are any.
  const [tagging, setTagging] = useState(false)
  const taggingAsked = useRef(false)
  const [storedPreferences, storePreferences] = useStoredPreferences()
  const [view, setView] = useBuilderView()
  const preferences = useMemo(() => parsePreferences(storedPreferences), [storedPreferences])
  const setPreferences = (next: ShufflePreferences) =>
    storePreferences(hasPreferences(next) ? JSON.stringify(next) : "")

  const width = useSyncExternalStore(subscribeToResize, windowWidth, () => DESIGN_WIDTH)
  const height = useSyncExternalStore(subscribeToResize, windowHeight, () => DESIGN_HEIGHT)
  const scale = Math.min(width / DESIGN_WIDTH, (height - HEADER_HEIGHT) / (DESIGN_HEIGHT - HEADER_HEIGHT))
  // A length from the 1440x900 layout, at this window's scale.
  const px = (length: number) => Math.round(length * scale)

  const itemsById = new Map((items ?? []).map((item) => [item._id, item]))

  // The piece this page was opened with, and the row it goes in.
  const search = useSyncExternalStore(noSubscription, windowSearch, () => "")
  const query = new URLSearchParams(search)
  const withId = query.get("with")
  // The outfit this page was opened to change (edit) or copy.
  const editId = query.get("edit") as Id<"outfits"> | null
  const fromId = editId ?? (query.get("copy") as Id<"outfits"> | null)
  const fromOutfit = useDeviceQuery(api.outfits.getOutfit, fromId ? { id: fromId } : "skip")
  // Its pieces, row by row: what each untouched row starts on. The HAT row
  // takes its hat, and ACCESSORIES the rest of its accessories.
  const fromPieces: Partial<Record<Slot, Id<"items">>> = {}
  let fromAccessories: Id<"items">[] | undefined
  if (fromOutfit) {
    Object.assign(fromPieces, {
      hoodie: fromOutfit.hoodieId,
      jacket: fromOutfit.jacketId,
      shirt: fromOutfit.shirtId,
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
  const withItem = withId ? itemsById.get(withId as Id<"items">) : undefined
  const withRow = withItem ? ROWS.find((row) => row.holds(withItem))?.key : undefined
  const lit = chosenLit !== undefined ? chosenLit : (withRow ?? ROWS[0].key)

  // A pick whose piece has since been deleted counts as nothing.
  const picked = (slot: Slot): Item | null => {
    const id = slot in picks ? picks[slot] : (fromPieces[slot] ?? (slot === withRow ? withItem?._id : null))
    return id ? (itemsById.get(id) ?? null) : null
  }
  // The accessories, in the order they were picked, without any deleted since.
  const accessories = (
    accessoryPicks ?? fromAccessories ?? (withRow === "accessories" && withItem ? [withItem._id] : [])
  ).flatMap(
    (id) => itemsById.get(id) ?? []
  )

  useEffect(() => () => {
    if (noteTimer.current) clearTimeout(noteTimer.current)
  }, [])

  // Pieces from before pieces had style tags, or whose analysis gave none
  // yet, are tagged now, all in one go (one of the day's AI uses), so the
  // shuffles can go by them. If that can't be done (no AI left today), the
  // shuffles go by colour alone for those pieces.
  const untaggedCount = (items ?? []).filter((item) => item.tags === undefined).length
  useEffect(() => {
    if (untaggedCount === 0 || taggingAsked.current) return
    taggingAsked.current = true
    // Not set straight away: the effect only starts the work.
    queueMicrotask(() => setTagging(true))
    tagPieces({})
      .catch(() => {})
      .finally(() => setTagging(false))
  }, [untaggedCount, tagPieces])

  // The style tags GUIDED SHUFFLE offers: the ones the closet's pieces have
  // (all of them, until any have), and the one chosen, whatever it is.
  const closetStyles = new Set((items ?? []).flatMap(tagsOf))
  const styles = STYLES.filter(
    (style) => closetStyles.size === 0 || closetStyles.has(style.key) || style.key === preferences.style
  )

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
        const by = inner.left < outer.left ? inner.left - outer.left - 12 : inner.right > outer.right ? inner.right - outer.right + 12 : 0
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
        img: item.frontImageUrl,
        flip: item.category === "SHOES" && item.needsFlip === true,
        code: item.code,
      })),
    ]
    const swatchOf = (item: Item) => item.colors?.[0]?.hex ?? item.primaryColor?.hex ?? null
    if (row.multi) {
      const inOutfit = new Set<string>(accessories.map((item) => item._id))
      const startOn = withRow === row.key && withItem ? withItem._id : fromAccessories?.[0]
      const opened = startOn ? 1 + choices.findIndex((item) => item._id === startOn) : 0
      const only = accessories.length === 1 ? accessories[0] : null
      return {
        row,
        entries,
        // Pieces deleted from the end of the row leave it on the last one.
        index: Math.min(accessoryFrame ?? opened, choices.length),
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
    return {
      row,
      entries,
      index: piece ? 1 + choices.findIndex((item) => item._id === piece._id) : 0,
      pieceName: piece ? (piece.name ?? piece.code) : "Nothing picked",
      swatch: piece ? swatchOf(piece) : null,
      pick: (index: number) =>
        setPicks((current) => ({ ...current, [row.key]: index === 0 ? null : (choices[index - 1]?._id ?? null) })),
      multi: undefined,
    }
  })

  function choose(key: RowKey, pick: (index: number) => void, index: number) {
    pick(index)
    // A pick of your own, which shuffling leaves alone from now on. In
    // ACCESSORIES this only moves along the row; its ticks are the picks.
    if (!ROWS.find((row) => row.key === key)?.multi) setShuffled((rows) => rows.filter((other) => other !== key))
    setLit(key)
  }

  // SHUFFLE (no preferences) and GUIDED SHUFFLE: the rows that are empty, or
  // that the last shuffle filled, picked afresh around your own picks.
  function shuffle(with_: ShufflePreferences) {
    if (!items) return
    const isEmpty = (key: RowKey) => (key === "accessories" ? accessories.length === 0 : picked(key) === null)
    const fill = ROWS.map((row) => row.key).filter((key) => shuffled.includes(key) || isEmpty(key))
    if (fill.length === 0) {
      showNote("EVERY ROW HAS A PICK OF YOUR OWN")
      return
    }
    const kept = [
      ...SLOTS.filter((slot) => !fill.includes(slot)).flatMap((slot) => picked(slot) ?? []),
      ...(fill.includes("accessories") ? [] : accessories),
    ]
    const result = shuffleOutfit({ rows: ROWS, items, kept, fill, preferences: with_ })
    setPicks((current) => ({ ...current, ...(result.picks as Partial<Record<Slot, Id<"items"> | null>>) }))
    if (result.accessories) {
      const ids = result.accessories as Id<"items">[]
      setAccessoryPicks(ids)
      const choices = choicesOf(ROWS.find((row) => row.key === "accessories")!, items)
      setAccessoryFrame(ids.length > 0 ? 1 + choices.findIndex((item) => item._id === ids[0]) : 0)
    }
    setShuffled(result.shuffled as RowKey[])
    // The whole outfit, to see what came up.
    setLit(null)
    if (result.unmatched.length > 0) {
      const names = result.unmatched.map((key) => ROWS.find((row) => row.key === key)!.noun.toUpperCase())
      showNote(
        result.unmatched.length === 3 ? "NOTHING MATCHED · PICKED WHAT GOES BEST" : `NO ${listWords(names)} MATCHED · PICKED WHAT GOES BEST`
      )
    }
  }

  // The big piece of a row: lights the row up, or, if it's lit already,
  // shows the whole outfit. A piece a shuffle put there becomes yours, which
  // the next shuffle keeps.
  function toggleLit(key: RowKey) {
    setLit(lit === key ? null : key)
    setShuffled((rows) => rows.filter((other) => other !== key))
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
  const pickPart = (part: ModelPart) => setLit(rowOfPart(part))
  // The drawing's chain is any jewelry picked, and its bag any bag.
  const worn = (part: ModelPart) =>
    part === "chain"
      ? accessories.some((item) => item.subcategory === "JEWELRY")
      : part === "bag"
        ? accessories.some((item) => item.subcategory === "BAGS")
        : picked(part) !== null

  // The outfit so far, laid flat, and which of its pieces are the lit row's.
  const layPieces = [
    ...SLOTS.flatMap((slot) => {
      const item = picked(slot)
      return item ? [{ ...item, slot: WORN_AS[slot], row: slot as RowKey }] : []
    }),
    ...accessories.map((item) => ({ ...item, slot: "ACCESSORY", row: "accessories" as RowKey })),
  ]
  const litPieces = new Set(layPieces.filter((piece) => piece.row === lit).map((piece) => piece._id))

  const missing = NEEDED.filter(({ slot }) => !picked(slot))
  const canSave = missing.length === 0

  async function handleSave() {
    if (isSaving) return
    if (!canSave) {
      // Take you to the first thing missing, and say what's needed.
      setLit(missing[0].slot)
      showNote(`PICK ${listWords(missing.map((need) => need.words))} FIRST`)
      return
    }
    setIsSaving(true)
    const pieces = {
      shirtId: picked("shirt")?._id,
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
        router.push(`/outfits/${editId}`)
      } else if (fromId) {
        // The copy's own page.
        router.push(`/outfits/${await createOutfit(pieces)}`)
      } else {
        await createOutfit(pieces)
        router.push("/outfits")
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
      className="builder-fade-in flex min-h-11 shrink-0 flex-col items-center gap-2 text-center"
      style={{ "--delay": "900ms" } as CSSProperties}
    >
      <span className="text-[10px] tracking-[0.3em] text-black/50 lg:text-[11px] lg:tracking-[0.25em] dark:text-white/50">
        {caption.label}
      </span>
      <span className="flex items-center gap-2 text-[15px]">
        {caption.swatch && (
          <span
            aria-hidden
            className="h-2.5 w-2.5 shrink-0 rounded-full border border-black/20 dark:border-white/25"
            style={{ background: caption.swatch }}
          />
        )}
        {caption.name}
      </span>
    </div>
  )

  // SHUFFLE and GUIDED SHUFFLE, under the model's caption. GUIDED shows a
  // dot while it has choices made.
  const shuffleButton = (wide: boolean) =>
    `flex items-center justify-center gap-2 rounded-lg border border-black/20 text-black/80 transition-colors duration-150 hover:border-black/45 hover:text-black disabled:opacity-40 dark:border-white/20 dark:text-white/80 dark:hover:border-white/45 dark:hover:text-white ${
      wide ? "h-10 px-4 text-[11px] tracking-[0.18em]" : "h-9 px-3.5 text-[10px] tracking-[0.15em]"
    }`
  const shuffleButtons = (wide: boolean) => (
    <div
      className="builder-fade-in flex shrink-0 items-center justify-center gap-2.5"
      style={{ "--delay": "1000ms" } as CSSProperties}
    >
      <button
        type="button"
        onClick={() => shuffle(NO_PREFERENCES)}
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
        {wide ? "GUIDED SHUFFLE" : "GUIDED"}
        {hasPreferences(preferences) && (
          <span aria-hidden className="absolute right-1.5 top-1.5 h-1.5 w-1.5 rounded-full bg-black dark:bg-white" />
        )}
      </button>
    </div>
  )

  return (
    <main
      className="flex h-dvh flex-col overflow-hidden bg-white text-black dark:bg-neutral-950 dark:text-white"
      style={{ "--layout-width": `${px(DESIGN_WIDTH)}px`, "--layout-gutter": `${px(32)}px` } as CSSProperties}
    >
      {/* The title is centred against the screen, not the space left between
          the × and SAVE, which are different widths. On a wide screen the ×
          and SAVE line up with the edges of the layout below. */}
      <header className="shrink-0 border-b border-black/10 dark:border-white/10">
        <div className="relative mx-auto flex w-full items-center justify-between px-2 py-2 lg:max-w-[var(--layout-width)] lg:px-[var(--layout-gutter)] lg:py-4">
          <Link
            href={fromId ? `/outfits/${fromId}` : "/outfits"}
            aria-label="Close"
            className="z-10 flex h-11 w-11 items-center justify-center text-3xl leading-none text-black/70 hover:text-black lg:-ml-3 dark:text-white/70 dark:hover:text-white"
          >
            ×
          </Link>

          <span className="pointer-events-none absolute inset-x-0 text-center text-xs tracking-[0.3em] text-black/60 lg:tracking-[0.2em] dark:text-white/60">
            {editId ? "EDIT OUTFIT" : fromId ? "COPY OUTFIT" : "BUILD OUTFIT"}
          </span>

          {/* SAVE OUTFIT: a square with a tick, like the closet's ADD ITEM.
              Not disabled when something's missing: it's dimmed, and
              pressing it says what's missing and takes you there. */}
          <div className="mr-1 flex lg:mr-0">
            <HeaderActionButton
              label={isSaving ? "SAVING" : "SAVE OUTFIT"}
              ariaLabel={isSaving ? "Saving" : "Save outfit"}
              onClick={handleSave}
              muted={!canSave || isSaving}
              title={canSave ? undefined : "Pick a shirt, pants and footwear first"}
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
            {rows.map(({ row, entries, index, pick, multi }, order) => {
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
                    onPickedClick={() => toggleLit(row.key)}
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
            <div
              role="group"
              aria-label="View"
              className="absolute right-0 top-0 z-10 flex rounded-lg border border-black/15 p-0.5 dark:border-white/15"
            >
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
                  onClick={() => setView(key)}
                  className={`h-7 rounded-md px-3 text-[10px] tracking-[0.16em] transition-colors duration-150 ${
                    view === key
                      ? "bg-black text-white dark:bg-white dark:text-black"
                      : "text-black/55 hover:text-black dark:text-white/55 dark:hover:text-white"
                  }`}
                >
                  {words}
                </button>
              ))}
            </div>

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
                    />
                  ) : (
                    <p className="absolute inset-0 flex items-center justify-center px-10 text-center text-[10px] leading-relaxed tracking-[0.2em] text-black/35 dark:text-white/35">
                      YOUR OUTFIT LAYS ITSELF OUT HERE AS YOU PICK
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

      {/* Phones and narrow windows: the model on top, one row in the sheet. */}
      <div className="flex min-h-0 flex-1 flex-col lg:hidden">
        <div className="flex min-h-0 flex-1 flex-col items-center gap-3 px-4 pb-3 pt-4">
          <div className="relative min-h-0 w-full flex-1">
            <OutfitModel
              lit={litParts}
              worn={worn}
              label={modelLabel}
              onPick={pickPart}
              className="builder-draw-in absolute inset-y-0 left-1/2 h-full -translate-x-1/2"
            />
          </div>
          {captionBlock}
          {shuffleButtons(false)}
        </div>

        <div className="builder-sheet-in shrink-0 rounded-t-[20px] border-t border-black/10 bg-neutral-50 pb-5 pt-2.5 dark:border-white/10 dark:bg-neutral-900">
          <span aria-hidden className="mx-auto mb-3.5 block h-1 w-10 rounded-full bg-black/15 dark:bg-white/20" />
          {/* Scrolls sideways only, like the closet's category tabs. */}
          <div className="no-scrollbar flex touch-pan-x gap-1.5 overflow-x-auto overflow-y-hidden overscroll-x-contain px-3">
            {rows.map(({ row }) => {
              const on = sheet.row.key === row.key
              return (
                <button
                  key={row.key}
                  type="button"
                  data-tab={row.key}
                  aria-pressed={on}
                  onClick={() => setLit(row.key)}
                  className={`h-10 min-w-[66px] shrink-0 rounded-lg border px-3 text-[10px] tracking-[0.08em] transition-colors duration-200 ${
                    on
                      ? "border-black/45 bg-black/[0.07] text-black dark:border-white/55 dark:bg-white/[0.15] dark:text-white"
                      : "border-black/15 text-black/55 dark:border-white/20 dark:text-white/55"
                  }`}
                >
                  {row.tab}
                </button>
              )
            })}
          </div>
          <OutfitSlider
            key={sheet.row.key}
            className={`mt-3.5 ${ready ? "builder-fade-in" : "builder-waiting"}`}
            entries={sheet.entries}
            index={sheet.index}
            onPick={(next) => choose(sheet.row.key, sheet.pick, next)}
            // A piece a shuffle put there, tapped: yours now (see toggleLit).
            onPickedClick={() => setShuffled((rows) => rows.filter((other) => other !== sheet.row.key))}
            multi={sheet.multi}
            size={96}
            label={rowLabel(sheet.row)}
            emptyNote={items === undefined ? undefined : sheet.row.emptyNote}
            tileClassName="border border-black/10 bg-white dark:border-white/15 dark:bg-neutral-800"
          />
        </div>
      </div>
      {guidedOpen && (
        <GuidedShufflePanel
          preferences={preferences}
          styles={styles}
          tagging={tagging}
          onChange={setPreferences}
          anchor={guidedButton}
          onClose={() => setGuidedOpen(false)}
          onGenerate={() => {
            setGuidedOpen(false)
            shuffle(preferences)
          }}
        />
      )}
      {/* This page's small tutorial (components/Tips.tsx). */}
      <Tips page="builder" />
    </main>
  )
}
