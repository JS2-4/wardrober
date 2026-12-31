"use client"

import { useEffect, useState, type MouseEvent, type ReactNode, type Ref } from "react"
import { arrangeFlatLay, pieceAt, turnsOf } from "@/app/outfits/flatLay"
import { usePopping } from "@/app/outfits/popping"
import { smallFront } from "@/app/smallPhotos"
import { dontWait, FlyingPhoto, isHere } from "./FlyingPhoto"
import { usePhotoBounds, usePhotoShapes } from "./photoBounds"

// An outfit's picture for now: its pieces' own photos laid out flat, as if
// worn (app/outfits/flatLay.ts arranges them). It fills its box, which is
// 4:5 wherever it's used, on whatever's behind it, light or dark. null when
// none of the pieces has a photo, so the caller can show something else.
//
// The outfit builder's live preview adds three things: `lit`, the pieces of
// the row being picked, which get a bright aura; `moving`, which glides
// each piece to its new place when the outfit changes (a hoodie added puts
// it on top and the shirt beside) and fades a new piece in; and `onTap`,
// which piece was tapped, or null for the board around them. Each piece has a
// row (or a tab) beside it too, so that's for the pointer only, as on the
// model (./OutfitModel.tsx).
//
// Each piece is sized by the garment in its photo, measured in the browser
// (./photoBounds.ts), since photos aren't all framed alike. Where one goes
// depends on the shapes of the rest, so they all show together, once every
// photo's measured (straight away when they were before), and none jumps to
// its place. In the builder, where they glide, each shows once its own is.
//
// `picture` is the same thing already drawn, as one picture (app/smallPhotos.ts),
// and shown instead when there is one: one small download rather than one for
// every piece.
//
// `flies`, on an outfit's card and its page: the board goes from the one to
// the other as the page opens, and back (./FlyingPhoto.tsx). `onShow` is as
// it is there.
//
// `loading`, while the outfit's still being named and rated: its pieces pop,
// one after another (app/outfits/popping.ts), so it's them that are shown,
// once they're here, rather than one picture of them all.
export type FlatLayInput = {
  _id: string
  frontImageUrl: string | null
  // Its small copy, once it has one: plenty for the size it is here.
  frontSmallUrl?: string | null
  category?: string | null
  subcategory?: string | null
  slot?: string | null
  needsFlip?: boolean | null
}

