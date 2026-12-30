import { useState, type ReactNode } from "react"
import type { FunctionReturnType } from "convex/server"
import { api } from "@/convex/_generated/api"
import { ChevronRightIcon } from "@/components/icons"
import { WHEN_TO_APPLY_CATEGORIES } from "./fragrance"
import { ChevronIcon, detailsNote, PieceTile, type ClosetPiece } from "./parts"
import { colorWords, formatDate, shadeHex } from "./pieceInfo"

// What's under each of the piece page's three tabs: DETAILS, STYLING and
// ANALYTICS. A fragrance has notes, how it performs and when to wear it where
// clothes have their fit, material, colours and what goes with them.
//
// A label over what it says, with a line between each. Clothes have two side
// by side with a line between them, and round buttons, like the BUILD OUTFIT
// under them; a fragrance has neither.

type Item = NonNullable<FunctionReturnType<typeof api.items.getItem>>

const line = "border-black/15 dark:border-white/20"
const label = "text-[10.5px] leading-[14px] tracking-[0.13em] text-black/50 lg:text-[12px] lg:leading-4 dark:text-white/50"
const says = "text-[12.5px] leading-[17px] tracking-[0.045em] lg:text-[14px] lg:leading-5"
const heading = "text-[12px] leading-4 tracking-[0.19em] lg:text-[13.5px]"
const quiet = "text-black/50 transition-colors hover:text-black dark:text-white/50 dark:hover:text-white"

/** An outlined button across the foot of a tab. */
export function WideButton({
  round,
  children,
  ...button
}: { round: boolean; children: ReactNode } & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type="button"
      {...button}
      className={`-mx-1 mt-5 flex h-[42px] w-[calc(100%+0.5rem)] items-center justify-center border text-[11.5px] tracking-[0.2em] transition-colors disabled:opacity-50 lg:mx-0 lg:h-[46px] lg:w-full ${
        round
          ? "rounded-full border-black/25 hover:border-black/50 dark:border-white/30 dark:hover:border-white/60"
          : "rounded-[13px] border-black/70 hover:border-black dark:border-white/80 dark:hover:border-white"
      }`}
    >
      {children}
    </button>
  )
}

function Fact({ name, children }: { name: string; children: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <dt className={label}>{name}</dt>
      <dd className={`${says} [overflow-wrap:anywhere]`}>{children}</dd>
    </div>
  )
}

/** One of them on a line of its own. */
const Row = ({ name, children }: { name: string; children: ReactNode }) => (
  <div className={`border-b py-[11px] ${line}`}>
    <Fact name={name}>{children}</Fact>
  </div>
)

/** Two side by side, or the one there is. */
function Pair({ children, split }: { children: ReactNode[]; split: boolean }) {
  const [first, second] = children.filter(Boolean)
  if (!first) return null
  return (
    <div className={`grid border-b ${split ? "pb-[18px]" : "pb-4"} ${line} ${second ? "grid-cols-2" : ""}`}>
      <div className={second ? "pr-3" : ""}>{first}</div>
      {second && <div className={split ? `border-l pl-[18px] ${line}` : "pl-3"}>{second}</div>}
    </div>
  )
}

/** Some of the pieces it goes with, named or not. */
function Tiles({ pieces, named, flies, from }: { pieces: ClosetPiece[]; named: boolean; flies: boolean; from: string }) {
  return (
    <div className="mt-3.5 grid grid-cols-3 gap-x-2.5 gap-y-4 lg:gap-x-[15px] lg:gap-y-[18px]">
      {pieces.map((piece) => (
        <PieceTile key={piece._id} piece={piece} named={named} flies={flies} from={from} />
      ))}
    </div>
  )
}
const TILES = 3
const NOTHING_TO_PAIR = "Nothing in your closet in these colors yet."

