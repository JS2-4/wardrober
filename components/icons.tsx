// Line icons for the Add Item modal, drawn the same way as the finance app's
// (24px viewBox, 1.5 stroke, currentColor, round caps), so the two apps'
// ADD dialogs look alike. Header buttons keep their own, heavier icons in
// HeaderActionButton.tsx.
type IconProps = { className?: string }

function Svg({ className = "h-5 w-5", children }: IconProps & { children: React.ReactNode }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      {children}
    </svg>
  )
}

export const ChevronDownIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M6 9l6 6 6-6" />
  </Svg>
)

export const ChevronRightIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M9 6l6 6-6 6" />
  </Svg>
)

export const TagIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M3 12V4h8l9 9-8 8-9-9z" />
    <circle cx="7.5" cy="8.5" r="1.25" />
  </Svg>
)

export const CameraIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M4 8.5A1.5 1.5 0 0 1 5.5 7h2l1.5-2h6l1.5 2h2A1.5 1.5 0 0 1 20 8.5v9a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 17.5v-9z" />
    <circle cx="12" cy="13" r="3.5" />
  </Svg>
)

export const PencilIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M15.5 5.5l3 3M4 20l1-4L16 5a2.1 2.1 0 0 1 3 3L8 19l-4 1z" />
  </Svg>
)

// ⓘ, across from a heading that has more to say (./InfoNote.tsx).
export const InfoIcon = (p: IconProps) => (
  <Svg {...p}>
    <circle cx="12" cy="12" r="9" />
    <path d="M12 11v5.5M12 7.6v.1" />
  </Svg>
)

export const CheckIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M5 12.5l4.5 4.5L19 7.5" />
  </Svg>
)

export const CloseIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M6 6l12 12M18 6L6 18" />
  </Svg>
)

// For an outfit's page: back, copy, delete, the bookmark, and the + and −
// of its tags and its strengths and weaknesses.
export const ChevronLeftIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M15 6l-6 6 6 6" />
  </Svg>
)

export const CopyIcon = (p: IconProps) => (
  <Svg {...p}>
    <rect x="8" y="8" width="12" height="12" rx="2" />
    <path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2" />
  </Svg>
)

export const ShareIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M12 15V3M8 7l4-4 4 4" />
    <path d="M7 10H6a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-7a2 2 0 0 0-2-2h-1" />
  </Svg>
)

export const TrashIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2" />
  </Svg>
)

// An outfit's OUTFIT OPTIONS (app/outfits/page.tsx): into a collection, or
// out of the one it's shown in.
export const FolderPlusIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M3.5 7.5a2 2 0 0 1 2-2h4l2 2.5h7a2 2 0 0 1 2 2v7.5a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z" />
    <path d="M12 11.5v5M9.5 14h5" />
  </Svg>
)

export const FolderMinusIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M3.5 7.5a2 2 0 0 1 2-2h4l2 2.5h7a2 2 0 0 1 2 2v7.5a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z" />
    <path d="M9.5 14h5" />
  </Svg>
)

export const BookmarkIcon = ({ filled = false, ...p }: IconProps & { filled?: boolean }) => (
  <Svg {...p}>
    <path d="M6.5 3.5h11v17L12 16.2l-5.5 4.3v-17z" fill={filled ? "currentColor" : "none"} />
  </Svg>
)

export const AddIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M12 5v14M5 12h14" />
  </Svg>
)

export const MinusIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M5 12h14" />
  </Svg>
)

// The closet's heart, for favourites (the same path as its tiles').
export const HeartIcon = ({ filled = false, ...p }: IconProps & { filled?: boolean }) => (
  <Svg {...p}>
    <path d="M12 20s-7-4.5-7-9.5A4 4 0 0112 8a4 4 0 017 2.5C19 15.5 12 20 12 20z" fill={filled ? "currentColor" : "none"} />
  </Svg>
)

// A star, for the stars visitors give a shared outfit.
export const StarIcon = ({ filled = false, ...p }: IconProps & { filled?: boolean }) => (
  <Svg {...p}>
    <path
      d="M12 3.5l2.6 5.3 5.9.9-4.25 4.15 1 5.85L12 16.9l-5.25 2.8 1-5.85L3.5 9.7l5.9-.9L12 3.5z"
      fill={filled ? "currentColor" : "none"}
    />
  </Svg>
)

export const SearchIcon = (p: IconProps) => (
  <Svg {...p}>
    <circle cx="11" cy="11" r="6.5" />
    <path d="M16 16l4 4" />
  </Svg>
)

// Two arrows crossing: SHUFFLE in BUILD OUTFIT.
export const ShuffleIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M16 4h4v4" />
    <path d="M4 19L20 4" />
    <path d="M20 16v4h-4" />
    <path d="M14.5 14.5L20 20" />
    <path d="M4 5l5 5" />
  </Svg>
)

