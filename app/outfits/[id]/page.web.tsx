"use client"

import { useEffect, useMemo, useRef, useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { useDeviceMutation, useDeviceQuery } from "@/contexts/device"
import { WhereItGoes } from "@/components/WhereItGoes"
import { AiOffNote, useAiOff, useAskForAi } from "@/components/AiPermission"
import { useToday, wornWhen } from "../wear"
import { api } from "@/convex/_generated/api"
import { Id } from "@/convex/_generated/dataModel"
import { Tips } from "@/components/Tips"
import { TagPicker } from "../TagPicker"
import { MOST_TAGS } from "@/convex/outfitTags"
import { label, LoadingBar, PieceRow, ratingText, ScoreCards, type Tab, TabBody, Tabs, Vibe, Viewer, WhenFor } from "../OutfitParts"
import {
  AddIcon,
  CheckIcon,
  ChevronLeftIcon,
  CloseIcon,
  CopyIcon,
  HeartIcon,
  PencilIcon,
  ShareIcon,
  TrashIcon,
} from "@/components/icons"
import { ShareDialog } from "../ShareDialog"
import { useOutfitPictures } from "../../smallPhotos"
import { Skeleton, SkeletonPage } from "@/components/Skeleton"
import { pageOf, useWhich } from "../../address"

// An outfit's page. On a wide screen: the picture (its pieces laid out flat,
// components/FlatLay.tsx) and its pieces on the left, and on the right its name, tags, when it's for, its pieces and
// the vibe it gives off, then its rating. On a phone: one column, the picture
// on top, the rating with OVERVIEW / SUGGESTIONS / WHEN TO WEAR below, and
// WORE IT TODAY held at the bottom. SHARE makes a link that shows it to
// anyone (app/outfits/ShareDialog.tsx), the pencil changes its pieces in the
// builder, the copy saves them as a new outfit, the bin deletes it.





const iconButton =
  "flex h-10 w-10 items-center justify-center rounded-full text-black/70 transition-colors hover:bg-black/5 hover:text-black dark:text-white/80 dark:hover:bg-white/10 dark:hover:text-white"

export default function OutfitDetailPage() {
  const router = useRouter()
  const id = useWhich("id") as Id<"outfits">
  const outfit = useDeviceQuery(api.outfits.getOutfit, { id })
  useOutfitPictures(useMemo(() => (outfit ? [outfit] : undefined), [outfit]))
  // The rating runs on the server by itself, as soon as an outfit's saved or
  // its pieces are changed; this asks for it when it's otherwise due (a piece
  // of it has left the closet, say: `due`, convex/outfits.ts), or again when
  // it didn't work out. While it's under way the outfit says so (analyzing),
  // so the page shows it however it was started, and after a reload too.
  const requestAnalysis = useDeviceMutation(api.outfits.requestAnalysis)
  const askForAi = useAskForAi()
  // With AI off, its rating isn't shown, or asked for; the rest of what AI
  // said of it while it was on stays.
  const aiOff = useAiOff()
  const toggleFavorite = useDeviceMutation(api.outfits.toggleFavorite)
  const setWornToday = useDeviceMutation(api.outfits.setWornToday)
  const setTags = useDeviceMutation(api.outfits.setTags)
  const deleteOutfit = useDeviceMutation(api.outfits.deleteOutfit)
  const today = useToday()
  const [settingWorn, setSettingWorn] = useState(false)
  const [askedToAnalyze, setAskedToAnalyze] = useState(false)
  const [phoneTab, setPhoneTab] = useState<Tab>("overview")
  const [wideTab, setWideTab] = useState<Tab>("suggestions")
  const [confirmingDelete, setConfirmingDelete] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [sharing, setSharing] = useState(false)

  // ESC leaves the page, same destination as the × button, unless it's
  // closing something on it first (a dialog, a tag being typed).
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key !== "Escape" || e.defaultPrevented) return
      if (confirmingDelete) {
        setConfirmingDelete(false)
        return
      }
      if (sharing) {
        setSharing(false)
        return
      }
      router.push("/outfits")
    }
    document.addEventListener("keydown", handleKeyDown)
    return () => document.removeEventListener("keydown", handleKeyDown)
  }, [router, confirmingDelete, sharing])

  async function handleAnalyze() {
    if (!(await askForAi("pressed").catch(() => false))) return
    setAskedToAnalyze(true)
    try {
      await requestAnalysis({ id })
    } catch (err) {
      console.error(err)
    } finally {
      setAskedToAnalyze(false)
    }
  }

  // Once a visit, whatever comes of it.
  const asked = useRef(false)
  const due = outfit?.due === true
  useEffect(() => {
    if (!due || asked.current) return
    asked.current = true
    requestAnalysis({ id }).catch((error) => console.error(error))
  }, [due, id, requestAnalysis])

  async function handleWorn() {
    if (!outfit) return
    setSettingWorn(true)
    try {
      await setWornToday({ id, today, worn: !(outfit.lastWornAt !== undefined && outfit.lastWornAt >= today) })
    } catch (err) {
      console.error(err)
    } finally {
      setSettingWorn(false)
    }
  }

  async function handleDelete() {
    setDeleting(true)
    try {
      await deleteOutfit({ id })
      router.push("/outfits")
    } catch (err) {
      console.error(err)
      setDeleting(false)
    }
  }

  if (outfit === null) {
    return (
      <main className="min-h-screen bg-white text-black dark:bg-neutral-950 dark:text-white">
        <p className="sentence p-8 text-black/55 dark:text-white/50">Outfit not found.</p>
      </main>
    )
  }

  // Until it's here: the page as it will be, quietly. Its picture and the
  // pieces under it, then its name, what it is, its tags and when it's for.
  if (outfit === undefined || aiOff === undefined) {
    return (
      <main className="relative flex h-dvh flex-col overflow-hidden bg-white text-black dark:bg-neutral-950 dark:text-white">
        <header className="flex shrink-0 items-center justify-between px-3 py-2 lg:border-b lg:border-black/10 lg:px-6 lg:py-3 dark:lg:border-white/10">
          <Link href="/outfits" data-back aria-label="Back to outfits" className={iconButton}>
            <ChevronLeftIcon className="h-6 w-6 lg:hidden" />
            <CloseIcon className="hidden h-6 w-6 lg:block" />
          </Link>
        </header>
        <SkeletonPage label="Loading the outfit" className="flex flex-1 flex-col overflow-hidden lg:flex-row">
          <div className="flex shrink-0 flex-col items-center gap-4 px-5 pb-6 lg:w-[44%] lg:justify-center lg:border-r lg:border-black/10 lg:px-10 lg:py-8 dark:lg:border-white/10">
            <Skeleton className="aspect-[4/5] w-full rounded-2xl lg:h-[min(62vh,640px)] lg:w-auto lg:max-w-full" />
            <div className="flex gap-2.5">
              {[0, 1, 2, 3].map((i) => (
                <Skeleton key={i} className="h-14 w-14 rounded-xl lg:h-[72px] lg:w-[72px]" />
              ))}
            </div>
          </div>
          <div className="flex flex-col gap-4 px-5 lg:flex-1 lg:px-14 lg:pt-10">
            <Skeleton className="h-2.5 w-16 rounded-full" />
            <Skeleton className="h-7 w-2/3 max-w-[420px] rounded-md lg:h-10" />
            <Skeleton className="h-3 w-1/2 max-w-[320px] rounded-full" />
            <div className="flex gap-2">
              <Skeleton className="h-9 w-24 rounded-full" />
              <Skeleton className="h-9 w-24 rounded-full" />
            </div>
            <div className="mt-4 hidden max-w-[900px] grid-cols-3 gap-6 border-y border-black/10 py-5 lg:grid dark:border-white/10">
              {[0, 1, 2].map((i) => (
                <div key={i} className="flex flex-col gap-2.5">
                  <Skeleton className="h-2 w-16 rounded-full" />
                  <Skeleton className="h-3 w-28 rounded-full" />
                </div>
              ))}
            </div>
          </div>
        </SkeletonPage>
      </main>
    )
  }

  const analyzing = askedToAnalyze || outfit.analyzing || (outfit.due && !outfit.analysisError)
  // While it's being rated, everything the rating gives is as it is for an
  // outfit that's never had one: on its way, whatever it said before. But for
  // tags you've picked yourself, which stay.
  const rated = analyzing
    ? {
        ...outfit,
        name: undefined,
        description: undefined,
        kind: undefined,
        rating: undefined,
        scores: undefined,
        analyzedAt: undefined,
        seasons: undefined,
        occasions: undefined,
        styles: undefined,
        vibe: undefined,
        vibes: undefined,
        tags: outfit.tagsEdited ? outfit.tags : [],
      }
    : outfit
  const wornToday = today > 0 && outfit.lastWornAt !== undefined && outfit.lastWornAt >= today
  const title = outfit.name ?? outfit.pieces.map((piece) => piece.code).join(" · ")
  const wornLine =
    outfit.lastWornAt !== undefined && today > 0
      ? `${(outfit.timesWorn ?? 0) === 1 ? "WORN ONCE" : `WORN ${outfit.timesWorn ?? 0} TIMES`}${
          wornToday ? "" : ` · LAST ${wornWhen(outfit.lastWornAt, today)}`
        }`
      : null

  const wornButton = (wide: boolean) => (
    // WORE IT TODAY: RECENTLY WORN on the outfits page, and a wear for each
    // piece. Pressed again the same day, it takes it back.
    <button
      type="button"
      onClick={handleWorn}
      disabled={today === 0 || settingWorn}
      aria-pressed={wornToday}
      className={`flex items-center justify-center gap-3 tracking-[0.2em] transition-colors disabled:opacity-50 ${
        wide
          ? `h-10 rounded-full border px-5 text-[11px] ${
              wornToday
                ? "border-black bg-black text-white dark:border-white dark:bg-white dark:text-black"
                : "border-black/20 hover:border-black/50 dark:border-white/25 dark:hover:border-white/60"
            }`
          : `h-14 w-full rounded-xl text-[13px] ${
              wornToday ? "bg-black text-white dark:bg-white dark:text-black" : "bg-black text-white dark:bg-neutral-100 dark:text-black"
            }`
      }`}
    >
      <CheckIcon className={wide ? "h-4 w-4" : "h-5 w-5"} />
      {wornToday ? "WORN TODAY" : "WORE IT TODAY"}
    </button>
  )

  return (
    <main className="relative flex h-dvh flex-col overflow-hidden bg-white text-black dark:bg-neutral-950 dark:text-white">
      <header className="flex shrink-0 items-center justify-between px-3 py-2 lg:border-b lg:border-black/10 lg:px-6 lg:py-3 dark:lg:border-white/10">
        <Link href="/outfits" data-back aria-label="Back to outfits" className={iconButton}>
          <ChevronLeftIcon className="h-6 w-6 lg:hidden" />
          <CloseIcon className="hidden h-6 w-6 lg:block" />
        </Link>
        <div className="flex items-center gap-1 lg:gap-3">
          <button
            type="button"
            onClick={() => setSharing(true)}
            aria-label={outfit.shareToken ? "Shared: see its link" : "Share outfit"}
            title={outfit.shareToken ? "Shared: anyone with its link can see it" : "Share a link to it"}
            className={`${iconButton} relative`}
          >
            <ShareIcon className="h-[22px] w-[22px]" />
            {outfit.shareToken && <span aria-hidden className="absolute top-2 right-2 h-1.5 w-1.5 rounded-full bg-black dark:bg-white" />}
          </button>
          <Link href={`/outfits/new?edit=${id}`} aria-label="Edit outfit" title="Change its pieces" className={iconButton}>
            <PencilIcon className="h-[22px] w-[22px]" />
          </Link>
          <Link href={`/outfits/new?copy=${id}`} aria-label="Copy outfit" title="Make a new outfit from it" className={iconButton}>
            <CopyIcon className="h-[22px] w-[22px]" />
          </Link>
          <button type="button" onClick={() => setConfirmingDelete(true)} aria-label="Delete outfit" className={iconButton}>
            <TrashIcon className="h-[22px] w-[22px]" />
          </button>
        </div>
      </header>

      {/* One column that scrolls on a phone; two that scroll apart on a wide
          screen. */}
      <div className="no-scrollbar flex flex-1 flex-col overflow-y-auto lg:flex-row lg:overflow-hidden">
        <section className="flex shrink-0 flex-col items-center px-5 pb-6 lg:no-scrollbar lg:w-[44%] lg:justify-center lg:overflow-y-auto lg:border-r lg:border-black/10 lg:px-10 lg:py-8 dark:lg:border-white/10">
          <Viewer outfit={outfit} title={title} from={pageOf("outfit", id)} />
        </section>

        <section className="flex flex-col gap-7 px-5 pb-32 lg:no-scrollbar lg:flex-1 lg:overflow-y-auto lg:px-14 lg:pt-10 lg:pb-14">
          {/* Name, what it is, and its tags. Raised over what follows, WORE IT
              TODAY too, only while the list the + on its tags opens is open
              (TagPicker), which hangs down over it: raised all the time, it
              took the presses meant for the button. */}
          <div className="animate-fade-in-up relative flex flex-col gap-3 has-[[data-tag-picker]]:z-20 lg:max-w-[900px]">
            <p className={label}>OUTFIT</p>
            <div className="flex items-start justify-between gap-4">
              {/* Until its analysis names it, a bar where the name will be
                  (with no name it's its pieces' codes). */}
              <h1 className="min-w-0 flex-1 text-[21px] leading-snug tracking-[0.08em] lg:text-[32px] lg:font-light">
                {analyzing ? (
                  <LoadingBar label="Naming it" className="mt-1 h-[24px] w-[min(100%,320px)] lg:mt-1.5 lg:h-[34px] lg:w-[min(100%,480px)]" />
                ) : (
                  title
                )}
              </h1>
              {/* The heart: FAVORITES on the outfits page, as on its card. */}
              <button
                type="button"
                onClick={() => toggleFavorite({ id }).catch((error) => console.error(error))}
                aria-label={outfit.favorite ? "Remove from favorites" : "Add to favorites"}
                aria-pressed={outfit.favorite === true}
                className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-black/15 transition-colors hover:border-black/40 dark:border-white/15 dark:hover:border-white/40"
              >
                <HeartIcon filled={outfit.favorite === true} className="h-5 w-5" />
              </button>
            </div>
            {rated.description ? (
              <p className="as-typed max-w-[720px] text-[15px] leading-relaxed text-black/60 dark:text-white/60">{rated.description}</p>
            ) : (
              analyzing && (
                <div className="flex flex-col gap-2">
                  <LoadingBar className="h-[14px] w-[min(100%,560px)]" />
                  <LoadingBar className="h-[14px] w-[min(70%,380px)]" label="" />
                </div>
              )
            )}
            <Tags tags={rated.tags ?? []} onChange={(tags) => setTags({ id, tags }).catch((error) => console.error(error))} />
            {wornLine && <p className="text-[10px] tracking-[0.2em] text-black/45 lg:hidden dark:text-white/45">{wornLine}</p>}
            <div className="mt-2 hidden flex-wrap items-center gap-x-4 gap-y-2 lg:flex">
              {wornButton(true)}
              {wornLine && <p className="text-[10px] tracking-[0.2em] text-black/45 dark:text-white/45">{wornLine}</p>}
            </div>
          </div>

          {/* SEASON, OCCASION and STYLE, across. On a phone they're under
              WHEN TO WEAR instead. */}
          <div className="hidden lg:block lg:max-w-[900px]">
            <WhenFor outfit={rated} analyzing={analyzing} />
          </div>

          {/* Its pieces, and the vibe it gives off. */}
          <div className="hidden gap-10 lg:grid lg:max-w-[900px] lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
            <div className="flex flex-col gap-3">
              <h2 className="text-[13px] tracking-[0.15em]">PIECES ({outfit.pieces.length})</h2>
              <ul className="flex flex-col">
                {outfit.pieces.map((piece) => (
                  <PieceRow key={piece._id} piece={piece} asTyped from={pageOf("outfit", id)} />
                ))}
              </ul>
            </div>
            <div className="flex flex-col gap-8 border-l border-black/10 pl-10 dark:border-white/10">
              <Vibe outfit={rated} wide />
            </div>
          </div>

          {/* The rating: the overall, the three it's the average of, and the
              rest of what it found, by tab. */}
          <div className="flex flex-col gap-5 border-t border-black/10 pt-7 lg:max-w-[900px] dark:border-white/10">
            <div className="flex items-baseline justify-between gap-4">
              <h2 className="text-[13px] tracking-[0.15em] text-black/70 dark:text-white/70">OUTFIT ANALYSIS</h2>
              {rated.kind && <span className="text-[11px] tracking-[0.2em] text-black/50 uppercase dark:text-white/50">{rated.kind}</span>}
            </div>
            {aiOff ? (
              <AiOffNote>Ratings use AI, which is off for this closet.</AiOffNote>
            ) : rated.rating !== undefined ? (
              <p className="flex items-baseline gap-2">
                <span className="text-[44px] leading-none font-light">{ratingText(rated.rating)}</span>
                <span className="text-[17px] text-black/50 dark:text-white/50">/ 10</span>
              </p>
            ) : (
              analyzing ? (
                <LoadingBar className="h-[44px] w-[132px]" label="Rating it" />
              ) : (
                <p className="sentence text-black/55 dark:text-white/50">Not analyzed yet.</p>
              )
            )}
            {!aiOff && rated.scores && <ScoreCards scores={rated.scores} />}

            {rated.analyzedAt ? (
              <>
                {/* A phone has the vibe and the pieces here; a wide
                    screen has them above, so its tabs are what's left. */}
                <div className="lg:hidden">
                  <Tabs
                    tabs={[
                      { key: "overview", label: "OVERVIEW" },
                      { key: "suggestions", label: "SUGGESTIONS" },
                      { key: "whenToWear", label: "WHEN TO WEAR" },
                    ]}
                    active={phoneTab}
                    onChange={setPhoneTab}
                  />
                  <TabBody tab={phoneTab} outfit={rated} analyzing={analyzing} from={pageOf("outfit", id)} />
                </div>
                <div className="hidden lg:block">
                  <Tabs
                    tabs={[
                      { key: "suggestions", label: "SUGGESTIONS" },
                      { key: "whenToWear", label: "WHEN TO WEAR" },
                    ]}
                    active={wideTab}
                    onChange={setWideTab}
                  />
                  <TabBody tab={wideTab} outfit={rated} analyzing={analyzing} />
                </div>
                {/* What it says is from before its pieces changed: the
                    rating since didn't work out. */}
                {outfit.analysisError && !aiOff && (
                  <button
                    type="button"
                    onClick={handleAnalyze}
                    className="self-start rounded-lg bg-black px-4 py-2 text-xs tracking-widest text-white dark:bg-neutral-200 dark:text-black"
                  >
                    TRY AGAIN
                  </button>
                )}
              </>
            ) : aiOff ? null : (
              // Saving an outfit rates it straight away, so this mostly says
              // that's under way; it's a button for when that didn't work out.
              // While it's under way, a bar in its place.
              analyzing ? (
                <LoadingBar className="h-8 w-[150px] rounded-lg" />
              ) : (
                <button
                  type="button"
                  onClick={handleAnalyze}
                  className="self-start rounded-lg bg-black px-4 py-2 text-xs tracking-widest text-white dark:bg-neutral-200 dark:text-black"
                >
                  {outfit.analysisError ? "TRY AGAIN" : "ANALYZE OUTFIT"}
                </button>
              )
            )}
            {/* Why the last rating didn't happen: no API key, no credit, a
                reply that never checked out. */}
            {outfit.analysisError && !analyzing && !aiOff && (
              <p role="alert" className="sentence text-black/60 dark:text-white/60">
                {outfit.analysisError}
              </p>
            )}
          </div>
        </section>
      </div>

      {/* WORE IT TODAY, kept in reach at the bottom of a phone, over
          everything that scrolls under it. */}
      <div className="pointer-events-none absolute inset-x-0 bottom-0 z-10 bg-gradient-to-t from-white via-white/90 to-transparent px-5 pt-8 pb-[max(1rem,env(safe-area-inset-bottom))] lg:hidden dark:from-neutral-950 dark:via-neutral-950/90">
        <div className="pointer-events-auto">{wornButton(false)}</div>
      </div>

      {confirmingDelete && (
        <div className="animate-fade-in fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div
            role="alertdialog"
            aria-modal="true"
            aria-label="DELETE OUTFIT"
            className="flex w-[360px] max-w-full flex-col gap-4 rounded-2xl border border-black/5 bg-white p-6 shadow-lg dark:border-white/10 dark:bg-neutral-900"
          >
            <h2 className="text-xs tracking-widest">DELETE OUTFIT</h2>
            <p className="sentence text-black/60 dark:text-white/60">
              Delete {title}? Its pieces stay in your closet. <WhereItGoes example={outfit.example} />
            </p>
            <div className="flex gap-3">
              <button
                type="button"
                autoFocus
                onClick={handleDelete}
                disabled={deleting}
                className="flex-1 rounded-lg bg-black py-2 text-xs tracking-widest text-white disabled:opacity-50 dark:bg-neutral-200 dark:text-black"
              >
                {deleting ? "DELETING..." : "DELETE"}
              </button>
              <button
                type="button"
                onClick={() => setConfirmingDelete(false)}
                className="flex-1 rounded-lg border border-black/10 py-2 text-xs tracking-widest dark:border-white/10"
              >
                CANCEL
              </button>
            </div>
          </div>
        </div>
      )}

      {sharing && <ShareDialog id={id} title={title} token={outfit.shareToken} onClose={() => setSharing(false)} />}

      {/* This page's small tutorial (components/Tips.tsx). */}
      <Tips page="outfit" />
    </main>
  )
}