export function DetailsTab({
  item,
  fragrance,
  colors,
  pairs,
  flies,
  from,
  onViewAll,
  analyze,
}: {
  item: Item
  fragrance: boolean
  // The piece's own colours, the main one first.
  colors: { name: string; hex: string }[]
  // The closet's pieces in the colours that go with it, best first; undefined
  // until they're here.
  pairs: ClosetPiece[] | undefined
  // Whether their photos fly to their pages, and the page those come back to.
  flies: boolean
  from: string
  onViewAll: () => void
  // ANALYZE WITH AI, for a piece that hasn't been.
  analyze: ReactNode
}) {
  const analyzed = item.analyzedAt !== undefined
  const about = item.description && <About text={item.description} />

  if (fragrance) {
    return (
      <>
        <dl>
          <Pair split={false}>
            {[
              item.projection && <Fact name="PROJECTION">{item.projection}</Fact>,
              item.longevity && <Fact name="LONGEVITY">{item.longevity}</Fact>,
            ]}
          </Pair>
          {(["top", "middle", "base"] as const).map((tier) => {
            const notes = item.fragranceNotes?.[tier] ?? []
            // Not every fragrance is one AI knows the notes of.
            if (notes.length === 0 && !analyzed) return null
            return (
              <Row key={tier} name={`${tier} NOTES`}>
                {notes.length > 0 ? notes.join(", ") : <span className={detailsNote}>Not known. Add them in Edit.</span>}
              </Row>
            )
          })}
        </dl>
        {analyze}
        {about}
      </>
    )
  }

  const fit = (item.silhouette ?? "").split(",").map((part) => part.trim()).filter(Boolean)
  const material = item.material?.trim()
  return (
    <>
      <dl>
        <Pair split>
          {[
            fit.length > 0 && <Fact name="FIT">{fit.join(" · ")}</Fact>,
            material && <Fact name="MATERIAL">{material}</Fact>,
          ]}
        </Pair>
        {(colors.length > 0 || item.size) && (
          <div className={`border-b pt-[15px] pb-[17px] ${line} ${fit.length === 0 && !material ? "pt-0" : ""} ${colors.length > 0 && item.size ? "grid grid-cols-2" : ""}`}>
            {colors.length > 0 && (
              <div className="flex flex-col gap-2">
                <dt className={label}>{colors.length > 1 ? "COLORS" : "COLOR"}</dt>
                <dd className="flex flex-col gap-2.5">
                  {colors.map((color, i) => (
                    <span key={color.name} className={`flex items-center gap-3 ${says}`}>
                      <Dot hex={i === 0 ? shadeHex(color.hex, item.colorShade) : color.hex} />
                      {colorWords(color.name, i === 0 ? item.colorShade : undefined)}
                    </span>
                  ))}
                </dd>
              </div>
            )}
            {item.size && (
              <div className={colors.length > 0 ? `border-l pl-[18px] ${line}` : ""}>
                <Fact name="SIZE">{item.size}</Fact>
              </div>
            )}
          </div>
        )}
      </dl>
      {analyze}
      {analyzed && (
        <section aria-labelledby="style-with-tab" className="mt-5">
          <div className="flex items-center justify-between gap-4">
            <h3 id="style-with-tab" className={heading}>
              STYLE WITH
            </h3>
            {pairs !== undefined && pairs.length > 0 && (
              <button type="button" onClick={onViewAll} className={`-my-3 -mr-1 flex items-center gap-1.5 py-3 text-[11px] tracking-[0.16em] ${quiet}`}>
                VIEW ALL
                <ChevronRightIcon className="h-4 w-4" />
              </button>
            )}
          </div>
          {!item.complementaryColors?.length ? (
            <p className={`mt-3 ${detailsNote}`}>No colors to pair it with yet.</p>
          ) : pairs === undefined ? null : pairs.length > 0 ? (
            <Tiles pieces={pairs.slice(0, TILES)} named={false} flies={flies} from={from} />
          ) : (
            <p className={`mt-3 ${detailsNote}`}>{NOTHING_TO_PAIR}</p>
          )}
        </section>
      )}
      {about}
    </>
  )
}

function Dot({ hex }: { hex: string }) {
  return (
    <span
      aria-hidden
      className="h-[22px] w-[22px] shrink-0 rounded-full border border-black/15 dark:border-white/20"
      style={{ backgroundColor: hex }}
    />
  )
}

/** What analysis wrote about the piece: two lines of it, and READ MORE for the rest. */
function About({ text }: { text: string }) {
  const [open, setOpen] = useState(false)
  const [cut, setCut] = useState(false)
  // Whether two lines are enough depends on how wide it is.
  const [measure] = useState(() => (words: HTMLParagraphElement | null) => {
    if (!words) return
    const resized = new ResizeObserver(() => setCut(words.scrollHeight > words.clientHeight + 1))
    resized.observe(words)
    return () => resized.disconnect()
  })
  return (
    <section aria-labelledby="about-piece" className="mt-6">
      <h3 id="about-piece" className={label}>
        ABOUT
      </h3>
      <p ref={measure} className={`sentence mt-2 text-[13.5px] leading-[1.45] lg:text-[15px] ${open ? "" : "line-clamp-2"}`}>
        {text}
      </p>
      {(cut || open) && (
        <button
          type="button"
          onClick={() => setOpen(!open)}
          aria-expanded={open}
          className={`-mb-3 flex items-center gap-2 py-3 text-[11px] tracking-[0.16em] ${quiet}`}
        >
          {open ? "READ LESS" : "READ MORE"}
          <ChevronIcon direction="right" className={`h-3.5 w-3.5 transition-transform duration-200 ${open ? "-rotate-90" : ""}`} />
        </button>
      )}
    </section>
  )
}