// Three sliders: GUIDED SHUFFLE, which takes your preferences.
export const SlidersIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M4 6h9M17 6h3" />
    <circle cx="15" cy="6" r="2" />
    <path d="M4 12h3M11 12h9" />
    <circle cx="9" cy="12" r="2" />
    <path d="M4 18h7M15 18h5" />
    <circle cx="13" cy="18" r="2" />
  </Svg>
)

// For profiles (app/profile), and the bar along the bottom's PROFILE
// (components/PhoneNav.tsx).
export const PersonIcon = (p: IconProps) => (
  <Svg {...p}>
    <circle cx="12" cy="8" r="4" />
    <path d="M4.5 20.5c.8-4 3.8-6 7.5-6s6.7 2 7.5 6" />
  </Svg>
)

// FEED, in the same bar: a post, its picture over its lines.
export const FeedIcon = (p: IconProps) => (
  <Svg {...p}>
    <rect x="4" y="4" width="16" height="11" rx="2" />
    <path d="M4 18h16M4 21h9" />
  </Svg>
)

// ANALYTICS (components/AnalyticsButton.tsx).
export const ChartIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M6 20v-5M12 20V10M18 20V5" />
  </Svg>
)

// Notifications (components/NotificationBell.tsx).
export const BellIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M6.2 9.8a5.8 5.8 0 0 1 11.6 0c0 5.4 2.2 6.9 2.2 6.9H4s2.2-1.5 2.2-6.9z" />
    <path d="M10 20a2.3 2.3 0 0 0 4 0" />
  </Svg>
)

export const LockIcon = (p: IconProps) => (
  <Svg {...p}>
    <rect x="5" y="10.5" width="14" height="10" rx="2" />
    <path d="M8 10.5V7.5a4 4 0 0 1 8 0v3" />
  </Svg>
)

// SETTINGS, at the top of PROFILE.
export const GearIcon = (p: IconProps) => (
  <Svg {...p}>
    <circle cx="12" cy="12" r="3" />
    <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
  </Svg>
)

export const GridIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M4 4h6.5v6.5H4zM13.5 4H20v6.5h-6.5zM4 13.5h6.5V20H4zM13.5 13.5H20V20h-6.5z" />
  </Svg>
)

export const CalendarIcon = (p: IconProps) => (
  <Svg {...p}>
    <rect x="4" y="5.5" width="16" height="15" rx="2" />
    <path d="M4 10h16M8.5 3v4M15.5 3v4" />
  </Svg>
)

export const MoreIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M5 12h.01M12 12h.01M19 12h.01" strokeWidth="2.5" />
  </Svg>
)

// A hanger with nothing on it yet: where a picture's on its way (app/feed),
// as on the outfits page with no outfits (app/outfits/page.tsx).
export const HangerDrawing = ({ className = "" }: { className?: string }) => (
  <svg viewBox="0 0 120 72" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={className}>
    <path d="M52 13a8 8 0 1 1 11.2 7.3c-1.9.9-3.2 2.6-3.2 4.7V28" />
    <path d="M60 28 111 61.5c2.6 1.7 1.4 5.5-1.6 5.5H10.6c-3 0-4.2-3.8-1.6-5.5z" />
  </svg>
)

// A tee and trousers on hangers, for a profile with nothing on it yet.
export const LookbookDrawing = ({ className }: IconProps) => (
  <svg viewBox="0 0 120 124" fill="none" stroke="currentColor" strokeWidth="1.1" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
    {/* The trousers, behind. */}
    <path d="M91 22.5V20.8c2.7-.6 4.2-2.3 4.2-4.6a4.3 4.3 0 0 0-8.6-.3" />
    <path d="M91 22.5 71.5 33.5h40z" />
    <path className="fill-white dark:fill-neutral-950" d="M71 34h41l5 87H97.5L91.8 71 86 121H66.5z" />
    <path d="M70.7 40.5h41.7M77 34v6.5M106 34v6.5M91.5 40.5v14.5" />
    <path className="opacity-45" d="M72.5 41c-.2 6-2 10-4 12M110.5 41c.2 6 2 10 4 12M66.8 117.5h19.5M97.2 117.5h19.5" />
    {/* The tee, in front. */}
    <path d="M44 14V12.3c2.7-.6 4.2-2.3 4.2-4.6a4.3 4.3 0 0 0-8.6-.3" />
    <path d="M44 14 31 21.5M44 14l13 7.5" />
    <path className="fill-white dark:fill-neutral-950" d="M31 21.5 16.5 28 4 49.5l12.5 8 6-8.5V91c14.5 1.5 28.5 1.5 43 0V49l6 8.5 12.5-8L71.5 28 57 21.5c-3 9.5-23 9.5-26 0z" />
    <path d="M28.8 22.5c3.7 12.5 26.7 12.5 30.4 0" />
    <path className="opacity-45" d="m6.3 46.2 11.8 7.6M81.7 46.2l-11.8 7.6M22.5 87.5c14.5 1.5 28.5 1.5 43 0M22.5 49c.3-4 .8-7 1.7-9.5M65.5 49c-.3-4-.8-7-1.7-9.5" />
  </svg>
)
