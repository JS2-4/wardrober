"use client"

import { useEffect, useMemo, useState } from "react"
import { edgeFade } from "@/components/EdgeFade"
import { ChevronLeftIcon } from "@/components/icons"
import { Skeleton } from "@/components/Skeleton"
import Link from "next/link"
import { ConvexError } from "convex/values"
import { api } from "@/convex/_generated/api"
import { OUTFIT_OCCASIONS } from "@/convex/outfitTags"
import { MenuPanel } from "@/components/MenuPanel"
import { clearsPhoneNav, PhoneNav } from "@/components/PhoneNav"
import { Tips } from "@/components/Tips"
import { useDeviceQuery } from "@/contexts/device"
import { AiOffNote, useAiAction, useAiOff } from "@/components/AiPermission"
import { storedSetting } from "@/contexts/storedSetting"
import { HelpNote } from "@/components/HelpNote"
import { categories, categoryDisplayName } from "../closetCatalog"
import { LoadingBar } from "../outfits/OutfitParts"
import { Badge, Bar, Card, cardTitle, CountUp, counted, CriterionRow, muted, PriceRow, riseIn, scoreText, Stat, WornRow, WornTile } from "./parts"
import { PricesDialog } from "./PricesDialog"
import { balanceOf, basisOf, breakdown, byPrice, CRITERIA, leastWorn, priceByCategory, moneyText, mostWorn, purchaseCost, rateWardrobe, utilization, type CriterionKey } from "./wardrobeRating"

// ANALYTICS: the closet in numbers. The wardrobe rating, what it cost, how
// much of it gets worn, what's worn most and least, and what it's made of.
// Everything but RATE MY WARDROBE is worked out here, from the closet as it
// is (./wardrobeRating.ts); that asks AI for the parts that take taste
// (convex/rateWardrobe.ts), and is kept until it's asked again.
//
// With AI off, the ratings that come from what it read are put away, and
// BALANCE, counted from the categories, is what's left of them. It's without
// I DRESS FOR then too: what an outfit's for is AI's to say.

// I DRESS FOR: the occasions the saved outfits should cover (BALANCE), kept
// in this browser, comma-separated.
const useDressFor = storedSetting<string>("dressFor", "", (stored) => stored ?? "")

// MOST WORN's tabs.
const TABS = ["ALL", ...categories] as const

// How many of the priced pieces PRICES shows until SHOW ALL.
const PRICES_SHOWN = 5

// When each card rises in, in ms from the page opening.
const ENTER = { numbers: 0, mostWorn: 70, breakdown: 140, rating: 210, leastWorn: 280, prices: 350 }

// The criteria AI has a say in, which shimmer while it's rating.
const AI_PARTS: CriterionKey[] = ["cohesion", "quality", "individuality"]

const pillOn = "border-black bg-black text-white dark:border-neutral-200 dark:bg-neutral-200 dark:text-black"
const pillOff = "border-black/10 text-black/50 hover:text-black dark:border-white/10 dark:text-white/50 dark:hover:text-white"

