"use client"

import { useEffect, useMemo, useRef, useState } from "react"
import { ChevronLeftIcon } from "@/components/icons"
import { Skeleton } from "@/components/Skeleton"
import Link from "next/link"
import { ConvexError } from "convex/values"
import { api } from "@/convex/_generated/api"
import { OUTFIT_OCCASIONS } from "@/convex/outfitTags"
import { MenuPanel } from "@/components/MenuPanel"
import { openedFrom } from "@/components/AnalyticsButton"
import { clearsPhoneNav, PhoneNav } from "@/components/PhoneNav"
import { Tips } from "@/components/Tips"
import { useDeviceMutation, useDeviceQuery, useDeviceResult } from "@/contexts/device"
import { AiOffNote, useAiAction, useAiOff } from "@/components/AiPermission"
import { storedSetting } from "@/contexts/storedSetting"
import { HelpNote } from "@/components/HelpNote"
import { categories, categoryDisplayName } from "../closetCatalog"
import { LoadingBar } from "../outfits/OutfitParts"
import { useToday } from "../outfits/wear"
import { Badge, Bar, Card, CardAction, cardTitle, CountUp, counted, CriterionRow, muted, PriceRow, riseIn, scoreText, Stat } from "./parts"
import { PricesDialog } from "./PricesDialog"
import { byCategory, dayAt, periodStart, utilizationOf } from "./utilization"
import { UtilizationCard } from "./UtilizationCard"
import { UtilizationSheet } from "./UtilizationSheet"
import { balanceOf, basisOf, breakdown, byPrice, CRITERIA, priceByCategory, moneyText, purchaseCost, rateWardrobe, type CriterionKey } from "./wardrobeRating"
import { MostWornCard, TABS, UnderutilizedCard, type WornTab } from "./WornCards"

// ANALYTICS: the closet in numbers. How much of it's been worn in the last 60
// days (./utilization.ts), and by category; what it's rated, and what it
// cost; what's worn most, and what isn't; and what it's made of. Everything
// but RATE MY WARDROBE is worked out here, from the closet and its calendar as
// they are; that asks AI for the parts that take taste
// (./wardrobeRating.ts, convex/rateWardrobe.ts), and is kept until it's asked
// again.
//
// On a phone it's one card under another, in the order they matter. A wide
// screen has the same order, down one column and then the other.
//
// With AI off, the ratings that come from what it read are put away, and
// BALANCE, counted from the categories, is what's left of them. It's without
// I DRESS FOR then too: what an outfit's for is AI's to say.

// I DRESS FOR: the occasions the saved outfits should cover (BALANCE), kept
// in this browser, comma-separated.
const useDressFor = storedSetting<string>("dressFor", "", (stored) => stored ?? "")

// How many of the priced pieces PRICES shows until SHOW ALL.
const PRICES_SHOWN = 5

// When each card rises in, in ms from the page opening.
const ENTER = { numbers: 0, categories: 70, mostWorn: 140, under: 210, breakdown: 260, spend: 310, rating: 360, dressFor: 410, prices: 460 }

// The criteria AI has a say in, which shimmer while it's rating.
const AI_PARTS: CriterionKey[] = ["cohesion", "quality", "individuality"]

// A row of WARDROBE BREAKDOWN and PRICE BY CATEGORY.
const tableRow = "min-h-9 border-b border-black/10 last:border-b-0 dark:border-white/10"

const pillOn = "border-black bg-black text-white dark:border-neutral-200 dark:bg-neutral-200 dark:text-black"
const pillOff = "border-black/10 text-black/50 hover:text-black dark:border-white/10 dark:text-white/50 dark:hover:text-white"

