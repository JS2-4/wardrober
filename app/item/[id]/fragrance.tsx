import { useState, type ReactNode } from "react"

// A fragrance's panel on the piece page, in place of the garment details:
// its notes, how it performs and WHEN TO APPLY it.

// Fragrances get a different info panel entirely — NOTES / PERFORMANCE /
// WHEN TO APPLY instead of SILHOUETTE / COLOR(S) / MATERIAL, none of which
// describe a scent. Kept in sync with wantsFragranceProfile in
// convex/analyze.ts, which decides whether that data gets generated at all.
export function isFragrance(category?: string | null, subcategory?: string | null): boolean {
  return category === "ACCESSORIES" && subcategory === "FRAGRANCES"
}

// The full option list behind each WHEN TO APPLY row. The AI stores only its
// SELECTED options (see whenToApply in convex/schema.ts); these are what the
// row reveals underneath them when expanded, so you can see what wasn't
// picked as well as what was.
//
// MUST stay in sync with FRAGRANCE_WHEN_CATEGORIES in convex/analyze.ts —
// same keys, same option strings. Selections are matched against this list by
// exact string equality (the analyzer stores the canonical spelling for that
// reason), so a drift between the two files shows up as an option that never
// renders as selected.
export const WHEN_TO_APPLY_CATEGORIES: {
  key: "timeOfDay" | "season" | "temperature" | "setting" | "outfit"
  label: string
  options: string[]
}[] = [
  {
    key: "timeOfDay",
    label: "TIME OF DAY",
    options: ["Morning", "Afternoon", "Late Afternoon", "Evening", "Night", "All Day"],
  },
  { key: "season", label: "SEASON", options: ["Spring", "Summer", "Fall", "Winter"] },
  { key: "temperature", label: "TEMPERATURE", options: ["Hot", "Warm", "Mild", "Cool", "Cold"] },
  {
    key: "setting",
    label: "SETTING",
    options: [
      "Everyday",
      "School / Work",
      "Casual",
      "Date",
      "Formal",
      "Going Out",
      "Party / Nightlife",
      "Outdoor",
    ],
  },
  {
    key: "outfit",
    label: "OUTFIT",
    options: [
      "Minimal",
      "Streetwear",
      "Smart Casual",
      "Formal",
      "Elevated Casual",
      "Workwear",
      "Rugged",
      "Sporty",
      "Preppy",
      "Relaxed",
      "Luxury",
      "Dark / Edgy",
      "Avant-Garde",
      "Clean / Refined",
    ],
  },
]

// Line-art glyph per WHEN TO APPLY category. Same drawing language as the
// chevrons and header icons already in the app (24-unit viewBox, no fill,
// currentColor stroke) so they sit at the same weight as everything else
// rather than reading as imported iconography.
export const WHEN_TO_APPLY_ICONS: Record<string, ReactNode> = {
  timeOfDay: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 2" />
    </>
  ),
  season: (
    <>
      <rect x="3" y="5" width="18" height="16" rx="2" />
      <path d="M8 3v4M16 3v4M3 10h18" />
    </>
  ),
  temperature: <path d="M14 14.76V5a2 2 0 10-4 0v9.76a4 4 0 104 0z" />,
  setting: (
    <>
      <path d="M12 21s7-6.2 7-11a7 7 0 10-14 0c0 4.8 7 11 7 11z" />
      <circle cx="12" cy="10" r="2.5" />
    </>
  ),
  outfit: <path d="M12 7a2.5 2.5 0 112.5 2.5c-1.5 0-2.5.8-2.5 2M12 11.5 3.5 17.2A1.5 1.5 0 004.4 20h15.2a1.5 1.5 0 00.9-2.8L12 11.5z" />,
}

export function WhenToApplyIcon({ categoryKey }: { categoryKey: string }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="h-3.5 w-3.5 shrink-0"
    >
      {WHEN_TO_APPLY_ICONS[categoryKey]}
    </svg>
  )
}

// One option inside an expanded category. A filled check marks a pick and a
// hollow ring marks one that wasn't chosen — which is more informative than
// just dimming the text, because it shows the option was CONSIDERED and
// passed over rather than simply being absent from a list.
export function WhenToApplyOption({ label, selected }: { label: string; selected: boolean }) {
  return (
    <span
      className={`flex items-center gap-2 ${
        selected ? "" : "text-black/30 dark:text-white/30"
      }`}
    >
      <span
        className={`flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-full ${
          selected
            ? "bg-black dark:bg-white"
            : "border border-black/15 dark:border-white/15"
        }`}
      >
        {selected && (
          <svg
            xmlns="http://www.w3.org/2000/svg"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="3.5"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="h-2 w-2 text-white dark:text-black"
          >
            <path d="M20 6L9 17l-5-5" />
          </svg>
        )}
      </span>
      <span className="uppercase">{label}</span>
    </span>
  )
}

