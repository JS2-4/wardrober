"use client"

import { useId } from "react"
import { CameraIcon } from "@/components/icons"
import { addSheetClass, SheetGrabber, useSheetDrag } from "./addItemParts"

// ADD ITEM's first page, until the closet has a piece of its own (see
// hasOwnPiece in ./firstPiece.ts), and once more whenever tips are switched
// back on: how to photograph a piece, under an
// animation of a phone photographing one piece after another. ADD FIRST
// PHOTO goes on to the camera or the photo library, as the phone offers,
// and then the form with that photo in it; SKIP goes straight to the form.
// It follows SETTINGS → TUTORIALS like the other tips (components/Tips.tsx).
// The closet page decides when it shows (app/page.tsx); this draws it, in the
// same box as the form it stands in for.

const TIPS: { icon: React.ReactNode; text: string }[] = [
  {
    icon: (
      <>
        <path d="M4 18h16" />
        <path d="M9 6l3 2 3-2 3 3-2 2v5H8v-5L6 9z" />
      </>
    ),
    text: "Lay it flat on a plain surface that stands out from it",
  },
  {
    icon: (
      <>
        <path d="M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3" />
        <path d="M10 9l2 1.3L14 9l2 2-1.3 1.2V16H9.3v-3.8L8 11z" />
      </>
    ),
    text: "One piece, all of it in frame. Crop a screenshot to just the piece",
  },
  {
    icon: (
      <>
        <circle cx="12" cy="12" r="3.5" />
        <path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6l1.4 1.4M17 17l1.4 1.4M5.6 18.4L7 17M17 7l1.4-1.4" />
      </>
    ),
    text: "Even light, no flash or hard shadows",
  },
  {
    icon: <path d="M4 9h13l-3-3M20 15H7l3 3" />,
    text: "Add the back too if it has a print",
  },
]

export function FirstPhotoTutorial({
  open,
  first,
  onTakePhoto,
  onSkip,
  onClose,
}: {
  // Whether ADD ITEM is open: the page eases in and out with it, as the form does.
  open: boolean
  // Before the first piece, rather than again since tips were switched back on.
  first: boolean
  onTakePhoto: () => void
  onSkip: () => void
  // Dragged down by its top on a phone, as the form's sheet is.
  onClose: () => void
}) {
  const titleId = useId()
  const drag = useSheetDrag(onClose)
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      onClick={(e) => e.stopPropagation()}
      style={drag.style}
      className={`flex ${addSheetClass(open)}`}
    >
      <div {...drag.handle} className="-mx-5 -mt-2.5 flex touch-none flex-col gap-3 px-5 pt-2.5 select-none sm:m-0 sm:touch-auto sm:p-0 sm:select-auto">
        <SheetGrabber />
        <div className="flex min-h-9 items-center justify-between gap-4">
          <h2 className="text-sm tracking-[0.2em]">ADD ITEM</h2>
          <span className="text-[10px] tracking-[0.2em] text-black/55 dark:text-white/55">{first ? "YOUR FIRST PIECE" : "PHOTO GUIDE"}</span>
        </div>
      </div>

      {/* Smaller on a short screen, to leave ADD FIRST PHOTO on it. */}
      <PhoneCamera className="mx-auto h-[clamp(130px,24dvh,212px)] w-auto shrink-0 sm:h-[236px]" />

      <div className="flex flex-col items-center gap-2 text-center">
        <h3 id={titleId} className="text-xs tracking-[0.22em]">
          HOW TO PHOTOGRAPH A PIECE
        </h3>
        <p className="sentence max-w-[300px] text-balance text-black/60 dark:text-white/60">
          Take one, or choose one you already have. The app cuts it out.
        </p>
      </div>

      <ul className="flex flex-col gap-2.5">
        {TIPS.map(({ icon, text }) => (
          <li key={text} className="flex items-center gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[9px] border border-black/10 bg-black/[0.03] dark:border-white/10 dark:bg-white/[0.04]">
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth={1.5}
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden
                className="h-[18px] w-[18px]"
              >
                {icon}
              </svg>
            </span>
            <span className="sentence text-black/70 dark:text-white/75">{text}</span>
          </li>
        ))}
      </ul>

      <div className="flex flex-col gap-2.5">
        <button
          type="button"
          onClick={onTakePhoto}
          className="flex h-12 items-center justify-center gap-2.5 rounded-lg bg-black text-xs tracking-[0.22em] text-white transition-opacity hover:opacity-90 dark:bg-neutral-200 dark:text-black"
        >
          <CameraIcon className="h-[17px] w-[17px]" />
          {first ? "ADD FIRST PHOTO" : "ADD A PHOTO"}
        </button>
        <button
          type="button"
          onClick={onSkip}
          className="h-11 rounded-lg border border-black/10 text-xs tracking-[0.22em] transition-colors hover:border-black/30 dark:border-white/10 dark:hover:border-white/30"
        >
          SKIP
        </button>
      </div>
    </div>
  )
}