export default function AnalyticsPage() {
  const items = useDeviceQuery(api.items.getAllItems)
  const overview = useDeviceQuery(api.wardrobeReview.overview)
  const rate = useAiAction(api.rateWardrobe.rateWardrobe, "pressed")
  const [storedDressFor, setStoredDressFor] = useDressFor()
  const [tab, setTab] = useState<(typeof TABS)[number]>("ALL")
  const [rating, setRating] = useState(false)
  const [rateError, setRateError] = useState<string | null>(null)
  const [showPrices, setShowPrices] = useState(false)
  const [allPrices, setAllPrices] = useState(false)

  // A piece opened here comes back here: its link carries this page's
  // address (./parts.tsx), naming the card it was in and MOST WORN's tab or
  // SHOW ALL if they were on, and the piece page's back button returns to it.
  // Back here, once the closet has loaded, those are put back and the card
  // scrolled into view, so it's as it was left. (In a frame, not straight
  // away, so the page has drawn the closet first.)
  const wornFrom = `/analytics${tab === "ALL" ? "" : `?tab=${tab}`}#most-worn`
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
  const mostSpent = Math.max(1, ...spend.map(({ total }) => total))
  const use = utilization(pieces)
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
            between sections instead, and this is back to WARDROBE, whose
            header leads here. */}
        <div className="hidden sm:block">
          <MenuPanel />
        </div>
        <Link href="/" data-back aria-label="Back to Wardrobe" className="-ml-2.5 flex h-11 w-11 items-center justify-center sm:hidden">
          <ChevronLeftIcon className="h-6 w-6" />
        </Link>
        <h1 className="pointer-events-none absolute inset-x-0 text-center text-sm tracking-[0.2em] sm:text-xs sm:tracking-widest">ANALYTICS</h1>
      </header>

      <div className={`mx-auto flex max-w-6xl flex-col gap-4 px-5 pt-5 sm:px-8 lg:gap-6 lg:pt-8 ${clearsPhoneNav}`}>
        {/* The demo's example pieces get invented numbers (convex/demoNumbers.ts). */}
        {pieces.some((piece) => piece.example) && (
          <p className="sentence text-center text-black/55 dark:text-white/55">
            The example pieces&apos; wears and prices are made up, for the demo.
          </p>
        )}
        {/* The three numbers. On a phone the rating has the row to itself.
            With AI off, the two that aren't it. */}
        <div className={`grid grid-cols-2 gap-3 ${aiOff ? "" : "sm:grid-cols-3"} lg:gap-6 ${riseIn}`}>
          {loading ? (
            [0, 1, 2].map((key) => <Skeleton key={key} fade className={`h-[124px] rounded-xl lg:h-[150px] ${key === 0 ? "col-span-2 sm:col-span-1" : ""}`} />)
          ) : (
            <>
              {!aiOff && (
                <Stat
                  title="WARDROBE RATING"
                  value={
                    result?.overall == null ? scoreText(null) : <CountUp value={result.overall} kind="score" delay={settle(ENTER.numbers)} />
                  }
                  unit="/10"
                  bar={(result?.overall ?? 0) / 10}
                  delay={settle(ENTER.numbers)}
                  note={
                    <a href="#rating" className="transition-colors hover:text-black dark:hover:text-white">
                      {basis.note}
                    </a>
                  }
                  className="col-span-2 sm:col-span-1"
                />
              )}
              <Stat
                title="PURCHASE COST"
                value={cost.counted > 0 ? <CountUp value={cost.total} kind="money" symbol={cost.symbol} delay={settle(ENTER.numbers, 80)} /> : "—"}
                note={
                  cost.counted === 0
                    ? "What you paid, added up"
                    : cost.counted === cost.of
                      ? "Recorded purchase cost"
                      : `Recorded for ${cost.counted} of ${cost.of} pieces`
                }
                action={
                  pieces.length > 0
                    ? { label: cost.counted < cost.of ? "ADD PRICES" : "EDIT PRICES", onClick: () => setShowPrices(true) }
                    : undefined
                }
              />
              <Stat
                title="UTILIZATION"
                value={<CountUp value={use.percent} kind="count" suffix="%" delay={settle(ENTER.numbers, 160)} />}
                bar={use.percent / 100}
                delay={settle(ENTER.numbers, 160)}
                note={`${use.worn} of ${use.of} ${use.of === 1 ? "piece" : "pieces"} worn`}
              />
            </>
          )}
        </div>

        <div className="grid gap-4 lg:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)] lg:gap-6">
          <Card title="MOST WORN" id="most-worn" enter={ENTER.mostWorn}>
            {/* Underlined like the outfit page's tabs; a phone scrolls them. */}
            <div ref={edgeFade} role="tablist" className="edge-fade -mx-1 flex gap-5 overflow-x-auto px-1 [scrollbar-width:none] lg:gap-7 [&::-webkit-scrollbar]:hidden">
              {TABS.map((key) => (
                <button
                  key={key}
                  type="button"
                  role="tab"
                  aria-selected={tab === key}
                  onClick={() => setTab(key)}
                  className={`relative shrink-0 pb-2.5 text-[10px] tracking-[0.15em] whitespace-nowrap transition-colors duration-200 lg:text-[11px] ${
                    tab === key ? "text-black dark:text-white" : "text-black/45 hover:text-black/70 dark:text-white/50 dark:hover:text-white/75"
                  }`}
                >
                  {key === "ALL" ? "ALL" : categoryDisplayName(key)}
                  <span
                    aria-hidden
                    className={`absolute inset-x-0 bottom-0 h-[2px] origin-center bg-black transition-transform duration-300 dark:bg-white ${
                      tab === key ? "scale-x-100" : "scale-x-0"
                    }`}
                  />
                </button>
              ))}
            </div>
            {(() => {
              const worn = mostWorn(pieces, tab, 3)
              if (loading) return <Skeleton fade className="aspect-[3/1.35] w-full rounded-lg" />
              if (worn.length === 0) {
                return (
                  <div className="flex min-h-[180px] flex-col items-center justify-center gap-2 text-center">
                    <p className="text-[11px] tracking-[0.15em]">NOTHING WORN YET</p>
                    <p className={`${muted} max-w-[280px]`}>WORE IT TODAY on an outfit&apos;s page counts a wear for each of its pieces.</p>
                  </div>
                )
              }
              return (
                <div key={tab} className="animate-fade-in grid grid-cols-3 gap-3 lg:gap-5">
                  {worn.map((piece) => (
                    <WornTile key={piece._id} piece={piece} from={wornFrom} />
                  ))}
                </div>
              )
            })()}
          </Card>

          <Card title="WARDROBE BREAKDOWN" aside={<span className={counted}>{pieces.length} PIECES</span>} enter={ENTER.breakdown}>
            <ul className="flex flex-col gap-3.5 lg:gap-4">
              {counts.map(({ category, count }, index) => (
                <li key={category} className="grid grid-cols-[104px_minmax(0,1fr)_64px] items-center gap-3">
                  <span className="truncate text-[10px] tracking-[0.15em] lg:text-[11px]">{categoryDisplayName(category)}</span>
                  <Bar value={count / most} thick delay={settle(ENTER.breakdown, index * 50)} />
                  <span className="text-right text-[12px] tabular-nums text-black/60 dark:text-white/60">
                    <CountUp value={count} kind="count" delay={settle(ENTER.breakdown, index * 50)} />
                  </span>
                </li>
              ))}
            </ul>

            {/* What each category cost, from the pieces with a price. */}
            <div className="flex flex-col gap-3.5 border-t border-black/10 pt-4 lg:gap-4 lg:pt-5 dark:border-white/10">
              <h3 className={cardTitle}>PRICE BY CATEGORY</h3>
              {cost.counted === 0 ? (
                <p className={muted}>Add prices to see what each category cost.</p>
              ) : (
                <ul className="flex flex-col gap-3.5 lg:gap-4">
                  {spend.map(({ category, total, priced, average }, index) => (
                    <li key={category} className="grid grid-cols-[104px_minmax(0,1fr)_64px] items-center gap-3">
                      <span className="flex min-w-0 flex-col gap-0.5">
                        <span className="truncate text-[10px] tracking-[0.15em] lg:text-[11px]">{categoryDisplayName(category)}</span>
                        <span className="truncate text-[9px] tracking-[0.12em] text-black/45 dark:text-white/45">
                          {priced > 0 ? `AVG ${moneyText(average, cost.symbol)}` : "NONE PRICED"}
                        </span>
                      </span>
                      <Bar value={total / mostSpent} thick delay={settle(ENTER.breakdown, 250 + index * 50)} />
                      <span className="text-right text-[12px] tabular-nums text-black/60 dark:text-white/60">
                        {priced > 0 ? <CountUp value={total} kind="money" symbol={cost.symbol} delay={settle(ENTER.breakdown, 250 + index * 50)} /> : "—"}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </Card>
        </div>

        <div className="grid gap-4 lg:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)] lg:gap-6">
          <Card
            title="WARDROBE RATING"
            aside={
              aiOff ? undefined : (
                <span className="flex items-baseline gap-2">
                  {basis.early && <Badge>EARLY ESTIMATE</Badge>}
                  <span className="flex items-baseline gap-0.5">
                    <span className="text-[15px] tabular-nums">
                      {result?.overall == null ? scoreText(null) : <CountUp value={result.overall} kind="score" delay={settle(ENTER.rating)} />}
                    </span>
                    <span className="text-[11px] text-black/50 dark:text-white/50">/10</span>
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

            {aiOff === false && (
              <>
                {/* What the saved outfits should cover, for BALANCE. */}
                <div className="flex flex-col gap-2.5 border-t border-black/10 pt-4 dark:border-white/10">
                  <span className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                    <span id="dress-for-label" className="text-[10px] tracking-[0.15em]">
                      I DRESS FOR
                    </span>
                    <HelpNote id="dressFor">Balance checks your saved outfits cover these.</HelpNote>
                  </span>
                  <div role="group" aria-labelledby="dress-for-label" className="flex flex-wrap gap-1.5">
                    {OUTFIT_OCCASIONS.map((occasion) => (
                      <button
                        key={occasion}
                        type="button"
                        aria-pressed={dressFor.includes(occasion)}
                        onClick={() => toggleDressFor(occasion)}
                        className={`rounded-full border px-3 py-1 text-[10px] tracking-widest uppercase transition-colors duration-150 ${
                          dressFor.includes(occasion) ? pillOn : pillOff
                        }`}
                      >
                        {occasion}
                      </button>
                    ))}
                  </div>
                </div>

                {/* AI's read of piece quality, individuality and materials. */}
                <div className="flex flex-col gap-2.5 border-t border-black/10 pt-4 sm:flex-row sm:items-center sm:justify-between dark:border-white/10">
                  <p className={`${muted} sm:max-w-[60%]`}>
                    {review
                      ? `Rated by AI ${new Date(review.reviewedAt).toLocaleDateString("en-US", { month: "short", day: "numeric" })}${
                          review.stale ? ". The closet has changed since: rate again to bring it up to date." : "."
                        }`
                      : "AI judges piece quality, individuality and how the materials go together, from each piece's analysis, never its brand or price. It uses one of today's AI uses."}
                  </p>
                  {rating ? (
                    <LoadingBar label="Rating" className="h-9 w-full rounded-lg sm:w-[190px]" />
                  ) : (
                    <button
                      type="button"
                      onClick={handleRate}
                      disabled={loading || pieces.length === 0}
                      className="shrink-0 rounded-lg bg-black px-4 py-2.5 text-xs tracking-widest text-white disabled:opacity-40 sm:w-[190px] dark:bg-neutral-200 dark:text-black"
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
              </>
            )}
          </Card>

          {/* LEAST WORN, and the pieces by price under it, beside the rating.
              With AI off that's short, so on a wide screen the prices are
              under it instead. */}
          <div className={aiOff ? "contents" : "flex min-w-0 flex-col gap-4 lg:gap-6"}>
            <Card
              title="LEAST WORN"
              id="least-worn"
              className={aiOff ? "lg:col-start-2 lg:row-span-2 lg:row-start-1" : ""}
              enter={ENTER.leastWorn}
            >
              {loading ? (
                <Skeleton fade className="h-[300px] w-full rounded-lg" />
              ) : pieces.length === 0 ? (
                <div className="flex min-h-[180px] flex-col items-center justify-center gap-2 text-center">
                  <p className="text-[11px] tracking-[0.15em]">NO PIECES YET</p>
                  <Link href="/" className={`${muted} underline-offset-2 hover:underline`}>
                    Add some in CLOTHING
                  </Link>
                </div>
              ) : (
                <ul className="flex flex-col">
                  {leastWorn(pieces, 5).map((piece) => (
                    <WornRow key={piece._id} piece={piece} from="/analytics#least-worn" />
                  ))}
                </ul>
              )}
            </Card>

            {/* The priced pieces, most expensive first: five, then SHOW ALL. */}
            <Card
              title="PRICES"
              id="prices"
              className={aiOff ? "lg:col-start-1 lg:row-start-2" : ""}
              aside={prices.length > 0 ? <span className={counted}>{prices.length} PRICED</span> : undefined}
              enter={ENTER.prices}
            >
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
                <>
                  <ul className="-mb-2.5 flex flex-col [&>li:last-child>a]:border-b-0">
                    {(allPrices ? prices : prices.slice(0, PRICES_SHOWN)).map(({ piece, amount, symbol }, index) => (
                      <PriceRow
                        key={piece._id}
                        piece={piece}
                        price={moneyText(amount, symbol ?? cost.symbol)}
                        share={amount / prices[0].amount}
                        from={pricesFrom}
                        delay={settle(ENTER.prices, Math.min(index, PRICES_SHOWN) * 50)}
                      />
                    ))}
                  </ul>
                  {prices.length > PRICES_SHOWN && (
                    <button
                      type="button"
                      onClick={() => setAllPrices(!allPrices)}
                      aria-expanded={allPrices}
                      className="self-start pt-1 text-[10px] tracking-[0.2em] text-black/50 underline-offset-4 transition-colors hover:text-black hover:underline dark:text-white/50 dark:hover:text-white"
                    >
                      {allPrices ? "SHOW LESS" : `SHOW ALL ${prices.length}`}
                    </button>
                  )}
                </>
              )}
            </Card>
          </div>
        </div>
      </div>

      {showPrices && <PricesDialog pieces={pieces} symbol={cost.symbol} onClose={() => setShowPrices(false)} />}

      {/* It's opened from WARDROBE, so that's the page it counts as. */}
      <PhoneNav current="wardrobe" add={{ label: "ADD ITEM", href: "/?add=1" }} />

      {/* This page's small tutorial (components/Tips.tsx). */}
      <Tips page="analytics" />
    </main>
  )
}
