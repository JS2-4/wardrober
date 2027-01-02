import { FlatLay, type FlatLayInput } from "@/components/FlatLay"

/**
 * The first picture of an outfit that's posted with a selfie, wherever it's
 * shown (app/feed/PostCard.tsx, app/profile/PostsView.tsx, and ./OutfitParts.tsx
 * Viewer): the selfie, filling its box, and the outfit laid out small in its
 * corner, which goes while there's something over it (`away`).
 */
export function SelfieCover({ url, pieces, picture, alt = "", away = false }: { url: string; pieces: FlatLayInput[]; picture?: string | null; alt?: string; away?: boolean }) {
  return (
    <>
      <img src={url} alt={alt} loading="lazy" draggable={false} className="absolute inset-0 h-full w-full object-cover" />
      <span
        aria-hidden
        className={`absolute right-2 bottom-2 block aspect-[4/5] w-[28%] overflow-hidden rounded-lg border border-black/10 bg-white transition-[opacity,scale] duration-300 ease-out dark:border-white/15 dark:bg-[#0E0E0E] ${
          away ? "scale-90 opacity-0" : ""
        }`}
      >
        <span className="absolute inset-[1%]">
          <FlatLay pieces={pieces} picture={picture} label="" />
        </span>
      </span>
    </>
  )
}
