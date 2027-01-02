import { FlatLay, type FlatLayInput } from "@/components/FlatLay"

/**
 * The first picture of an outfit that's posted with a selfie, wherever it's
 * shown: the feed (app/feed/PostCard.tsx), a profile's grid and its posts
 * (app/profile), and ./OutfitParts.tsx Viewer. The selfie, filling its box, and
 * the outfit laid out small in its corner, which goes while there's something
 * over it (`away`). It's all as big as its box is, so that one grows into the
 * other as a post's opened.
 */
export function SelfieCover({ url, pieces, picture, alt = "", away = false }: { url: string; pieces: FlatLayInput[]; picture?: string | null; alt?: string; away?: boolean }) {
  return (
    <span className="absolute inset-0 block [container-type:size]">
      <img src={url} alt={alt} loading="lazy" draggable={false} className="absolute inset-0 h-full w-full object-cover" />
      <span
        aria-hidden
        className={`absolute right-[max(4px,2cqw)] bottom-[max(4px,2cqw)] block aspect-[4/5] w-[28%] overflow-hidden rounded-[max(4px,2cqw)] border border-black/10 bg-white transition-[opacity,scale] duration-300 ease-out dark:border-white/15 dark:bg-[#0E0E0E] ${
          away ? "scale-90 opacity-0" : ""
        }`}
      >
        <span className="absolute inset-[1%]">
          <FlatLay pieces={pieces} picture={picture} label="" />
        </span>
      </span>
    </span>
  )
}