export function FlatLay({
  pieces,
  picture,
  label,
  lit,
  moving = false,
  onTap,
  flies,
  onShow,
  loading = false,
}: {
  pieces: FlatLayInput[]
  picture?: string | null
  label: string
  lit?: ReadonlySet<string> | null
  moving?: boolean
  onTap?: (id: string | null) => void
  flies?: string
  onShow?: boolean
  loading?: boolean
}) {
  // Laid out here, it stays that way while it's on the page: a picture made
  // of it meanwhile looks no different, and is there the next time.
  const [landing] = useState(() => flies !== undefined && isHere(flies))
  // Flying here from where it's laid out, it is here too: a picture made since
  // hasn't been downloaded yet.
  const [laidOut, setLaidOut] = useState(() => !picture || (landing && (loading || !shown.has(picture))))
  const urls = pieces.flatMap((piece) => smallFront(piece) ?? [])
  const boundsOf = usePhotoBounds(picture && !laidOut && !loading ? [] : urls)
  if (!picture && !laidOut) setLaidOut(true)
  // To pop, they take the picture's place once they're all here to.
  const which = urls.join("\n")
  const taking = !laidOut && loading && urls.every((url) => boundsOf(url) !== undefined)
  useEffect(() => {
    if (!taking) return
    let over = false
    const photos = which.split("\n").map((url) => Object.assign(new Image(), { src: url }))
    void Promise.allSettled(photos.map((photo) => photo.decode())).then(() => {
      if (!over) setLaidOut(true)
    })
    return () => {
      over = true
    }
  }, [taking, which])
  const drawn = picture && !laidOut ? picture : null
  const board = usePopping(loading && !drawn, pieces.map((piece) => piece._id).join(" "))
  // A small copy that's made while the photo itself is on show here takes
  // over once it's been measured too, so nothing blinks.
  const photoOf = (piece: FlatLayInput) =>
    piece.frontSmallUrl && piece.frontImageUrl && !boundsOf(piece.frontSmallUrl) && boundsOf(piece.frontImageUrl)
      ? piece.frontImageUrl
      : smallFront(piece)
  const shapeOf = usePhotoShapes(onTap && !drawn ? pieces.flatMap((piece) => photoOf(piece) ?? []) : [])
  if (drawn) {
    return (
      <Board label={label} flies={flies} onShow={onShow}>
        <Drawn key={drawn} url={drawn} there={landing} />
      </Board>
    )
  }
  const placed = arrangeFlatLay(
    pieces.flatMap((piece) => {
      const url = photoOf(piece)
      return url
        ? [
            {
              id: piece._id,
              url,
              category: piece.category,
              subcategory: piece.subcategory,
              slot: piece.slot,
              flip: piece.needsFlip,
              bounds: boundsOf(url),
            },
          ]
        : []
    })
  )
  if (placed.length === 0) return null
  const measured = placed.every((piece) => boundsOf(piece.url) !== undefined)
  const turns = loading ? turnsOf(placed) : null

  // Each piece keyed by its id, and which of its copies it is (a pair of
  // shoes is one photo twice), so it keeps its element as the outfit
  // changes around it, and can glide from where it was.
  const copies = new Map<string, number>()
  const under = (event: MouseEvent<HTMLElement>) => {
    const board = event.currentTarget.getBoundingClientRect()
    return pieceAt(placed, shapeOf, event.clientX - board.left, event.clientY - board.top, board)
  }
  return (
    <Board
      ref={board}
      label={label}
      flies={flies}
      onShow={onShow}
      roomy={loading}
      onClick={onTap && ((event) => onTap(under(event)))}
      onMouseMove={onTap && ((event) => void (event.currentTarget.style.cursor = under(event) ? "pointer" : ""))}
    >
      {placed.map((piece) => {
        const copy = copies.get(piece.id) ?? 0
        copies.set(piece.id, copy + 1)
        return (
          <img
            key={`${piece.id}-${copy}`}
            src={piece.url}
            alt=""
            draggable={false}
            decoding={loading ? "sync" : undefined}
            onLoad={flies === undefined ? undefined : dontWait}
            data-role={piece.role}
            data-turn={turns?.get(piece.id)}
            className={`flat-lay-piece absolute object-contain transition-opacity duration-200 ${onTap ? "pointer-events-none select-none" : ""} ${
              piece.behind ? "flat-lay-behind" : ""
            } ${moving ? "flat-lay-moving" : ""} ${lit?.has(piece.id) ? "flat-lay-lit" : ""} ${
              (moving ? boundsOf(piece.url) !== undefined : measured) ? "" : "opacity-0"
            }`}
            style={{
              left: `${(piece.image ?? piece).left}%`,
              top: `${(piece.image ?? piece).top}%`,
              width: `${(piece.image ?? piece).width}%`,
              height: `${(piece.image ?? piece).height}%`,
              zIndex: piece.z,
              // A photo drawn whole is its own shape already; fitting it
              // too means it can never be stretched.
              objectPosition: piece.image ? "50% 50%" : piece.position,
              transform: [piece.rotate ? `rotate(${piece.rotate}deg)` : "", piece.flip ? "scaleX(-1)" : ""].join(" ").trim() || undefined,
            }}
          />
        )
      })}
    </Board>
  )
}

function Board({
  ref,
  label,
  children,
  flies,
  onShow,
  roomy = false,
  ...pointer
}: {
  ref?: Ref<HTMLDivElement>
  label: string
  children: ReactNode
  flies?: string
  onShow?: boolean
  // Its pieces are popping, and may go a little past its edge as they do.
  roomy?: boolean
  onClick?: (event: MouseEvent<HTMLElement>) => void
  onMouseMove?: (event: MouseEvent<HTMLElement>) => void
}) {
  /* isolate: its pieces are stacked among themselves, under anything
     over it (the ••• on an outfit's card). Clipped: a photo with a
     wide empty margin can reach past the edge. */
  const board = (
    <div ref={ref} className={`relative isolate h-[min(100cqh,125cqw)] w-[min(100cqw,80cqh)] shrink-0 ${roomy ? "" : "overflow-hidden"}`} {...pointer}>
      {children}
    </div>
  )
  return (
    // The layout's worked out for a 4:5 board, so it's drawn in one, as big
    // as fits and centred, whatever shape its box is: an outfit's page has
    // a wider one on a wide screen, and laid out across all of it the
    // pieces came out stretched.
    // Without a label, what's beside it already says what it is.
    <div role={label ? "img" : undefined} aria-label={label || undefined} aria-hidden={label ? undefined : true} className="flex h-full w-full items-center justify-center [container-type:size]">
      {flies === undefined ? (
        board
      ) : (
        <FlyingPhoto id={flies} onShow={onShow}>
          {board}
        </FlyingPhoto>
      )}
    </div>
  )
}

// The pictures there have been on a page this visit.
const shown = new Set<string>()

/** The outfit already drawn, fading in once it's loaded, as its pieces do. `there`: it's on the screen as it is. */
function Drawn({ url, there }: { url: string; there: boolean }) {
  const [loaded, setLoaded] = useState(there)
  const here = () => {
    shown.add(url)
    setLoaded(true)
  }
  return (
    <img
      // One that was loaded already may never say so again.
      ref={(image) => {
        if (image?.complete && !loaded) here()
      }}
      src={url}
      alt=""
      draggable={false}
      onLoad={here}
      className={`flat-lay-piece absolute inset-0 h-full w-full object-contain transition-opacity duration-200 ${loaded ? "" : "opacity-0"}`}
    />
  )
}