// The outfit's tags. + opens the list to search, with OTHER for a tag of
// your own (TagPicker); a tag pressed shows its ×, and pressed again comes
// off (on a wide screen the × shows on hover too).
function Tags({ tags, onChange }: { tags: string[]; onChange: (tags: string[]) => void }) {
  const [picked, setPicked] = useState<string | null>(null)
  const [adding, setAdding] = useState(false)
  const chip =
    "flex h-9 items-center gap-1.5 rounded-full border border-black/20 px-4 text-[11px] tracking-[0.15em] uppercase transition-colors dark:border-white/25"

  return (
    <div className="relative flex flex-wrap items-center gap-2">
      {tags.map((tag) => (
        <button
          key={tag}
          type="button"
          onClick={() => {
            if (picked === tag) {
              onChange(tags.filter((other) => other !== tag))
              setPicked(null)
            } else setPicked(tag)
          }}
          onBlur={() => setPicked((current) => (current === tag ? null : current))}
          aria-label={picked === tag ? `Remove ${tag}` : tag}
          className={`group ${chip} ${picked === tag ? "border-black/60 dark:border-white/70" : "hover:border-black/45 dark:hover:border-white/50"}`}
        >
          {tag}
          <CloseIcon className={`h-3 w-3 ${picked === tag ? "block" : "hidden lg:group-hover:block"}`} />
        </button>
      ))}
      {tags.length < MOST_TAGS && (
        <button
          type="button"
          onClick={() => setAdding((open) => !open)}
          aria-label="Add a tag"
          aria-expanded={adding}
          data-tag-picker-toggle
          className={`flex h-9 w-9 items-center justify-center rounded-full border transition-colors ${
            adding
              ? "border-black/60 dark:border-white/70"
              : "border-black/20 hover:border-black/45 dark:border-white/25 dark:hover:border-white/50"
          }`}
        >
          <AddIcon className="h-4 w-4" />
        </button>
      )}
      {adding && (
        <TagPicker
          tags={tags}
          onAdd={(tag) => {
            onChange([...tags, tag.toLowerCase()])
            setAdding(false)
          }}
          onClose={() => setAdding(false)}
        />
      )}
    </div>
  )
}