// Joseph's animation (wardrober_camera_b): a phone photographing a T-shirt,
// pants, a jacket, a hoodie and a cap, each photo's flash followed by an
// eased slide to the next piece, on an eight-second loop. Drawn in the
// text's grey for either mode, with no square of its own behind it, cropped
// to the phone. With Reduce Motion on it holds still on the T-shirt.
const TEE =
  "M-25.6 -81.92 Q0 -61.44 25.6 -81.92 C37.12 -83.2 55.04 -76.8 62.72 -66.56 L101.12 -16.64 Q104.96 -11.52 99.84 -7.68 L78.08 8.96 Q74.24 12.8 69.12 8.96 L58.88 1.28 L58.88 76.8 Q58.88 81.92 53.76 81.92 L-53.76 81.92 Q-58.88 81.92 -58.88 76.8 L-58.88 1.28 L-69.12 8.96 Q-74.24 12.8 -78.08 8.96 L-99.84 -7.68 Q-104.96 -11.52 -101.12 -16.64 L-62.72 -66.56 C-55.04 -76.8 -37.12 -83.2 -25.6 -81.92 Z"
const PIECES = [
  TEE,
  "M-33.28 -97.28 Q0 -94.72 33.28 -97.28 Q37.12 -97.28 38.4 -92.16 C46.08 -47.36 53.76 25.6 58.88 89.6 Q60.16 94.72 55.04 96 L15.36 101.12 Q10.24 102.4 10.24 97.28 L1.28 -23.04 Q0 -28.16 -1.28 -23.04 L-10.24 97.28 Q-10.24 102.4 -15.36 101.12 L-55.04 96 Q-60.16 94.72 -58.88 89.6 C-53.76 25.6 -46.08 -47.36 -38.4 -92.16 Q-37.12 -97.28 -33.28 -97.28 Z",
  "M-15.36 -83.2 L15.36 -83.2 Q20.48 -83.2 21.76 -78.08 L24.32 -70.4 C37.12 -65.28 53.76 -60.16 61.44 -46.08 C70.4 -29.44 78.08 -3.84 84.48 15.36 L98.56 61.44 Q101.12 67.84 94.72 70.4 L78.08 75.52 Q72.96 76.8 70.4 71.68 L61.44 55.04 Q57.6 47.36 56.32 55.04 L56.32 67.84 Q56.32 72.96 51.2 72.96 Q0 75.52 -51.2 72.96 Q-56.32 72.96 -56.32 67.84 L-56.32 55.04 Q-57.6 47.36 -61.44 55.04 L-70.4 71.68 Q-72.96 76.8 -78.08 75.52 L-94.72 70.4 Q-101.12 67.84 -98.56 61.44 L-84.48 15.36 C-78.08 -3.84 -70.4 -29.44 -61.44 -46.08 C-53.76 -60.16 -37.12 -65.28 -24.32 -70.4 L-21.76 -78.08 Q-20.48 -83.2 -15.36 -83.2 Z",
  "M-28.16 -52.48 C-37.12 -62.72 -28.16 -88.32 -15.36 -97.28 C-6.4 -104.96 6.4 -104.96 15.36 -97.28 C28.16 -88.32 37.12 -62.72 28.16 -52.48 C40.96 -46.08 55.04 -38.4 60.16 -25.6 C69.12 -2.56 76.8 33.28 83.2 74.24 Q84.48 80.64 78.08 81.92 L67.84 85.76 Q62.72 87.04 60.16 81.92 L52.48 66.56 Q48.64 58.88 47.36 66.56 L47.36 69.12 Q47.36 74.24 42.24 74.24 L-42.24 74.24 Q-47.36 74.24 -47.36 69.12 L-47.36 66.56 Q-48.64 58.88 -52.48 66.56 L-60.16 81.92 Q-62.72 87.04 -67.84 85.76 L-78.08 81.92 Q-84.48 80.64 -83.2 74.24 C-76.8 33.28 -69.12 -2.56 -60.16 -25.6 C-55.04 -38.4 -40.96 -46.08 -28.16 -52.48 Z",
  "M-5.12 -75.52 Q-5.12 -80.64 0 -80.64 Q5.12 -80.64 5.12 -75.52 C47.36 -72.96 74.24 -47.36 75.52 -6.4 L78.08 21.76 Q78.08 26.88 72.96 26.88 L66.56 26.88 L64 61.44 Q64 76.8 52.48 70.4 Q0 46.08 -52.48 70.4 Q-64 76.8 -64 61.44 L-66.56 26.88 L-72.96 26.88 Q-78.08 26.88 -78.08 21.76 L-75.52 -6.4 C-74.24 -47.36 -47.36 -72.96 -5.12 -75.52 Z",
  // The T-shirt again, so the loop comes back round to where it began.
  TEE,
]
const SPARK =
  "M0 -19 C2.295 -3.825 3.825 -2.295 19 0 C3.825 2.295 2.295 3.825 0 19 C-2.295 3.825 -3.825 2.295 -19 0 C-3.825 -2.295 -2.295 -3.825 0 -19 Z"