export default function AnalyticsPage() {
  const items = useDeviceQuery(api.items.getAllItems)
  const overview = useDeviceQuery(api.wardrobeReview.overview)
  const rate = useAiAction(api.rateWardrobe.rateWardrobe, "pressed")
  const [storedDressFor, setStoredDressFor] = useDressFor()
  const [tab, setTab] = useState<WornTab>("ALL")
  const [ever, setEver] = useState(false)
  const [underTab, setUnderTab] = useState<WornTab>("ALL")
  const [showUse, setShowUse] = useState(false)
  const [rating, setRating] = useState(false)
  const [rateError, setRateError] = useState<string | null>(null)
  const [showPrices, setShowPrices] = useState(false)
  const [allPrices, setAllPrices] = useState(false)
  const [ofOutfits] = useState(() => openedFrom() === "outfits")

  // A piece opened here comes back here: its link carries this page's
  // address, naming the card it was in and MOST WORN's tab, ALL TIME or SHOW
  // ALL if they were on (./WornCards.tsx), and the piece page's back button returns to it.
  // Back here, once the closet has loaded, those are put back and the card
  // scrolled into view, so it's as it was left. (In a frame, not straight
  // away, so the page has drawn the closet first.)
  const pricesFrom = `/analytics${allPrices ? "?prices=all" : ""}#prices`
  const closetLoaded = items !== undefined
  useEffect(() => {
    if (!closetLoaded) return
    const url = new URL(window.location.href)
    const card = url.hash.slice(1)
    if (!card) return
    const frame = requestAnimationFrame(() => {
      const worn = TABS.find((key) => key === url.searchParams.get("tab"))
      if (worn) setTab(worn)
      if (url.searchParams.get("worn") === "all") setEver(true)
      if (url.searchParams.get("prices") === "all") setAllPrices(true)
      requestAnimationFrame(() => document.getElementById(card)?.scrollIntoView({ block: "start" }))
    })
    return () => cancelAnimationFrame(frame)
  }, [closetLoaded])

  const dressFor = useMemo(() => storedDressFor.split(",").filter((occasion) => OUTFIT_OCCASIONS.includes(occasion)), [storedDressFor])
  const review = overview?.review ?? null
  const result = useMemo(
    () => (items ? rateWardrobe(items, { outfits: overview?.outfits ?? [], dressFor, review }) : null),
    [items, overview, dressFor, review]
  )

  // What's been worn in the period, by the day here. An error's a server
  // that's older than this page, and can't say.
  const today = useToday()
  const day = today > 0 ? dayAt(today) : null
  const { data: log } = useDeviceResult(api.utilization.worn, day ? { from: periodStart(day), to: day } : "skip")
  const use = useMemo(() => (items && log && day ? utilizationOf(items, log, day) : null), [items, log, day])
  const prepare = useDeviceMutation(api.utilization.prepare)
  const prepared = useRef(false)
  useEffect(() => {
    if (!closetLoaded || prepared.current) return
    prepared.current = true
    prepare({ tzOffset: new Date().getTimezoneOffset() }).catch((error) => console.warn("Couldn't fill in the calendar:", error))
  }, [closetLoaded, prepare])

  const aiOff = useAiOff()
  const loading = items === undefined || overview === undefined || aiOff === undefined

  // Opening the page, the cards rise in one after another, ENTER ms apart
  // (./parts.tsx, riseIn). Once the closet's in, each card's numbers count up
  // and its bars grow, row by row: just after its card has risen when the
  // closet was there from the start, or straight away, in the same order,
  // when it arrives later.
  const [inAtOpen] = useState(!loading)
  const settle = (enter: number, step = 0) => (inAtOpen ? enter + 300 : 0) + step
  const pieces = items ?? []
  const cost = purchaseCost(pieces)
  const prices = byPrice(pieces)
  const spend = priceByCategory(pieces, categories)
  const counts = breakdown(pieces, categories)
  const most = Math.max(1, ...counts.map(({ count }) => count))

  function toggleDressFor(occasion: string) {
    const next = dressFor.includes(occasion) ? dressFor.filter((chosen) => chosen !== occasion) : [...dressFor, occasion]
    setStoredDressFor(OUTFIT_OCCASIONS.filter((option) => next.includes(option)).join(","))
  }

  async function handleRate() {
    setRating(true)
    setRateError(null)
    try {
      await rate()
    } catch (error) {
      if (!(error instanceof ConvexError)) console.error(error)
      setRateError(error instanceof ConvexError && typeof error.data === "string" ? error.data : "That didn't go through. Try again.")
    } finally {
      setRating(false)
    }
  }

  // A no from RATE MY WARDROBE puts it away, and what it said with it.
  if (aiOff && rateError) setRateError(null)

  const basis = basisOf(pieces, result?.overall ?? null, review)

  return (
    <main className="min-h-screen bg-white text-black dark:bg-neutral-950 dark:text-white">
      {/* The pinned 72px the other pages have, so the menu button doesn't
          move between them; on a phone, the 60px every page's is. */}
      <header className="sticky top-[env(safe-area-inset-top,0px)] z-30 flex h-[60px] items-center sm:h-[72px] justify-between border-b border-black/10 bg-white px-5 sm:px-8 dark:border-white/10 dark:bg-neutral-950">
        {/* On a phone, the bar along the bottom (PhoneNav) is the way
            between sections instead, and this is back to WARDROBE or
            OUTFITS, whichever's header led here. */}
        <div className="hidden sm:block">
          <MenuPanel />
        </div>
        <Link href={ofOutfits ? "/outfits" : "/"} data-back aria-label={ofOutfits ? "Back to Outfits" : "Back to Wardrobe"} className="-ml-2.5 flex h-11 w-11 items-center justify-center sm:hidden">
          <ChevronLeftIcon className="h-6 w-6" />
        </Link>
        <h1 className="pointer-events-none absolute inset-x-0 text-center text-sm tracking-[0.2em] sm:text-xs sm:tracking-widest">ANALYTICS</h1>
      </header>

      <div className={`mx-auto flex max-w-6xl flex-col gap-4 px-5 pt-5 sm:px-8 lg:gap-6 lg:pt-8 ${clearsPhoneNav}`}>
        {/* The demo's example pieces get invented numbers (convex/demoNumbers.ts). */}
        {pieces.some((piece) => piece.example) && (
          <p className="sentence text-center text-black/55 dark:text-white/55">
            {pieces.every((piece) => piece.example) ? "The example pieces' wears and prices are made up, for the demo." : "The example pieces' prices are made up, for the demo."}
          </p>
        )}

        <div className="flex flex-col gap-3 lg:gap-4">
          <h2 className={cardTitle}>UTILIZATION SCORE</h2>
          <div
            className={`grid grid-cols-2 gap-3 ${aiOff ? "lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]" : "lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)]"} lg:gap-6 ${riseIn}`}
          >
            {!use ? (
              <Skeleton fade className="col-span-2 h-[214px] rounded-xl lg:col-span-1 lg:h-[246px]" />
            ) : (
              <UtilizationCard use={use} delay={settle(ENTER.numbers)} onView={() => setShowUse(true)} className="col-span-2 lg:col-span-1" />
            )}
            {loading ? (
              [0, 1].map((key) => <Skeleton key={key} fade className="h-[168px] rounded-xl lg:h-[246px]" />)
            ) : (
              <>
                {!aiOff && (
                  <Stat
                    title="WARDROBE RATING"
                    value={
                      result?.overall == null ? (
                        scoreText(null)
                      ) : (
                        <>
                          <CountUp value={result.overall} kind="score" delay={settle(ENTER.numbers, 80)} /> / 10
                        </>
                      )
                    }
                    bar={(result?.overall ?? 0) / 10}
                    delay={settle(ENTER.numbers, 80)}
                    note={
                      <a href="#rating" className="transition-colors hover:text-black dark:hover:text-white">
                        {basis.note}
                      </a>
                    }
                  />
                )}
                <Stat
                  title="PURCHASE COST"
                  value={cost.counted > 0 ? <CountUp value={cost.total} kind="money" symbol={cost.symbol} delay={settle(ENTER.numbers, 160)} /> : "—"}
                  note={cost.counted === 0 ? "What you paid, added up" : `${cost.counted} of ${cost.of} ${cost.of === 1 ? "piece" : "pieces"} priced`}
                  action={pieces.length > 0 ? { label: cost.counted < cost.of ? "ADD PRICES" : "EDIT PRICES", onClick: () => setShowPrices(true) } : undefined}
                  className={aiOff ? "col-span-2 lg:col-span-1" : ""}
                />
              </>
            )}
          </div>
        </div>

        <div className="grid items-start gap-4 lg:grid-cols-2 lg:gap-6">
          <div className="flex min-w-0 flex-col gap-4 lg:gap-6">
            {/* The score's own sums, a category at a time. */}
            <Card title="UTILIZATION BY CATEGORY" id="by-category" enter={ENTER.categories}>
              {!use ? (
                <Skeleton fade className="h-[230px] w-full rounded-lg" />
              ) : (
                <ul className="flex flex-col gap-5">
                  {byCategory(use, categories).map(({ category, worn, of, percent }, index) => (
                    <li key={category} className="flex flex-col gap-2.5">
                      <span className="flex items-baseline justify-between gap-3 text-[11px] tracking-[0.15em]">
                        {categoryDisplayName(category)}
                        <span className="flex shrink-0 gap-4 text-[12px] tracking-[0.06em] tabular-nums">
                          <span className="text-black/60 dark:text-white/60">
                            {worn} / {of}
                          </span>
                          <span className="w-11 text-right">{percent === null ? "—" : <CountUp value={percent} kind="count" suffix="%" delay={settle(ENTER.categories, index * 50)} />}</span>
                        </span>
                      </span>
                      <Bar value={(percent ?? 0) / 100} label={`${categoryDisplayName(category)} worn`} thick delay={settle(ENTER.categories, index * 50)} />
                    </li>
                  ))}
                </ul>
              )}
            </Card>

            <MostWornCard pieces={pieces} use={use} tab={tab} onTab={setTab} ever={ever} onEver={setEver} enter={ENTER.mostWorn} />
            <UnderutilizedCard use={use} tab={underTab} onTab={setUnderTab} enter={ENTER.under} />

            <Card title="WARDROBE BREAKDOWN" aside={<span className={counted}>{pieces.length} PIECES</span>} enter={ENTER.breakdown}>
              <ul className="-my-1 flex flex-col">
                {counts.map(({ category, count }, index) => (
                  <li key={category} className={`grid grid-cols-[104px_minmax(0,1fr)_40px] items-center gap-3 lg:grid-cols-[124px_minmax(0,1fr)_48px] ${tableRow}`}>
                    <span className="truncate text-[10px] tracking-[0.15em] lg:text-[11px]">{categoryDisplayName(category)}</span>
                    <Bar value={count / most} thick delay={settle(ENTER.breakdown, index * 50)} />
                    <span className="text-right text-[12px] tabular-nums">
                      <CountUp value={count} kind="count" delay={settle(ENTER.breakdown, index * 50)} />
                    </span>
                  </li>
                ))}
              </ul>
            </Card>
          </div>

          <div className="flex min-w-0 flex-col gap-4 lg:gap-6">
            {/* What each category cost, from the pieces with a price. */}
            <Card title="PRICE BY CATEGORY" enter={ENTER.spend}>
              {cost.counted === 0 ? (
                <p className={muted}>Add prices to see what each category cost.</p>
              ) : (
                <ul className="-my-1 flex flex-col">
                  {spend.map(({ category, total, priced, average }, index) => (
                    <li key={category} className={`flex items-center justify-between gap-3 ${tableRow}`}>
                      <span className="truncate text-[10px] tracking-[0.15em] lg:text-[11px]">{categoryDisplayName(category)}</span>
                      <span className="flex shrink-0 items-baseline gap-4 tabular-nums">
                        <span className="text-[9.5px] tracking-[0.12em] text-black/50 dark:text-white/50">{priced > 0 ? `AVG ${moneyText(average, cost.symbol)}` : "NONE PRICED"}</span>
                        <span className="min-w-12 text-right text-[12px]">
                          {priced > 0 ? <CountUp value={total} kind="money" symbol={cost.symbol} delay={settle(ENTER.spend, index * 50)} /> : "—"}
                        </span>
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </Card>

            <Card
              title="WARDROBE RATING"
              aside={
                aiOff ? undefined : (
                  <span className="flex items-baseline gap-2">
                    {basis.early && <Badge>EARLY ESTIMATE</Badge>}
                    <span className="text-[15px] tabular-nums">
                      {result?.overall == null ? (
                        scoreText(null)
                      ) : (
                        <>
                          <CountUp value={result.overall} kind="score" delay={settle(ENTER.rating)} /> / 10
                        </>
                      )}
                    </span>
                  </span>
                )
              }
              id="rating"
              className="scroll-mt-24"
              enter={ENTER.rating}
            >
              {result && aiOff === false ? (
                <ul className="flex flex-col">
                  {CRITERIA.map(({ key, label, weight }, index) => (
                    <CriterionRow
                      key={key}
                      label={label}
                      weight={weight}
                      part={result.parts[key]}
                      analyzing={rating && AI_PARTS.includes(key)}
                      delay={settle(ENTER.rating, index * 70)}
                    />
                  ))}
                </ul>
              ) : aiOff && items ? (
                <>
                  <ul className="flex flex-col">
                    <CriterionRow label="BALANCE" part={balanceOf(items)} analyzing={false} delay={settle(ENTER.rating)} />
                  </ul>
                  <div className="border-t border-black/10 pt-4 dark:border-white/10">
                    <AiOffNote>The other ratings use AI, which is off for this closet.</AiOffNote>
                  </div>
                </>
              ) : (
                <Skeleton fade className="h-[320px] w-full rounded-lg" />
              )}
            </Card>

            {aiOff === false && (
              <Card title="I DRESS FOR" enter={ENTER.dressFor}>
                {/* What the saved outfits should cover, for BALANCE. */}
                <HelpNote id="dressFor">Balance checks your saved outfits cover these.</HelpNote>
                <div role="group" aria-label="I dress for" className="flex flex-wrap gap-2">
                  {OUTFIT_OCCASIONS.map((occasion) => (
                    <button
                      key={occasion}
                      type="button"
                      aria-pressed={dressFor.includes(occasion)}
                      onClick={() => toggleDressFor(occasion)}
                      className={`rounded-md border px-3.5 py-1.5 text-[10px] tracking-[0.14em] uppercase transition-colors duration-150 ${dressFor.includes(occasion) ? pillOn : pillOff}`}
                    >
                      {occasion}
                    </button>
                  ))}
                </div>

                {/* AI's read of piece quality, individuality and materials. */}
                <div className="flex flex-col gap-3.5 border-t border-black/10 pt-4 dark:border-white/10">
                  <p className={muted}>
                    {review
                      ? `Rated by AI ${new Date(review.reviewedAt).toLocaleDateString("en-US", { month: "short", day: "numeric" })}${
                          review.stale ? ". The closet has changed since: rate again to bring it up to date." : "."
                        }`
                      : "AI judges piece quality, individuality and how the materials go together, from each piece's analysis, never its brand or price. It uses one of today's AI uses."}
                  </p>
                  {rating ? (
                    <LoadingBar label="Rating" className="h-11 w-full rounded-lg" />
                  ) : (
                    <button
                      type="button"
                      onClick={handleRate}
                      disabled={loading || pieces.length === 0}
                      className="min-h-11 w-full rounded-lg border border-black/60 px-4 text-[11px] tracking-[0.18em] transition-colors hover:border-black hover:bg-black/[0.03] disabled:opacity-40 dark:border-white/70 dark:hover:border-white dark:hover:bg-white/[0.05]"
                    >
                      {review ? "RATE AGAIN" : "RATE MY WARDROBE"}
                    </button>
                  )}
                </div>
                {rateError && (
                  <p role="alert" className={muted}>
                    {rateError}
                  </p>
                )}
              </Card>
            )}

            {/* The priced pieces, most expensive first: five, then SHOW ALL. */}
            <Card title="PRICES" id="prices" aside={prices.length > 0 ? <span className={counted}>{prices.length} PRICED</span> : undefined} enter={ENTER.prices}>
              {loading ? (
                <Skeleton fade className="h-[300px] w-full rounded-lg" />
              ) : prices.length === 0 ? (
                <div className="flex min-h-[140px] flex-col items-center justify-center gap-2 text-center">
                  <p className="text-[11px] tracking-[0.15em]">NO PRICES YET</p>
                  {pieces.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setShowPrices(true)}
                      className={`${muted} underline-offset-2 hover:text-black hover:underline dark:hover:text-white`}
                    >
                      Add what you paid with ADD PRICES
                    </button>
                  )}
                </div>
              ) : (
                <div className="flex flex-col">
                  <ul className="-mt-2 flex flex-col [&>li:last-child>a]:border-b-0">
                    {(allPrices ? prices : prices.slice(0, PRICES_SHOWN)).map(({ piece, amount, symbol }) => (
                      <PriceRow key={piece._id} piece={piece} price={moneyText(amount, symbol ?? cost.symbol)} from={pricesFrom} />
                    ))}
                  </ul>
                  {prices.length > PRICES_SHOWN ? (
                    <CardAction label={allPrices ? "SHOW LESS" : `SHOW ALL ${prices.length}`} onClick={() => setAllPrices(!allPrices)} expanded={allPrices} />
                  ) : (
                    <span className="-mb-2.5" />
                  )}
                </div>
              )}
            </Card>
          </div>
        </div>
      </div>

      {showUse && use && <UtilizationSheet use={use} onClose={() => setShowUse(false)} />}
      {showPrices && <PricesDialog pieces={pieces} symbol={cost.symbol} onClose={() => setShowPrices(false)} />}

      {/* It counts as the page it was opened from. */}
      {ofOutfits ? (
        <PhoneNav current="outfits" add={{ label: "NEW OUTFIT", href: "/outfits/new" }} />
      ) : (
        <PhoneNav current="wardrobe" add={{ label: "ADD ITEM", href: "/?add=1" }} />
      )}

      {/* This page's small tutorial (components/Tips.tsx). */}
      <Tips page="analytics" />
    </main>
  )
}
