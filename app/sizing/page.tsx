"use client"

import Link from "next/link"
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react"
import { ConvexError } from "convex/values"
import { useDeviceMutation, useDeviceQuery } from "@/contexts/device"
import { useAiAction } from "@/components/AiPermission"
import { api } from "@/convex/_generated/api"
import type { Id } from "@/convex/_generated/dataModel"
import { MenuPanel } from "@/components/MenuPanel"
import { clearsPhoneNav, PhoneNav } from "@/components/PhoneNav"
import { HeaderActionButton, PlusIcon } from "@/components/HeaderActionButton"
import { ChevronLeftIcon } from "@/components/icons"
import { GARMENT_OPTIONS, describeProfile, INPUT_CLASS, FIELD_CLASS } from "./shared"
import { StatsPanel } from "./StatsPanel"
import { ChartDetail, ChartSwitcher } from "./ChartDetail"
import { fadeWhenMoreBelow } from "@/components/EdgeFade"
import { HelpNote } from "@/components/HelpNote"
import { Tips } from "@/components/Tips"
import { Skeleton, SkeletonPage } from "@/components/Skeleton"
import { withoutCameraData } from "../photoPipeline"

// The laptop breakpoint, read as an external store rather than mirrored into
// state. Same 1024px as Tailwind's `lg:` and as .stats-dock in globals.css —
// the one number that decides whether the stats form is a column or a sheet.
const DESKTOP_QUERY = "(min-width: 1024px)"

function subscribeDesktop(onChange: () => void) {
  const query = window.matchMedia(DESKTOP_QUERY)
  query.addEventListener("change", onChange)
  return () => query.removeEventListener("change", onChange)
}

function getIsDesktop() {
  return window.matchMedia(DESKTOP_QUERY).matches
}