// One collapsible WHEN TO APPLY row.
//
// Collapsed it shows just the icon, label and the AI's picks — which is the
// whole point: the panel has five of these and printing every option by
// default would bury the recommendation in a wall of text. The picks stay
// visible in BOTH states, so expanding adds context rather than replacing
// what you were already reading.
//
// Expansion is CONTROLLED from the panel rather than held here, so the single
// SHOW MORE / SHOW LESS control at the bottom and the per-row chevrons can
// drive the same state instead of fighting over two competing sources of
// truth. "Expand all" is then literally every row's own expanded flag set at
// once, which is why the two never disagree about what's open.
//
// The open/close animation uses the grid-template-rows 0fr -> 1fr trick
// (same one the subcategory filter row on the closet page uses) rather than
// animating height, because the content's height isn't known ahead of time
// and `height: auto` isn't animatable. The grid row resolves to the content's
// natural height, and 0fr/1fr interpolate, so it slides instead of snapping —
// and because it's a real layout collapse rather than an overlay, only the
// rows below this one move. Nothing above it shifts.
export function WhenToApplyRow({
  categoryKey,
  label,
  options,
  selected,
  expanded,
  onToggle,
}: {
  categoryKey: string
  label: string
  options: string[]
  selected: string[]
  expanded: boolean
  onToggle: () => void
}) {
  const selectedSet = new Set(selected)

  return (
    <div className="border-b border-hairline">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={expanded}
        className="flex w-full items-center justify-between gap-4 py-2 text-left"
      >
        <span className="flex items-center gap-2.5">
          <span className="text-black/30 dark:text-white/30">
            <WhenToApplyIcon categoryKey={categoryKey} />
          </span>
          {/* The picks line is shown ONLY while collapsed. Once the row is
              open, the very same selections are visible below as the ticked
              options, so keeping the summary would state them twice — and the
              checkmarks say it better, since they show what was passed over as
              well as what was chosen. Collapsing restores it, which is what
              makes the collapsed row still worth reading at a glance.

              Driven by `expanded` rather than by the SHOW MORE button, so a
              row opened by its own chevron behaves identically to one opened
              by SHOW MORE — the two controls share one state, so there's only
              ever one rule here. */}
          <span className="flex flex-col gap-0.5">
            <span className="text-black/40 dark:text-white/40">{label}</span>
            {!expanded && (
              <span className="uppercase">
                {selected.length > 0 ? selected.join(" · ") : "Not analyzed yet"}
              </span>
            )}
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
          className={`h-2.5 w-2.5 shrink-0 text-black/40 transition-transform duration-200 dark:text-white/40 ${
            expanded ? "rotate-90" : ""
          }`}
        >
          <path d="M9 6l6 6-6 6" />
        </svg>
      </button>

      <div
        className={`grid overflow-hidden transition-[grid-template-rows] duration-200 ease-out ${
          expanded ? "grid-rows-[1fr]" : "grid-rows-[0fr]"
        }`}
      >
        <div className="overflow-hidden">
          {/* Options wrap into columns rather than stacking in one tall
              list. OUTFIT alone has 14 of them, so a single column would add
              14 lines to the panel and make "expand all" unreadably long;
              in columns the same content costs about five. */}
          <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 pb-3 pl-6 sm:grid-cols-3">
            {options.map((option) => (
              <WhenToApplyOption
                key={option}
                label={option}
                selected={selectedSet.has(option)}
              />
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}

// The whole fragrance analytics panel: NOTES and PERFORMANCE side by side,
// then the WHEN TO APPLY rows.
//
// NOTES and PERFORMANCE share a row because both are short — stacking them
// would spend twice the vertical space to display the same handful of words,
// and this page's whole constraint is adding information without adding
// scrolling. They collapse to stacked on a narrow window, where two columns
// would squeeze the note lists into unreadable slivers.
export function FragrancePanel({
  notes,
  projection,
  longevity,
  whenToApply,
  analyzed,
}: {
  notes?: { top: string[]; middle: string[]; base: string[] } | null
  projection?: string | null
  longevity?: string | null
  whenToApply?: Record<string, string[]> | null
  analyzed: boolean
}) {
  // One shared source of truth for what's open (see WhenToApplyRow): a row's
  // own chevron toggles just its key, SHOW MORE fills the set, SHOW LESS
  // empties it. Because both write to the same place, opening every row by
  // hand leaves the footer reading SHOW LESS, which is what it should say.
  const [expandedKeys, setExpandedKeys] = useState<string[]>([])
  const allExpanded = expandedKeys.length === WHEN_TO_APPLY_CATEGORIES.length

  const toggleKey = (key: string) =>
    setExpandedKeys((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]
    )

  const toggleAll = () =>
    setExpandedKeys(allExpanded ? [] : WHEN_TO_APPLY_CATEGORIES.map((c) => c.key))

  const noteTiers = [
    ["TOP", notes?.top],
    ["MIDDLE", notes?.middle],
    ["BASE", notes?.base],
  ] as const

  // Distinguishes "hasn't run yet" from "ran, and honestly didn't know this
  // fragrance's pyramid" — the second is now a real outcome rather than a
  // gap (see resolveFragranceProfile in convex/analyze.ts), and calling it
  // "Not analyzed yet" would misreport it as work still pending. The edit
  // menu is named because that's the actual fix available to the reader.
  const missingNotesLabel = analyzed ? "Not identified — add in EDIT" : "Not analyzed yet"

  return (
    /* gap-8 between the panel's two blocks, one step up from the gap-6 used
       inside them. It drops WHEN TO APPLY and everything below it by 8px —
       enough to separate the fixed facts at the top from the interactive rows
       underneath, without opening a gap that reads as a missing section. */
    <div className="flex flex-col gap-8 text-xs tracking-widest">
      <div className="grid gap-6 md:grid-cols-2 md:gap-8">
        <div className="flex flex-col gap-2">
          <span className="text-black/60 dark:text-white/60">NOTES</span>
          {noteTiers.map(([label, tierNotes]) => (
            <div
              key={label}
              className="flex flex-col gap-0.5 border-b border-hairline py-2"
            >
              <span className="text-black/40 dark:text-white/40">{label}</span>
              <span
                className={`uppercase ${
                  tierNotes && tierNotes.length > 0 ? "" : "text-black/30 dark:text-white/30"
                }`}
              >
                {tierNotes && tierNotes.length > 0 ? tierNotes.join(", ") : missingNotesLabel}
              </span>
            </div>
          ))}
        </div>

        {/* The single vertical hairline separating the two blocks — kept
            because it's what makes them read as two columns rather than one
            run-on grid, and dropped below md where they stack and it would
            sit in the middle of nothing. */}
        <div className="flex flex-col gap-2 md:border-l md:border-hairline md:pl-8">
          <span className="text-black/60 dark:text-white/60">PERFORMANCE</span>
          {/* PROJECTION first, then LONGEVITY. The left slot used to hold
              PROJECTION TIME — how long the scent keeps throwing — which is a
              real figure but a specialist one; longevity is what people
              actually quote about a fragrance.

              Note the swap changed the VALUE as well as the label: relabelling
              the projection-duration number as "longevity" would have printed
              the wrong figure under the right word, which is precisely the
              conflation the analysis works to prevent. Projection time is
              still produced and validated against longevity, it just isn't
              displayed any more (see convex/schema.ts). */}
          <div className="grid grid-cols-2 gap-4">
            <div className="flex flex-col gap-0.5 border-b border-hairline py-2">
              <span className="text-black/40 dark:text-white/40">PROJECTION</span>
              <span className="uppercase">{projection ?? "Not analyzed yet"}</span>
            </div>
            <div className="flex flex-col gap-0.5 border-b border-hairline py-2">
              <span className="text-black/40 dark:text-white/40">LONGEVITY</span>
              <span className="uppercase">{longevity ?? "Not analyzed yet"}</span>
            </div>
          </div>
        </div>
      </div>

      <div className="flex flex-col gap-2">
        <span className="text-black/60 dark:text-white/60">WHEN TO APPLY</span>
        {WHEN_TO_APPLY_CATEGORIES.map((category) => (
          <WhenToApplyRow
            key={category.key}
            categoryKey={category.key}
            label={category.label}
            options={category.options}
            selected={whenToApply?.[category.key] ?? []}
            expanded={expandedKeys.includes(category.key)}
            onToggle={() => toggleKey(category.key)}
          />
        ))}

        <button
          type="button"
          onClick={toggleAll}
          aria-expanded={allExpanded}
          className="flex items-center justify-center gap-2 py-1 text-black/40 transition-colors duration-200 hover:text-black/70 dark:text-white/40 dark:hover:text-white/70"
        >
          {allExpanded ? "SHOW LESS" : "SHOW MORE"}
          <svg
            xmlns="http://www.w3.org/2000/svg"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            className={`h-2.5 w-2.5 shrink-0 transition-transform duration-200 ${
              allExpanded ? "rotate-180" : ""
            }`}
          >
            <path d="M6 9l6 6 6-6" />
          </svg>
        </button>
      </div>
    </div>
  )
}
