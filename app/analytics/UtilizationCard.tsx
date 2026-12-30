import { useEffect, useState, type ReactNode } from "react"
import { caption, CardAction, CountUp } from "./parts"
import { dayText, GRACE, type Grade, type Use, type WearPiece } from "./utilization"

// UTILIZATION SCORE, at the top of the analytics page: the grade in a ring
// that's as full as the closet's used, and the numbers it comes from
// (./utilization.ts). The ring's the one thing on the page with a colour, by
// the grade, and only the full part of it: grey till there is one.

// Each a shade deeper in light, to show as well on white.
const RING: Record<Grade, string> = {
  A: "stroke-[#4E9E70] dark:stroke-[#69B88A]",
  B: "stroke-[#8C9850] dark:stroke-[#B0BC75]",
  C: "stroke-[#B07F3A] dark:stroke-[#D1A05B]",
  D: "stroke-[#B95A5A] dark:stroke-[#C76B6B]",
}
const NEUTRAL = "stroke-black/40 dark:stroke-white/50"

const RADIUS = 54
const ROUND = 2 * Math.PI * RADIUS

function Ring({ percent, grade, delay }: { percent: number | null; grade: Grade | null; delay: number }) {
  // It fills as the page's bars grow (Bar, ./parts.tsx).
  const [grown, setGrown] = useState(false)
  useEffect(() => {
    const quiet = window.matchMedia("(prefers-reduced-motion: reduce)").matches
    const timer = setTimeout(() => setGrown(true), quiet ? 0 : delay)
    return () => clearTimeout(timer)
  }, [delay])
  const full = grown ? (percent ?? 0) / 100 : 0
  return (
    <span
      role="img"
      aria-label={percent === null ? "No score yet" : `${percent}% utilization${grade ? `, grade ${grade}` : ", no grade yet"}`}
      className="relative flex aspect-square w-[104px] shrink-0 items-center justify-center sm:w-[124px] lg:w-[132px]"
    >
      <svg viewBox="0 0 120 120" fill="none" strokeWidth="7" aria-hidden className="absolute inset-0 -rotate-90">
        <circle cx="60" cy="60" r={RADIUS} className="stroke-black/10 dark:stroke-white/20" />
        {percent !== null && percent > 0 && (
          <circle
            cx="60"
            cy="60"
            r={RADIUS}
            data-filled
            strokeDasharray={ROUND}
            strokeDashoffset={ROUND * (1 - full)}
            className={`transition-[stroke-dashoffset] duration-[900ms] ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none ${grade ? RING[grade] : NEUTRAL}`}
          />
        )}
      </svg>
      <span aria-hidden className={`leading-none ${grade ? "text-[44px] sm:text-[52px]" : "text-[26px] text-black/40 dark:text-white/45"}`}>
        {grade ?? "—"}
      </span>
    </span>
  )
}

const said = "text-[10px] leading-[1.6] tracking-[0.13em] sm:text-[11px]"

export function UtilizationCard({ use, delay, onView, className = "" }: { use: Use<WearPiece>; delay: number; onView: () => void; className?: string }) {
  const { state, percent, grade, worn, unworn, of, gradedFrom, fresh } = use
  const view = { label: "VIEW UTILIZATION", onClick: onView }
  const lines: Record<Use<WearPiece>["state"], { over?: string; about: ReactNode; action: { label: string; href?: string; onClick?: () => void } }> = {
    GRADED: { over: "LAST 60 DAYS", about: null, action: view },
    BUILDING: {
      over: "SINCE YOU STARTED",
      about: (
        <span className={`${caption} pt-1.5`}>
          BUILDING YOUR WEAR HISTORY.
          <br />
          {gradedFrom && `GRADED FROM ${dayText(gradedFrom)}.`}
        </span>
      ),
      action: view,
    },
    "NOT STARTED": {
      about: (
        <>
          <span className="text-[13px] leading-snug tracking-[0.12em] sm:text-[15px]">LOG YOUR FIRST OUTFIT</span>
          <span className={caption}>PRESS WORE IT TODAY ON AN OUTFIT TO START YOUR SCORE.</span>
        </>
      ),
      action: { label: "GO TO OUTFITS", href: "/outfits" },
    },
    "NONE COUNT": {
      about: (
        <>
          <span className="text-[13px] leading-snug tracking-[0.12em] sm:text-[15px]">{fresh.length > 0 ? "YOUR PIECES ARE NEW" : "NOTHING TO COUNT"}</span>
          <span className={caption}>{fresh.length > 0 ? `EACH COUNTS ${GRACE} DAYS AFTER IT'S ADDED, FROM ${dayText(fresh[0].from)}.` : "EVERY PIECE IS OUT OF SEASON."}</span>
        </>
      ),
      action: view,
    },
    "NO PIECES": {
      about: (
        <>
          <span className="text-[13px] leading-snug tracking-[0.12em] sm:text-[15px]">ADD YOUR FIRST PIECES</span>
          <span className={caption}>YOUR SCORE IS HOW MUCH OF YOUR WARDROBE YOU WEAR.</span>
        </>
      ),
      action: { label: "ADD ITEM", href: "/?add=1" },
    },
  }
  const { over, about, action } = lines[state]
  return (
    <section aria-label="Utilization score" data-state={state} className={`flex min-w-0 flex-col gap-4 rounded-xl border border-black/10 p-4 lg:gap-5 lg:p-6 dark:border-white/10 ${className}`}>
      <div className="flex flex-1 items-center gap-4 sm:gap-6 lg:gap-7">
        <Ring percent={percent} grade={grade} delay={delay} />
        <span aria-hidden className="my-1 w-px self-stretch bg-black/15 dark:bg-white/20" />
        <div className="flex min-w-0 flex-1 flex-col gap-1.5 self-stretch">
          {over && <span className="self-end text-[9px] tracking-[0.16em] whitespace-nowrap text-black/60 sm:text-[10px] dark:text-white/65">{over}</span>}
          <div className="flex flex-1 flex-col justify-center gap-1.5">
            {percent !== null && (
              <>
                <span className="pb-1 text-[42px] leading-none tracking-normal tabular-nums sm:text-[52px] lg:text-[56px]">
                  <CountUp value={percent} kind="count" suffix="%" delay={delay} />
                </span>
                <span className={said}>
                  {worn.length} OF {of} {of === 1 ? "PIECE" : "PIECES"} WORN
                </span>
                <span className={`${said} text-black/55 dark:text-white/55`}>{unworn.length} NOT LOGGED</span>
              </>
            )}
            {about}
          </div>
        </div>
      </div>
      <CardAction {...action} />
    </section>
  )
}