// The flash: off, then on for a moment, every 1.6 seconds.
const flash = (
  <animate
    attributeName="opacity"
    dur="1.6s"
    repeatCount="indefinite"
    keyTimes="0;0.5;0.53125;0.5625;0.6875;1"
    values="0;0;1;1;0;0"
  />
)

function PhoneCamera({ className }: { className?: string }) {
  const screen = useId()
  return (
    <svg
      viewBox="130 18 360 560"
      role="img"
      aria-label="A phone photographing a T-shirt, pants, a jacket, a hoodie and a cap, one after another"
      className={`overflow-visible text-[#636363] dark:text-[#b3b3b3] ${className ?? ""}`}
    >
      <defs>
        <clipPath id={screen} clipPathUnits="userSpaceOnUse">
          <rect x="166" y="48" width="268" height="504" rx="38" />
        </clipPath>
      </defs>
      <rect x="160" y="42" width="280" height="516" rx="44" fill="none" stroke="currentColor" strokeWidth={8.8} />
      <g opacity="0" className="motion-reduce:hidden">
        {flash}
        <rect x="166" y="48" width="268" height="504" rx="38" opacity="0.35" className="fill-[#111111] dark:fill-white" />
      </g>
      <rect x="272" y="71.3" width="56" height="8.4" rx="4.2" fill="currentColor" />
      <g clipPath={`url(#${screen})`}>
        <g
          transform="translate(300 300)"
          fill="none"
          stroke="currentColor"
          strokeWidth={7}
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d={TEE} className="opacity-0 motion-reduce:opacity-100" />
          <g className="motion-reduce:hidden">
            <animateTransform
              attributeName="transform"
              type="translate"
              dur="8s"
              repeatCount="indefinite"
              calcMode="spline"
              keyTimes="0;0.11875;0.2;0.31875;0.4;0.51875;0.6;0.71875;0.8;0.91875;1"
              values="0 0;0 0;-300 0;-300 0;-600 0;-600 0;-900 0;-900 0;-1200 0;-1200 0;-1500 0"
              keySplines="0 0 1 1;0.333333 0 0.666667 1;0 0 1 1;0.333333 0 0.666667 1;0 0 1 1;0.333333 0 0.666667 1;0 0 1 1;0.333333 0 0.666667 1;0 0 1 1;0.333333 0 0.666667 1"
            />
            {PIECES.map((d, i) => (
              <path key={i} transform={`translate(${i * 300} 0)`} d={d} />
            ))}
          </g>
        </g>
      </g>
      <g transform="translate(464 37)" fill="currentColor">
        <path d={SPARK} className="opacity-0 motion-reduce:opacity-100" />
        <path d={SPARK} opacity="0" className="motion-reduce:hidden">
          {flash}
        </path>
      </g>
    </svg>
  )
}
