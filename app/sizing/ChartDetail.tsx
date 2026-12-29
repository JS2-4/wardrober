import { Fragment, useMemo, useState, type ReactNode } from "react"
import type { Id } from "@/convex/_generated/dataModel"
import { type ChartRow, GARMENT_OPTIONS, trim, formatLength, measurementLabel, garmentLabelFor } from "./shared"
import { TagIcon, ChevronIcon } from "./icons"

// The pane. Laid out as a single page of findings rather than a card:
//
//   [chart image]  title · meta                        [chart switcher]
//                  YOUR RECOMMENDED SIZE
//                  S   GOOD FIT   · MEDIUM CONFIDENCE
//                  headline
//                  basis line
//                  CHEST 47" garment / 39.6" you  │  LENGTH 25.7" / REGULAR
//                  ── alternate  │  runs large ──
//   ───────────────────────────────────────────────────────────────────────
//   SIZE CHART     garment / measurements selects      doubling note
//   the table, with the recommended row banded
//   SAVE CHART   DELETE CHART
//
// Everything beside the image is indented to clear it; everything from SIZE
// CHART down runs the full width, which is what makes the top read as a
// verdict and the bottom as the evidence behind it.
export function ChartDetail({
  chart,
  imperial,
  isReading,
  callError,
  switcher,
  statsSummary,
  onSave,
  onDelete,
  onOpenImage,
  onGarmentType,
  onBasis,
}: {
  chart: ChartRow
  imperial: boolean
  isReading: boolean
  callError?: string
  /** The chart switcher, rendered by the page and parked in the title row. */
  switcher?: ReactNode
  /** The phone's collapsed stats card. Absent on a laptop, where the full
   *  form has a column of its own. */
  statsSummary?: ReactNode
  onSave: () => void
  onDelete: () => void
  onOpenImage: () => void
  onGarmentType: (value: string) => void
  onBasis: (value: string) => void
}) {
  const fit = chart.fit
  const garmentLabel = garmentLabelFor(chart.garmentType)
  const title =
    [chart.brand, chart.label].filter(Boolean).join(" ") || garmentLabel
  // On a BODY chart the figures describe the body a size is meant to fit, not
  // the garment, so labelling a column GARMENT would be a plain lie.
  const chartSideLabel =
    chart.measurementBasis === "BODY" ? "CHART" : "GARMENT"

  const meta = [
    garmentLabel,
    chart.sizeRun,
    chart.chartUnit ? (chart.chartUnit === "IN" ? "INCHES" : "CM") : null,
  ]
    .filter(Boolean)
    .join(" · ")

  // The two short sentences under the measurements, as a list so the dividers
  // between them can be positional rather than conditional.
  const asides = [
    fit.status === "OK" ? fit.alternateReason : null,
    fit.status === "OK" ? fit.sizingBias : null,
  ].filter((line): line is string => !!line)

  return (
    <article className="animate-fade-in no-scrollbar flex h-full flex-col gap-6 overflow-y-auto pb-4 sm:gap-8">
      {/* On a phone the chart's close under it: the size is what the page was
          opened for. */}
      {switcher && <div className="flex justify-end max-sm:-mb-4 lg:hidden">{switcher}</div>}

      {/* ---------------- verdict ---------------- */}
      {/* On a laptop the image sits beside the whole verdict. On a phone it
          sits beside the title only and everything under the title runs the
          full width: a 96px thumbnail beside the recommendation left an empty
          strip under the image and squeezed the verdict into what remained.

          The phone version is a two-column grid whose inner column dissolves
          (display: contents), so the title, the stats card and the verdict
          each become a row of their own — the same elements in the same order,
          placed differently, nothing rendered twice. Every phone class is
          max-sm:, so from 640px up the layout is untouched. */}
      <div className="flex gap-4 max-sm:grid max-sm:grid-cols-[auto_minmax(0,1fr)] max-sm:gap-y-3.5 sm:gap-7">
        {chart.imageUrl && (
          <button
            onClick={onOpenImage}
            aria-label="View full size chart"
            className="h-[74px] w-[88px] shrink-0 cursor-zoom-in overflow-hidden rounded-md border border-black/10 bg-white max-sm:self-center sm:h-44 sm:w-44 dark:border-white/10"
          >
            <img
              src={chart.imageUrl}
              alt=""
              className="h-full w-full object-cover"
            />
          </button>
        )}

        <div className="flex min-w-0 flex-1 flex-col gap-5 max-sm:contents">
          <div
            className={`flex items-start justify-between gap-6 max-sm:self-center${
              chart.imageUrl ? "" : " max-sm:col-span-2"
            }`}
          >
            <div className="min-w-0">
              {/* Wraps on a phone instead of truncating: beside a thumbnail
                  there's room for about fifteen characters a line, which cut
                  "SAALT STUDIO ABYSS JACKET" off right after the brand. Three
                  lines covers any real product name, at a tighter leading
                  because this was only ever set to be read as one line. */}
              <h2 className="text-xl tracking-[0.12em] max-sm:line-clamp-3 max-sm:leading-tight sm:truncate sm:text-2xl">
                {title.toUpperCase()}
              </h2>
              <p className="mt-1.5 text-[11px] tracking-[0.18em] text-black/40 max-sm:mt-1 dark:text-white/40">
                {meta}
              </p>
            </div>
            {/* On a phone the title wraps to two lines and leaves nothing
                beside it, so the switcher moves to a row of its own above —
                rendered there, not here. */}
            {switcher && <div className="hidden shrink-0 lg:block">{switcher}</div>}
          </div>

          {/* The stats the recommendation below was worked out from, ahead of
              it, and the way into the form that changes them: a phone has no
              sidebar, and the header has no stats button. lg:hidden because
              the laptop has the form itself in the column to the left. On a
              tablet it sits in the column beside the image, in the same
              order as the phone. */}
          {statsSummary && (
            <div className="max-sm:col-span-2 lg:hidden">{statsSummary}</div>
          )}

          {/* Everything under the title as one block, so a phone can give it
              the full width as a single grid row. From 640px up the wrapper
              is invisible to the layout — the same 20px rhythm as the column
              it sits in, so the spacing is what it was. */}
          <div className="flex flex-col gap-5 max-sm:col-span-2 max-sm:mt-3 max-sm:gap-6">
            {isReading && !chart.readAt && (
              <p className="sentence text-black/55 dark:text-white/50">
                Reading the chart…
              </p>
            )}

            {(chart.readError || callError) && (
              <p className="sentence max-w-3xl text-black/60 dark:text-white/60">
                {chart.readError ?? `Couldn't start the read: ${callError}`}
              </p>
            )}

            {fit.status === "OK" && (
              <>
                <div className="flex flex-col gap-3">
                  <p className="text-[10px] tracking-[0.22em] text-black/40 dark:text-white/40">
                    YOUR RECOMMENDED SIZE
                  </p>

                  {/* On a phone the confidence line wraps onto a row of its
                      own (w-full below), and a 20px gap made it read as a
                      separate item rather than a footnote to the size. */}
                  <div className="flex flex-wrap items-center gap-5 max-sm:gap-y-4">
                    <span className="text-5xl leading-none tracking-wide">
                      {fit.recommendedSize}
                    </span>
                    <span className="rounded-full border border-black/25 px-4 py-1.5 text-[11px] tracking-[0.15em] dark:border-white/30">
                      {fit.verdict}
                    </span>
                    <span className="flex w-full items-center gap-2.5 text-[11px] tracking-[0.15em] text-black/40 sm:w-auto sm:border-l sm:border-black/10 sm:pl-5 dark:text-white/40 dark:sm:border-white/10">
                      {/* Three levels, drawn as one dot at three opacities
                          rather than three colours — the rest of this interface
                          is monochrome and a traffic light would be the only
                          hue on the page. */}
                      <span
                        className={`h-1.5 w-1.5 rounded-full bg-black dark:bg-white ${
                          fit.confidence === "HIGH"
                            ? "opacity-100"
                            : fit.confidence === "MEDIUM"
                              ? "opacity-50"
                              : "opacity-25"
                        }`}
                      />
                      {fit.confidence} CONFIDENCE
                    </span>
                  </div>
                </div>

                <div>
                  <p className="sentence max-w-2xl text-lg leading-snug">{fit.headline}</p>
                  <p className="sentence mt-2 text-black/55 dark:text-white/50">
                    {fit.basisLine}
                  </p>
                </div>

                {fit.details.length > 0 && (
                  <div className="flex flex-wrap gap-x-6 gap-y-5 max-sm:mt-1 max-sm:grid max-sm:grid-cols-2 max-sm:gap-y-7 sm:gap-x-10">
                    {fit.details.map((detail, index) => (
                      <div
                        key={detail.name}
                        className={
                          // A phone sets these two to a row, so only the right
                          // of each pair takes the divider — a third figure
                          // starts the next row at the left edge, where a rule
                          // would divide it from nothing. A laptop runs them
                          // all in one line and divides every one after the
                          // first, as it always has.
                          index === 0
                            ? undefined
                            : index % 2 === 1
                              ? "border-l border-black/10 pl-6 sm:pl-10 dark:border-white/10"
                              : "sm:border-l sm:border-black/10 sm:pl-10 dark:sm:border-white/10"
                        }
                      >
                        <p className="text-[10px] tracking-[0.2em] text-black/40 dark:text-white/40">
                          {measurementLabel(detail.name)}
                        </p>
                        {/* Two shapes of the same figures. A phone stacks them
                            — big number, then one small line naming both sides
                            — because the desktop row puts two large numbers and
                            three labels on one line, which is about 260px of
                            text and wraps into nonsense at this width. */}
                        <p className="mt-2 hidden items-baseline gap-2 sm:flex">
                          <span className="text-xl tabular-nums">
                            {formatLength(detail.chart, imperial)}
                          </span>
                          <span className="text-[10px] tracking-[0.15em] text-black/40 dark:text-white/40">
                            {chartSideLabel}
                          </span>
                          <span className="px-1 text-black/20 dark:text-white/20">
                            /
                          </span>
                          {detail.yours !== undefined ? (
                            <>
                              <span className="text-xl tabular-nums">
                                {formatLength(detail.yours, imperial)}
                              </span>
                              <span className="text-[10px] tracking-[0.15em] text-black/40 dark:text-white/40">
                                {fit.estimatedFields.includes(detail.name)
                                  ? "YOU (EST)"
                                  : "YOU"}
                              </span>
                            </>
                          ) : (
                            <span className="text-[10px] tracking-[0.15em] text-black/40 dark:text-white/40">
                              {detail.status ?? "—"}
                            </span>
                          )}
                        </p>

                        <div className="sm:hidden">
                          <p className="mt-2 text-2xl tabular-nums">
                            {formatLength(detail.chart, imperial)}
                          </p>
                          <p className="mt-1.5 text-[10px] tracking-[0.1em] text-black/40 dark:text-white/40">
                            {detail.yours !== undefined
                              ? `${chartSideLabel} · YOU ${formatLength(detail.yours, imperial)}${
                                  fit.estimatedFields.includes(detail.name) ? " (EST)" : ""
                                }`
                              : (detail.status ?? chartSideLabel)}
                          </p>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {(asides.length > 0 || fit.warnings.length > 0) && (
                  <div className="flex flex-col gap-3 border-t border-black/10 pt-5 dark:border-white/10">
                    {asides.length > 0 && (
                      <div className="sentence flex flex-col gap-2 text-sm sm:flex-row sm:flex-wrap sm:items-center sm:gap-x-8 sm:gap-y-2">
                        {asides.map((line, index) => (
                          <p
                            key={line}
                            className={
                              index > 0
                                ? "text-black/50 sm:border-l sm:border-black/10 sm:pl-8 dark:text-white/50 dark:sm:border-white/10"
                                : undefined
                            }
                          >
                            {line}
                          </p>
                        ))}
                      </div>
                    )}
                    {fit.warnings.map((warning) => (
                      <p
                        key={warning}
                        className="sentence max-w-3xl text-black/55 dark:text-white/55"
                      >
                        {warning}
                      </p>
                    ))}
                  </div>
                )}
              </>
            )}

            {fit.status !== "OK" &&
              !chart.readError &&
              !callError &&
              !isReading && (
                <p className="sentence max-w-2xl text-black/55 dark:text-white/55">
                  {fit.reason}
                </p>
              )}
          </div>
        </div>
      </div>

      {/* ---------------- the chart itself ---------------- */}
      {(chart.sizes?.length ?? 0) > 0 && (
        <div className="flex flex-col gap-6 border-t border-black/10 pt-8 dark:border-white/10">
          <h3 className="text-sm tracking-[0.2em]">SIZE CHART</h3>

          <div className="flex flex-wrap items-end gap-x-4 gap-y-5 sm:gap-x-8">
            {/* Both corrections re-pick the size instantly and for free: the
                chart's numbers are already stored and only the assumption
                about what they mean has moved. */}
            <SelectField
              label="GARMENT"
              value={chart.garmentType}
              onChange={onGarmentType}
              options={GARMENT_OPTIONS}
            />
            <SelectField
              label="MEASUREMENTS"
              value={chart.measurementBasis ?? "GARMENT"}
              onChange={onBasis}
              options={[
                { value: "GARMENT", label: "GARMENT" },
                { value: "BODY", label: "BODY" },
              ]}
            />
            <DoublingNote chart={chart} />
          </div>

          <ReadTable
            chart={chart}
            imperial={imperial}
            highlight={fit.status === "OK" ? fit.recommendedSize : undefined}
            notes={fit.status === "OK" ? fit.sizeNotes : undefined}
          />
        </div>
      )}

      {/* Chart-level actions, kept to the end because that's what they are:
          everything above is about the fit, these two are about the chart as
          an object. */}
      <div className="mt-auto flex items-center gap-6 border-t border-black/10 pt-5 dark:border-white/10">
        {/* Saving keeps the measurements that were read off the image — not
            the size it recommends, which is worked out fresh from your stats
            every time this page loads. */}
        {chart.saved ? (
          <span className="text-[11px] tracking-[0.15em] text-black/30 dark:text-white/30">
            SAVED
          </span>
        ) : (
          <button
            onClick={onSave}
            disabled={(chart.sizes?.length ?? 0) === 0}
            className="rounded-full border border-black/25 px-4 py-1.5 text-[11px] tracking-[0.15em] transition-colors duration-200 hover:border-black hover:bg-black hover:text-white disabled:opacity-40 disabled:hover:border-black/25 disabled:hover:bg-transparent disabled:hover:text-current dark:border-white/30 dark:hover:border-white dark:hover:bg-white dark:hover:text-black"
          >
            SAVE CHART
          </button>
        )}
        <button
          onClick={onDelete}
          className="text-[11px] tracking-[0.15em] text-black/40 transition-colors duration-200 hover:text-red-500 dark:text-white/40"
        >
          DELETE CHART
        </button>
      </div>
    </article>
  )
}

/** The chart switcher: a pill that opens the list of every chart you've added.
 *  Lives in the pane's title row rather than the header, so it sits with the
 *  chart it's switching away from. */
export function ChartSwitcher({
  charts,
  selectedId,
  open,
  onToggle,
  onSelect,
}: {
  charts: ChartRow[]
  selectedId: Id<"sizeCharts">
  open: boolean
  onToggle: () => void
  onSelect: (id: Id<"sizeCharts">) => void
}) {
  return (
    <div className="relative z-30 flex flex-col items-end">
      {/* Click-away, and it has to live HERE rather than at the page level.
          It used to be a sibling of the whole pane, and the menu was
          unclickable because of it: the pane carries animate-fade-in, a
          forwards-filled opacity animation creates a stacking context, and
          that context has z-index auto — so everything inside the pane,
          including this menu's z-30, was confined below a page-level catcher
          at z-20. Raising the menu's z-index could not fix it; the numbers
          were being compared in different contexts.

          Sitting inside the menu's own stacking context, the ordering is
          local: the catcher takes the default level and the toggle and the
          list sit above it. No ancestor can get between them. */}
      {open && (
        <button
          aria-hidden="true"
          tabIndex={-1}
          onClick={onToggle}
          className="fixed inset-0 cursor-default"
        />
      )}

      <button
        onClick={onToggle}
        aria-expanded={open}
        className="relative z-10 flex items-center gap-2 rounded-full border border-black/15 bg-white px-3.5 py-2 text-[10px] tracking-[0.15em] whitespace-nowrap text-black/50 transition-colors duration-200 hover:border-black/30 hover:text-black dark:border-white/15 dark:bg-neutral-900 dark:text-white/50 dark:hover:border-white/30 dark:hover:text-white"
      >
        <TagIcon />
        <span>ALL CHARTS</span>
        <span className="text-black/25 dark:text-white/25">·</span>
        <span>{charts.length}</span>
        <ChevronIcon open={open} />
      </button>

      {/* Scale-and-fade from the corner it hangs off, matching the SORT BY
          menu on the closet and outfits pages exactly — same 150ms, same
          ease, same scale-95, same always-mounted-but-inert-when-closed. This
          used to use the 0fr → 1fr row collapse the disclosures on this page
          use, which is the right animation for something that pushes content
          down and the wrong one for a menu that floats over it.

          Absolutely positioned so opening it can't resize the title row and
          shove the recommendation down the page. */}
      <div
        aria-hidden={!open}
        inert={!open}
        className={`absolute top-full right-0 z-10 mt-2 w-60 origin-top-right transition-all duration-150 ease-out ${
          open
            ? "scale-100 opacity-100"
            : "pointer-events-none scale-95 opacity-0"
        }`}
      >
        <ul className="overflow-hidden rounded-lg border border-black/10 bg-white shadow-lg dark:border-white/10 dark:bg-neutral-900">
          {charts.map((chart) => {
            const isSelected = chart._id === selectedId
            return (
              <li key={chart._id}>
                <button
                  onClick={() => onSelect(chart._id)}
                  className={`block w-full px-3.5 py-2.5 text-left text-[10px] tracking-[0.15em] transition-colors duration-150 ${
                    isSelected
                      ? "bg-black/[0.06] text-black dark:bg-white/10 dark:text-white"
                      : "text-black/60 hover:bg-black/[0.03] hover:text-black dark:text-white/60 dark:hover:bg-white/5 dark:hover:text-white"
                  }`}
                >
                  <span className="block truncate">
                    {[chart.brand, chart.label].filter(Boolean).join(" ") ||
                      garmentLabelFor(chart.garmentType)}
                  </span>
                  <span className="mt-1 block text-[9px] text-black/30 dark:text-white/30">
                    {garmentLabelFor(chart.garmentType)}
                    {chart.fit.status === "OK"
                      ? ` · ${chart.fit.recommendedSize}`
                      : ""}
                  </span>
                </button>
              </li>
            )
          })}
        </ul>
      </div>
    </div>
  )
}

/** A labelled pill select. The chevron is drawn rather than left to the
 *  browser, because a native one can't be styled and looks foreign here. */
export function SelectField({
  label,
  value,
  onChange,
  options,
}: {
  label: string
  value: string
  onChange: (value: string) => void
  options: { value: string; label: string }[]
}) {
  return (
    // grow + basis-0 on a phone: two of these then split the row evenly
    // rather than sizing to their longest option and wrapping the second one
    // onto a line of its own.
    <label className="flex grow basis-0 flex-col gap-2 sm:grow-0 sm:basis-auto">
      <span className="text-[10px] tracking-[0.2em] text-black/40 dark:text-white/40">
        {label}
      </span>
      <span className="relative inline-flex">
        <select
          value={value}
          onChange={(event) => onChange(event.target.value)}
          // h-11 on a phone: 44px is the smallest target you can hit
          // reliably with a thumb, and py-2 alone came to 34.
          className="h-11 w-full appearance-none rounded-full border border-black/15 bg-white py-2 pr-10 pl-4 text-xs tracking-[0.15em] transition-colors duration-200 hover:border-black/30 sm:h-auto sm:w-auto dark:border-white/15 dark:bg-neutral-900 dark:text-white dark:hover:border-white/30"
        >
          {options.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
        <span className="pointer-events-none absolute top-1/2 right-3.5 -translate-y-1/2 text-black/40 dark:text-white/40">
          <ChevronIcon open={false} />
        </span>
      </span>
    </label>
  )
}

/** Names the columns whose figures are double what the image shows, if any.
 *  Sits beside the controls rather than under the table because it explains a
 *  number you are about to read, not one you have already read. */
export function DoublingNote({ chart }: { chart: ChartRow }) {
  const names = useMemo(() => {
    const found: string[] = []
    for (const size of chart.sizes ?? []) {
      for (const measurement of size.measurements ?? []) {
        if (measurement.doubled && !found.includes(measurement.name))
          found.push(measurement.name)
      }
    }
    return found
  }, [chart.sizes])

  if (names.length === 0) return null
  return (
    <p className="max-w-sm text-[10px] leading-relaxed tracking-[0.12em] text-black/40 sm:border-l sm:border-black/10 sm:pl-8 dark:text-white/40 dark:sm:border-white/10">
      {names.map(measurementLabel).join(" AND ")} MEASUREMENTS ARE DOUBLED FROM
      THE HALF-WIDTH PRINTED ON THE CHART.
    </p>
  )
}

// The numbers that produced the answer. Always visible rather than hidden
// behind a disclosure: a recommendation you can't check is one you have to
// take on trust, and chart reading is the step most likely to be wrong in a
// way only the person holding the garment can spot.
//
// Every row opens. The recommendation tells you about one size; the question
// it leaves unanswered is what you'd be getting if you picked a different one,
// and that answer is a click away rather than a calculation you do yourself.
export function ReadTable({
  chart,
  imperial,
  highlight,
  notes,
}: {
  chart: ChartRow
  imperial: boolean
  highlight?: string
  notes?: { label: string; note: string }[]
}) {
  const [openLabel, setOpenLabel] = useState<string | null>(null)

  const columns = useMemo(() => {
    const seen: string[] = []
    for (const size of chart.sizes ?? []) {
      for (const measurement of size.measurements ?? []) {
        if (!seen.includes(measurement.name)) seen.push(measurement.name)
      }
    }
    return seen
  }, [chart.sizes])

  const noteFor = useMemo(() => {
    const map: Record<string, string> = {}
    for (const entry of notes ?? []) map[entry.label] = entry.note
    return map
  }, [notes])

  // A phone fits SIZE and two measurements. Past that the choice is between
  // columns too narrow to read and a table wider than the screen, and a table
  // you scroll sideways is the one that still answers the question. Two
  // columns or fewer get no floor at all, so the common case never scrolls.
  // Static strings, not a computed width: Tailwind reads the source, so a
  // class built at runtime isn't in the stylesheet.
  const mobileFloor =
    columns.length >= 4
      ? "max-sm:min-w-[32rem]"
      : columns.length === 3
        ? "max-sm:min-w-[26rem]"
        : ""

  return (
    <div className="overflow-x-auto">
      {/* w-full WITHOUT min-w-max, so the columns divide the pane evenly
          instead of each shrinking to its own content and huddling against
          the left edge. min-w gives the whole table a floor instead, and the
          wrapper scrolls below it. The SIZE column is held wide because it
          carries the RECOMMENDED chip. */}
      <table className={`w-full table-fixed text-sm sm:min-w-[34rem] ${mobileFloor}`}>
        <thead>
          <tr className="text-[10px] tracking-[0.2em] text-black/40 dark:text-white/40">
            <th className="w-[38%] py-2 pl-4 text-left font-normal sm:w-[30%]">
              SIZE
            </th>
            {columns.map((column) => (
              <th key={column} className="py-2 text-left font-normal">
                {measurementLabel(column)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {(chart.sizes ?? []).map((size) => {
            const isRecommended = size.label === highlight
            const note = noteFor[size.label]
            const isOpen = openLabel === size.label

            // On a phone the recommended row is a rounded band. A <tr> can't
            // take a border-radius, so below 640px the fill moves off the row
            // and onto its cells, and the outer two round their corners. The
            // bottom corners square off while the note underneath is open, so
            // the band runs on into it unbroken. All max-sm: — from 640px up
            // the row carries the fill exactly as it did.
            const band = isRecommended
              ? "max-sm:bg-black/[0.05] dark:max-sm:bg-white/[0.07]"
              : ""
            const bandClosed = !(note && isOpen)
            const firstCorner = isRecommended
              ? bandClosed
                ? "max-sm:rounded-l"
                : "max-sm:rounded-tl"
              : ""
            const lastCorner = isRecommended
              ? bandClosed
                ? "max-sm:rounded-r"
                : "max-sm:rounded-tr"
              : ""

            return (
              <Fragment key={size.label}>
                <tr
                  // role/tabIndex rather than a real <button>: a button can't
                  // wrap table cells, and splitting the row into one button
                  // per cell would read as five controls to a screen reader
                  // where there is one.
                  role={note ? "button" : undefined}
                  tabIndex={note ? 0 : undefined}
                  aria-expanded={note ? isOpen : undefined}
                  onClick={
                    note
                      ? () => setOpenLabel(isOpen ? null : size.label)
                      : undefined
                  }
                  onKeyDown={
                    note
                      ? (event) => {
                          if (event.key !== "Enter" && event.key !== " ")
                            return
                          event.preventDefault()
                          setOpenLabel(isOpen ? null : size.label)
                        }
                      : undefined
                  }
                  className={`transition-colors duration-150 ${
                    note ? "cursor-pointer" : ""
                  } ${
                    isRecommended
                      ? "sm:bg-black/[0.05] dark:sm:bg-white/[0.07]"
                      : `border-t border-black/[0.06] dark:border-white/[0.06] ${
                          note
                            ? "hover:bg-black/[0.03] dark:hover:bg-white/[0.04]"
                            : ""
                        }`
                  }`}
                >
                  {/* h-13 is a minimum on a table cell, not a cap: ordinary
                      rows come out at 52px, which is a thumb, and the
                      recommended row is free to be taller than that for the
                      chip it carries. The laptop keeps the rows it had. */}
                  <td className={`h-13 py-3 pl-4 sm:h-auto ${band} ${firstCorner}`}>
                    {/* One row of three on a laptop. On a phone, a small grid
                        instead: the size and its chevron on the first line and
                        RECOMMENDED pinned to a line of its own underneath,
                        sized to its text. The previous version broke the line
                        with a full-width flex basis, which also stretched the
                        chip right across the cell and into the CHEST column. */}
                    <span className="flex flex-wrap items-center gap-x-2 gap-y-1 max-sm:grid max-sm:grid-cols-[auto_auto_1fr] sm:gap-x-3">
                      <span className="tracking-[0.15em]">{size.label}</span>
                      {isRecommended && (
                        <span className="rounded-full border border-black/20 px-2 py-0.5 text-[9px] tracking-[0.15em] max-sm:col-span-full max-sm:row-start-2 max-sm:justify-self-start dark:border-white/25">
                          RECOMMENDED
                        </span>
                      )}
                      {note && (
                        <span className="text-black/25 dark:text-white/25">
                          <ChevronIcon open={isOpen} />
                        </span>
                      )}
                    </span>
                  </td>
                  {columns.map((column, columnIndex) => {
                    const measurement = size.measurements?.find(
                      (m) => m.name === column,
                    )
                    // The stored figure and the printed one disagree in
                    // exactly two situations: a half-measure that was
                    // doubled, and a chart printed in the unit you aren't
                    // reading in. Those are the cells where "but the image
                    // says 23.5" is a fair question, so those are the cells
                    // that carry the answer. Everywhere else the number on
                    // screen IS the number on the chart and a tooltip
                    // repeating it would only be something to read out.
                    const printedDiffers =
                      measurement?.doubled === true ||
                      (chart.chartUnit ?? "CM") !== (imperial ? "IN" : "CM")
                    const printed =
                      printedDiffers && typeof measurement?.printedValue === "number"
                        ? `Chart prints ${trim(measurement.printedValue)}${
                            (chart.chartUnit ?? "CM") === "IN" ? '"' : "cm"
                          }`
                        : undefined
                    return (
                      <td
                        key={column}
                        title={printed}
                        className={`h-13 py-3 tabular-nums sm:h-auto ${band} ${
                          columnIndex === columns.length - 1 ? lastCorner : ""
                        }`}
                      >
                        {formatLength(measurement?.value, imperial)}
                      </td>
                    )
                  })}
                </tr>

                {note && (
                  <tr
                    className={
                      isRecommended
                        ? "sm:bg-black/[0.05] dark:sm:bg-white/[0.07]"
                        : undefined
                    }
                  >
                    <td
                      colSpan={columns.length + 1}
                      className={
                        isRecommended
                          ? "p-0 max-sm:rounded-b max-sm:bg-black/[0.05] dark:max-sm:bg-white/[0.07]"
                          : "p-0"
                      }
                    >
                      {/* Same 0fr → 1fr collapse as every other disclosure on
                          the page. It has to sit inside the cell rather than
                          on the row itself, because a <tr> can't be a grid
                          without dropping out of the table layout and taking
                          the column alignment with it. */}
                      <div
                        className="grid transition-all duration-300 ease-out"
                        style={{ gridTemplateRows: isOpen ? "1fr" : "0fr" }}
                      >
                        <div className="overflow-hidden">
                          <p className="sentence max-w-2xl pb-4 pl-4 text-black/55 dark:text-white/55">
                            {note}
                          </p>
                        </div>
                      </div>
                    </td>
                  </tr>
                )}
              </Fragment>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}