export default function SizingPage() {
  const profile = useDeviceQuery(api.sizing.getBodyProfile)
  const generateUploadUrl = useDeviceMutation(api.items.generateUploadUrl)
  const createChart = useDeviceMutation(api.sizing.createChart)
  const updateChart = useDeviceMutation(api.sizing.updateChart)
  const saveChart = useDeviceMutation(api.sizing.saveChart)
  const deleteChart = useDeviceMutation(api.sizing.deleteChart)
  // sizingRead, not sizing: the reader runs on Convex's Node runtime and so
  // lives in its own file (see convex/sizingRead.ts).
  const readChart = useAiAction(api.sizingRead.readChart, "pressed")

  // Which units to display in. The saved preference is the default, and this
  // override is set only when the toggle is actually clicked — so the page
  // never has to copy the query's value into state with an effect, and the
  // toggle still takes effect on the chart cards immediately.
  const [unitsOverride, setUnitsOverride] = useState<
    "IMPERIAL" | "METRIC" | null
  >(null)
  const imperial = (unitsOverride ?? profile?.units ?? "IMPERIAL") !== "METRIC"

  // Declared after `imperial` because the verdict text is worded in whichever
  // unit is on screen, and the query re-runs when that changes.
  const charts = useDeviceQuery(api.sizing.listCharts, { unitsImperial: imperial })

  const [showAdd, setShowAdd] = useState(false)
  const [newGarmentType, setNewGarmentType] = useState("HOODIE")
  const [newLabel, setNewLabel] = useState("")
  const [newBrand, setNewBrand] = useState("")
  const [newFile, setNewFile] = useState<File | null>(null)
  const [newPreview, setNewPreview] = useState<string | null>(null)
  const [isDragging, setIsDragging] = useState(false)
  const [isUploading, setIsUploading] = useState(false)
  const fileInputRef = useRef<HTMLInputElement>(null)
  // The live object URL, held in a ref as well as in state. A state updater
  // can run twice (StrictMode in development), so creating or revoking a blob
  // URL inside one would leak a URL on every pick; the ref is what makes
  // revoke-then-create a single, ordinary side effect.
  const previewUrlRef = useRef<string | null>(null)

  // Charts this browser has a read in flight for. Kept here rather than on the
  // document because it describes this client's pending request, not the
  // chart's own state — a second tab shouldn't show "READING…" for a call it
  // didn't make.
  const [reading, setReading] = useState<Record<string, boolean>>({})

  // A failure that never reached the server at all — the action records its
  // own errors on the chart row, so this only covers not being able to call it.
  const [callErrors, setCallErrors] = useState<Record<string, string>>({})
  // Which chart the right-hand pane is showing. Nullable and resolved against
  // the live list below rather than corrected in an effect, so deleting the
  // chart you were looking at simply falls through to the newest one instead
  // of leaving a dangling id or triggering a re-render to fix it.
  const [selectedId, setSelectedId] = useState<Id<"sizeCharts"> | null>(null)
  const [showChartList, setShowChartList] = useState(false)
  // Phone only: the stats form lives in a dialog there rather than a column.
  // It is the SAME form either way — one React instance that CSS repositions
  // (.stats-dock in globals.css) — so this flag changes where the panel sits,
  // never whether it exists.
  const [showStats, setShowStats] = useState(false)
  // Mirrors the panel's own draft state up here, so the phone's summary card
  // can say the figures behind it aren't the saved ones yet.
  const [statsDirty, setStatsDirty] = useState(false)
  const statsTriggerRef = useRef<HTMLButtonElement>(null)
  const statsDockRef = useRef<HTMLDivElement>(null)
  const [lightbox, setLightbox] = useState<string | null>(null)
  const [confirmDelete, setConfirmDelete] = useState<Id<"sizeCharts"> | null>(
    null,
  )

  // charts is ordered newest first, so the fallback shows the most recent.
  // Deliberately the most recent of ALL charts, not just the saved ones: a
  // draft you haven't saved yet is still the thing you were working on, and
  // defaulting past it would leave it on screen nowhere and unreachable
  // after a reload.
  const selectedChart =
    (charts ?? []).find((chart) => chart._id === selectedId) ??
    (charts ?? [])[0]

  // The switcher lists saved charts only — a draft isn't part of your
  // collection until you say it is.
  const savedCharts = (charts ?? []).filter((chart) => chart.saved)

  // The phone's collapsed stats card. Lives inside the chart pane, between
  // the chart's name and the recommendation it drives — so it's handed to
  // ChartDetail rather than rendered here, and only falls back to the left
  // column when there is no chart to put it in.
  const statsSummary =
    profile === undefined ? null : (
      <button
        ref={statsTriggerRef}
        onClick={() => setShowStats(true)}
        aria-expanded={showStats}
        className="flex w-full flex-col gap-2 rounded-lg border border-black/20 p-4 text-left transition-colors duration-200 hover:border-black/40 dark:border-white/20 dark:hover:border-white/40"
      >
        <span className="flex items-center justify-between">
          <span className="text-xs tracking-widest">YOUR STATS</span>
          {/* Full strength rather than the 40% of the labels around it: this
              is the card's one action, and on a phone it's the only way into
              the form. */}
          <span className="flex items-center gap-1 text-[10px] tracking-[0.15em]">
            {/* The card shows the saved figures. If the form behind it has
                edits that haven't landed, say so here rather than let the
                summary read as the current truth. */}
            {statsDirty ? "UNSAVED" : "EDIT"}
            <svg
              xmlns="http://www.w3.org/2000/svg"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.5"
              className="h-3.5 w-3.5"
              aria-hidden="true"
            >
              <path strokeLinecap="round" strokeLinejoin="round" d="M9 6l6 6-6 6" />
            </svg>
          </span>
        </span>
        <span className="text-[12px] tracking-[0.08em] text-black/60 dark:text-white/60">
          {describeProfile(profile, imperial)}
        </span>
      </button>
    )

  const setPreviewFrom = useCallback((file: File | null) => {
    if (previewUrlRef.current) {
      URL.revokeObjectURL(previewUrlRef.current)
      previewUrlRef.current = null
    }
    if (!file) {
      setNewPreview(null)
      return
    }
    const url = URL.createObjectURL(file)
    previewUrlRef.current = url
    setNewPreview(url)
  }, [])

  const acceptFile = useCallback(
    (file: File | null | undefined) => {
      if (!file || !file.type.startsWith("image/")) return
      setNewFile(file)
      setPreviewFrom(file)
    },
    [setPreviewFrom],
  )

  const closeAdd = useCallback(() => {
    setShowAdd(false)
    setNewFile(null)
    setPreviewFrom(null)
    setNewLabel("")
    setNewBrand("")
    setIsDragging(false)
  }, [setPreviewFrom])

  // Focus goes back to the card that opened the sheet rather than to the top
  // of the document, so closing it doesn't drop a keyboard or screen-reader
  // user at the header with the whole page to walk again.
  const closeStats = useCallback(() => {
    setShowStats(false)
    statsTriggerRef.current?.focus()
  }, [])

  // Whether the sheet is OPEN is derived, not stored. showStats is the
  // request; above 1024px the form is already on screen in its own column, so
  // there is nothing to open. Reading the breakpoint instead of reacting to it
  // means a window dragged across the line can't leave dialog semantics on the
  // sidebar and can't leave two pieces of state disagreeing — and it can't
  // lose a draft either, because the sheet and the column are one element that
  // never unmounts.
  const isDesktop = useSyncExternalStore(
    subscribeDesktop,
    getIsDesktop,
    // The server can't know, and doesn't need to: showStats starts false, so
    // the sheet is shut on the first paint whichever way this answers.
    () => false,
  )
  const sheetOpen = showStats && !isDesktop

  // Focus moves into the sheet so the next Tab reaches the height field rather
  // than the page sitting behind the scrim.
  useEffect(() => {
    if (!sheetOpen) return
    statsDockRef.current?.focus()
  }, [sheetOpen])

  // Navigating away with the dialog open would otherwise leave the last blob
  // URL alive for the lifetime of the tab.
  useEffect(() => {
    return () => {
      if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current)
    }
  }, [])

  // A size chart is almost always something you just screenshotted, so paste is
  // the primary way in and the file picker is the fallback. Bound only while
  // the dialog is open, so Cmd-V elsewhere on the page stays inert.
  useEffect(() => {
    if (!showAdd) return
    function onPaste(event: ClipboardEvent) {
      const items = event.clipboardData?.items
      if (!items) return
      for (const item of Array.from(items)) {
        if (item.kind === "file" && item.type.startsWith("image/")) {
          acceptFile(item.getAsFile())
          event.preventDefault()
          return
        }
      }
    }
    window.addEventListener("paste", onPaste)
    return () => window.removeEventListener("paste", onPaste)
  }, [showAdd, acceptFile])

  useEffect(() => {
    if (!showAdd && !lightbox && !confirmDelete && !showChartList && !sheetOpen)
      return
    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== "Escape") return
      // Innermost layer first, so one press never closes two things.
      if (confirmDelete) setConfirmDelete(null)
      else if (lightbox) setLightbox(null)
      else if (showAdd) closeAdd()
      else if (showChartList) setShowChartList(false)
      else if (sheetOpen) closeStats()
    }
    document.addEventListener("keydown", onKeyDown)
    return () => document.removeEventListener("keydown", onKeyDown)
  }, [
    showAdd,
    lightbox,
    confirmDelete,
    showChartList,
    sheetOpen,
    closeAdd,
    closeStats,
  ])

  const runRead = useCallback(
    async (id: Id<"sizeCharts">) => {
      setReading((prev) => ({ ...prev, [id]: true }))
      setCallErrors((prev) => {
        const next = { ...prev }
        delete next[id]
        return next
      })
      try {
        await readChart({ id })
      } catch (error) {
        const said = error instanceof ConvexError && typeof error.data === "string" ? error.data : null
        if (!said) console.error("Chart read failed:", error)
        const message = said ?? (error instanceof Error ? error.message : String(error))
        setCallErrors((prev) => ({ ...prev, [id]: message }))
      } finally {
        setReading((prev) => {
          const next = { ...prev }
          delete next[id]
          return next
        })
      }
    },
    [readChart],
  )

  async function handleAddChart(event: React.FormEvent) {
    event.preventDefault()
    if (!newFile) return
    setIsUploading(true)
    try {
      let picture: Blob
      try {
        picture = await withoutCameraData(newFile)
      } catch {
        alert("This browser can't open that picture. Save it as a PNG or JPEG first.")
        return
      }
      const uploadUrl = await generateUploadUrl()
      const result = await fetch(uploadUrl, {
        method: "POST",
        headers: { "Content-Type": picture.type },
        body: picture,
      })
      const { storageId } = await result.json()
      const id = await createChart({
        garmentType: newGarmentType,
        imageId: storageId,
        label: newLabel.trim() || undefined,
        brand: newBrand.trim() || undefined,
      })
      closeAdd()
      // Jump to whatever was just added, rather than leaving the pane on the
      // chart you were looking at before.
      setSelectedId(id)
      // Reading the chart takes a few seconds, so the pane appears first and
      // fills in — the same choice as the closet's add-item flow, which
      // doesn't make you wait on analysis either.
      void runRead(id)
    } finally {
      setIsUploading(false)
    }
  }

  return (
    <main className="flex h-screen flex-col overflow-hidden bg-white text-black dark:bg-neutral-950 dark:text-white">
      {/* Same pinned 72px as the closet and item pages, so the menu button
          doesn't shift when you navigate between them. The title is absolutely
          positioned because the two side groups have different widths and a
          flex-centred title would sit off-centre. */}
      <header className="relative flex h-[60px] items-center justify-between border-b border-black/10 px-5 dark:border-white/10 sm:h-[72px] sm:px-8">
        {/* On a phone, the bar along the bottom (PhoneNav) is the way
            between sections instead, and its + is ADD CHART. This is back
            to PROFILE, whose SETTINGS leads here. */}
        <div className="hidden sm:block">
          <MenuPanel />
        </div>
        <Link href="/profile" data-back aria-label="Back to Profile" className="-ml-2.5 flex h-11 w-11 items-center justify-center sm:hidden">
          <ChevronLeftIcon className="h-6 w-6" />
        </Link>
        <h1 className="pointer-events-none absolute inset-x-0 text-center text-sm tracking-[0.2em] sm:text-xs sm:tracking-widest">
          SIZING HELP
        </h1>
        <div className="hidden sm:block">
          <HeaderActionButton label="ADD CHART" onClick={() => setShowAdd(true)}>
            <PlusIcon />
          </HeaderActionButton>
        </div>
      </header>

      {/* min-h-0 is what lets the two panes scroll independently: without it a
          flex child refuses to shrink below its content, the whole row grows
          past the viewport, and the inner overflow-y-auto never engages. */}
      <div className={`flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto px-5 pt-5 sm:px-8 lg:flex-row lg:gap-10 lg:pt-8 lg:overflow-hidden ${selectedChart ? "max-sm:pt-2.5" : ""} ${clearsPhoneNav}`}>
        {/* The stats form takes a 320px column it can have on a laptop and
            can't on a phone, where it would push the recommendation — the
            thing you opened the page for — below the fold. So a phone gets a
            one-line summary that opens the same form in a dialog. */}
        {/* max-lg:contents: below the laptop layout this section holds
            nothing visible once a chart is open — the summary card moves into
            the chart pane, and the form is either display:none or a fixed
            sheet — but as a flex item it still took a 24px gap, which pushed
            everything on a phone down for no reason. Dissolving it hands its
            children to the column directly: hidden ones take no gap, and the
            summary card, when it shows, is spaced exactly as before. */}
        <section className="w-full shrink-0 max-lg:contents lg:flex lg:w-80 lg:flex-col">
          {profile === undefined ? (
            <div className="rounded-lg border border-black/10 p-5 dark:border-white/10">
              <h2 className="text-xs tracking-widest">YOUR STATS</h2>
              <Skeleton fade className="mt-4 h-3 w-3/4 rounded-full" />
            </div>
          ) : (
            <>
              {/* Only when there's no chart pane to carry it. */}
              {!selectedChart && <div className="lg:hidden">{statsSummary}</div>}

              {/* The only copy of the form. It stays here in the tree and
                  becomes the phone's sheet in CSS, which is what lets it be
                  shared state rather than two forms that drift: there is no
                  second instance to hold stale figures, nothing remounts on a
                  save, and a window crossing the breakpoint can't discard a
                  draft. The key that used to force a re-init went with it. */}
              <div
                ref={statsDockRef}
                tabIndex={-1}
                className={`stats-dock min-h-0 lg:flex lg:flex-col${sheetOpen ? " stats-dock-open" : ""}`}
                role={sheetOpen ? "dialog" : undefined}
                aria-modal={sheetOpen ? true : undefined}
                aria-label={sheetOpen ? "YOUR STATS" : undefined}
              >
                <StatsPanel
                  initialProfile={profile}
                  imperial={imperial}
                  onUnitsChange={setUnitsOverride}
                  onSaved={closeStats}
                  onDirtyChange={setStatsDirty}
                />
              </div>
            </>
          )}
        </section>

        {/* One chart at a time, filling the column. Stacked cards meant the
            chart you cared about was wherever you had last scrolled to, and
            every one of them was cramped into a third of the width it needed.
            The switcher under the add button is how you move between them. */}
        <section className="flex min-w-0 flex-1 flex-col">
          {/* Until they're here: a chart, quietly, as it will be. */}
          {charts === undefined && (
            <SkeletonPage label="Loading your size charts" className="flex flex-col gap-6">
              <div className="flex items-center gap-4">
                <Skeleton className="h-[74px] w-[88px] shrink-0 rounded-lg sm:h-24 sm:w-24" />
                <div className="flex min-w-0 flex-1 flex-col gap-3">
                  <Skeleton className="h-4 w-3/4 rounded-md" />
                  <Skeleton className="h-2.5 w-1/2 rounded-full" />
                </div>
              </div>
              <Skeleton className="h-28 w-full rounded-lg" />
              <Skeleton className="h-10 w-20 rounded-md" />
              <div className="grid grid-cols-2 gap-6">
                <Skeleton className="h-16 w-full rounded-md" />
                <Skeleton className="h-16 w-full rounded-md" />
              </div>
            </SkeletonPage>
          )}

          {charts !== undefined && charts.length === 0 && (
            <button
              onClick={() => setShowAdd(true)}
              className="animate-fade-in flex flex-1 flex-col items-center justify-center gap-3 rounded-lg border border-dashed border-black/15 px-8 py-20 text-center transition-colors duration-200 hover:border-black/30 dark:border-white/15 dark:hover:border-white/30"
            >
              <span className="text-xs tracking-widest">ADD A SIZE CHART</span>
              <span className="sentence max-w-sm text-black/55 dark:text-white/55">
                Screenshot the size table from a product page and paste it in.
                It gets read into numbers, then compared against your stats to
                work out which size to buy.
              </span>
            </button>
          )}

          {selectedChart && (
            <ChartDetail
              key={selectedChart._id}
              chart={selectedChart}
              imperial={imperial}
              isReading={!!reading[selectedChart._id]}
              callError={callErrors[selectedChart._id]}
              onSave={() => saveChart({ id: selectedChart._id })}
              onDelete={() => setConfirmDelete(selectedChart._id)}
              onOpenImage={() =>
                selectedChart.imageUrl && setLightbox(selectedChart.imageUrl)
              }
              onGarmentType={(value) =>
                updateChart({ id: selectedChart._id, garmentType: value })
              }
              onBasis={(value) =>
                updateChart({ id: selectedChart._id, measurementBasis: value })
              }
              statsSummary={statsSummary}
              switcher={
                // Worth showing only when it would offer something other than
                // what's already on screen: one saved chart that you're
                // already looking at is a menu with nothing in it.
                savedCharts.some((chart) => chart._id !== selectedChart._id) ? (
                  <ChartSwitcher
                    charts={savedCharts}
                    selectedId={selectedChart._id}
                    open={showChartList}
                    onToggle={() => setShowChartList((prev) => !prev)}
                    onSelect={(id) => {
                      setSelectedId(id)
                      setShowChartList(false)
                    }}
                  />
                ) : undefined
              }
            />
          )}
        </section>
      </div>

      {/* ---------------- add chart dialog ----------------
          Clicking the backdrop closes it; the stopPropagation on the form is
          what keeps a click inside the dialog from bubbling out to that
          handler and dismissing the thing you're typing into. Same pair as
          the closet's ADD ITEM modal. */}
      {showAdd && (
        <div
          onClick={closeAdd}
          className="animate-fade-in fixed inset-0 z-50 flex items-center justify-center bg-black/20 px-4 py-[max(1rem,env(safe-area-inset-top,0px))]"
        >
          {/* Its × stays at the top and its two buttons at the bottom, as what's
              between them scrolls on a short screen. */}
          <form
            onSubmit={handleAddChart}
            onClick={(event) => event.stopPropagation()}
            className="animate-pop-in flex max-h-full w-full max-w-md flex-col overflow-hidden rounded-lg bg-white shadow-lg dark:bg-neutral-900"
          >
            <div className="flex shrink-0 items-center justify-between px-6 pt-6 pb-3">
              <h2 className="text-xs tracking-widest">ADD SIZE CHART</h2>
              <button
                type="button"
                onClick={closeAdd}
                aria-label="Close"
                className="text-2xl leading-none text-black/50 hover:text-black dark:text-white/50 dark:hover:text-white"
              >
                ×
              </button>
            </div>

            <div ref={fadeWhenMoreBelow} className="fade-more no-scrollbar min-h-0 overflow-y-auto overscroll-contain px-6 pt-1 pb-2">
            <div className="flex flex-col gap-4">
            <div
              onDragOver={(e) => {
                e.preventDefault()
                setIsDragging(true)
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={(e) => {
                e.preventDefault()
                setIsDragging(false)
                acceptFile(e.dataTransfer.files?.[0])
              }}
              onClick={() => fileInputRef.current?.click()}
              className={`flex cursor-pointer flex-col items-center justify-center gap-2 rounded-md border border-dashed px-4 py-8 text-center transition-colors duration-200 ${
                isDragging
                  ? "border-black/40 dark:border-white/40"
                  : "border-black/15 hover:border-black/30 dark:border-white/15 dark:hover:border-white/30"
              }`}
            >
              {newPreview ? (
                <>
                  <img
                    src={newPreview}
                    alt="Size chart preview"
                    className="max-h-40 w-auto rounded"
                  />
                  <span className="text-[10px] tracking-widest text-black/40 dark:text-white/40">
                    CLICK TO REPLACE
                  </span>
                </>
              ) : (
                <>
                  <span className="text-[11px] tracking-widest">
                    PASTE, DROP OR CLICK
                  </span>
                  <span className="sentence text-black/55 dark:text-white/55">
                    A screenshot or photo of the size table
                  </span>
                </>
              )}
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => acceptFile(e.target.files?.[0])}
              />
            </div>

            <label className={FIELD_CLASS}>
              GARMENT
              <select
                value={newGarmentType}
                onChange={(e) => setNewGarmentType(e.target.value)}
                className={INPUT_CLASS}
              >
                {GARMENT_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
              <HelpNote id="garment">
                Decides how much room the piece is expected to have — a hoodie
                is cut far wider than a shirt at the same chest.
              </HelpNote>
            </label>

            <div className="flex gap-2">
              <label className={`flex-1 ${FIELD_CLASS}`}>
                BRAND (OPTIONAL)
                <input
                  value={newBrand}
                  onChange={(e) => setNewBrand(e.target.value)}
                  placeholder="uniqlo"
                  className={INPUT_CLASS}
                />
              </label>
              <label className={`flex-1 ${FIELD_CLASS}`}>
                NAME (OPTIONAL)
                <input
                  value={newLabel}
                  onChange={(e) => setNewLabel(e.target.value)}
                  placeholder="sweat full-zip"
                  className={INPUT_CLASS}
                />
              </label>
            </div>

            </div>
            </div>

            <div className="flex shrink-0 gap-2 px-6 pt-2 pb-6">
              <button
                type="submit"
                disabled={!newFile || isUploading}
                className="flex-1 rounded-md bg-black py-2 text-[10px] tracking-widest text-white disabled:opacity-40 dark:bg-neutral-200 dark:text-black"
              >
                {isUploading ? "UPLOADING..." : "ADD CHART"}
              </button>
              <button
                type="button"
                onClick={closeAdd}
                className="flex-1 rounded-md border border-black/10 py-2 text-[10px] tracking-widest dark:border-white/10"
              >
                CANCEL
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ---------------- stats, on a phone ---------------- */}
      {/* Only the scrim is here. The form itself never leaves its place in the
          tree above — it becomes the sheet in CSS — so opening this doesn't
          rebuild it, and tapping outside can't take an unsaved draft with it.
          Below the sheet's z-50, above the page. */}
      {sheetOpen && (
        <div
          onClick={closeStats}
          className="animate-fade-in fixed inset-0 z-40 bg-black/30 lg:hidden"
        />
      )}

      {/* ---------------- delete confirmation ---------------- */}
      {confirmDelete && (
        <div
          onClick={() => setConfirmDelete(null)}
          className="animate-fade-in fixed inset-0 z-50 flex items-center justify-center bg-black/20 px-4"
        >
          <div
            onClick={(event) => event.stopPropagation()}
            className="animate-pop-in flex w-full max-w-xs flex-col gap-4 rounded-lg bg-white p-6 shadow-lg dark:bg-neutral-900"
          >
            <h2 className="text-xs tracking-widest">DELETE CHART</h2>
            <p className="sentence text-black/60 dark:text-white/60">
              This removes the chart and its image. It can&apos;t be undone.
            </p>
            <div className="flex gap-2">
              <button
                onClick={async () => {
                  const id = confirmDelete
                  setConfirmDelete(null)
                  await deleteChart({ id })
                }}
                className="flex-1 rounded-md bg-black py-2 text-[10px] tracking-widest text-white dark:bg-neutral-200 dark:text-black"
              >
                DELETE
              </button>
              <button
                onClick={() => setConfirmDelete(null)}
                className="flex-1 rounded-md border border-black/10 py-2 text-[10px] tracking-widest dark:border-white/10"
              >
                CANCEL
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ---------------- full-size chart image ---------------- */}
      {lightbox && (
        <button
          onClick={() => setLightbox(null)}
          aria-label="Close image"
          className="animate-fade-in fixed inset-0 z-50 flex cursor-zoom-out items-center justify-center bg-black/70 p-8"
        >
          <img
            src={lightbox}
            alt="Size chart"
            className="max-h-full max-w-full rounded"
          />
        </button>
      )}
      {/* This page's small tutorial (components/Tips.tsx). */}
      {/* SIZING HELP is opened from SETTINGS on a phone, which is on PROFILE,
          so that's lit; its + is ADD CHART, in place of the header's. */}
      <PhoneNav current="profile" add={{ label: "ADD CHART", onClick: () => setShowAdd(true) }} />

      <Tips page="sizing" />
    </main>
  )
}

// ---------------------------------------------------------------------------
// Your stats
// ---------------------------------------------------------------------------