export function StylingTab({
  item,
  fragrance,
  pairs,
  flies,
  from,
  all,
  onAll,
  onEdit,
}: {
  item: Item
  fragrance: boolean
  pairs: ClosetPiece[] | undefined
  flies: boolean
  from: string
  // Whether every piece it goes with is on show, or the first few.
  all: boolean
  onAll: (all: boolean) => void
  // EDIT STYLING, for a fragrance.
  onEdit: () => void
}) {
  if (fragrance) {
    return (
      <>
        <dl className="-mt-3">
          {WHEN_TO_APPLY_CATEGORIES.map(({ key, label: name }) => (
            <Row key={key} name={name}>
              {item.whenToApply?.[key]?.join(" · ") || <span className={detailsNote}>{item.whenToApply ? "None picked." : "Not analyzed yet."}</span>}
            </Row>
          ))}
        </dl>
        <WideButton round={false} onClick={onEdit}>
          EDIT STYLING
        </WideButton>
      </>
    )
  }

  const colors = item.complementaryColors ?? []
  return (
    <>
      <h3 className={heading}>COLOR PAIRS</h3>
      {colors.length === 0 ? (
        <p className={`mt-3 ${detailsNote}`}>{item.analyzedAt ? "No colors to pair it with yet." : "Not analyzed yet."}</p>
      ) : (
        <ul className="mt-2">
          {colors.map((color) => (
            <li key={color.name} className={`flex items-center gap-3.5 border-b py-[7px] text-[11.5px] leading-4 tracking-[0.1em] lg:py-[10px] lg:text-[13px] ${line}`}>
              <Dot hex={color.hex} />
              <span className="flex-1">{color.name}</span>
              {color.tier && <span className="text-[10.5px] tracking-[0.15em] text-black/50 lg:text-[12px] dark:text-white/50">{color.tier}</span>}
            </li>
          ))}
        </ul>
      )}

      {colors.length > 0 && pairs !== undefined && (
        <section aria-labelledby={FROM_WARDROBE} className="mt-6">
          <h3 id={FROM_WARDROBE} className={`flex scroll-mt-4 items-baseline justify-between ${heading}`}>
            FROM YOUR WARDROBE
            {pairs.length > 0 && <span className="text-[12px] tracking-[0.1em] text-black/50 dark:text-white/50">{pairs.length}</span>}
          </h3>
          {pairs.length > 0 ? (
            <Tiles pieces={all ? pairs : pairs.slice(0, TILES)} named flies={flies} from={from} />
          ) : (
            <p className={`mt-3 ${detailsNote}`}>{NOTHING_TO_PAIR}</p>
          )}
          {pairs.length > TILES && (
            <button
              type="button"
              onClick={() => onAll(!all)}
              aria-expanded={all}
              className={`mx-auto mt-3 flex items-center gap-2 py-3 text-[11px] tracking-[0.16em] ${quiet}`}
            >
              {all ? "SHOW LESS" : `VIEW ALL ${pairs.length} PIECES`}
              <ChevronIcon direction="right" className={`h-3.5 w-3.5 transition-transform duration-200 ${all ? "-rotate-90" : ""}`} />
            </button>
          )}
        </section>
      )}
    </>
  )
}

/** The id of the heading VIEW ALL goes to. */
export const FROM_WARDROBE = "from-your-wardrobe"

export function AnalyticsTab({ item, fragrance, analyze }: { item: Item; fragrance: boolean; analyze: ReactNode }) {
  const number = `mt-2 leading-none tracking-[0.02em] ${fragrance ? "text-[17px]" : "text-[27px]"}`
  return (
    <>
      <dl>
        <Pair split={!fragrance}>
          {[
            <div key="worn">
              <dt className={label}>TIMES WORN</dt>
              <dd className={number}>{item.timesWorn ?? 0}</dd>
            </div>,
            <div key="price">
              <dt className={label}>PURCHASE PRICE</dt>
              <dd className={item.itemValue ? `${number} [overflow-wrap:anywhere]` : `mt-2.5 ${detailsNote}`}>{item.itemValue ?? "Not set"}</dd>
            </div>,
          ]}
        </Pair>
        {[
          ["DATE ADDED", formatDate(item.createdAt)],
          ["LAST ANALYZED", item.analyzedAt ? formatDate(item.analyzedAt) : "NOT YET"],
        ].map(([name, when]) => (
          <div key={name} className={`flex items-baseline justify-between gap-6 border-b py-[11.5px] ${line}`}>
            <dt className={label}>{name}</dt>
            <dd className={says}>{when}</dd>
          </div>
        ))}
      </dl>
      {analyze}
    </>
  )
}
