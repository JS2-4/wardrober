"use client"

import { useState } from "react"
import Link from "next/link"
import type { FunctionReturnType } from "convex/server"
import { api } from "@/convex/_generated/api"
import { useDeviceMutation } from "@/contexts/device"
import { FlatLay } from "@/components/FlatLay"
import { Sheet } from "@/components/Sheet"
import { categoryDisplayName, PieceRow, Viewer } from "../outfits/OutfitParts"
import { smallBack, smallFront } from "../smallPhotos"
import { Reactions } from "./Reactions"
import { note, Problem, quietButton, softButton, useAttempt } from "./parts"

// A post on a profile (convex/posts.ts): its tile in the grid, and opened,
// what a shared piece's or outfit's page shows of it, with its caption.

export type Post = NonNullable<FunctionReturnType<typeof api.posts.list>>["posts"][number]
type OutfitPieces = Extract<Post, { kind: "OUTFIT" }>["pieces"]

export const postTitle = (post: Post) => post.name ?? (post.kind === "PIECE" ? post.code : "Untitled outfit")

/** A piece's photo or an outfit laid flat, filling a tile. */
export function TilePicture({
  photo,
  flip = false,
  pieces,
  picture,
  label,
}: {
  photo?: string | null
  flip?: boolean
  pieces?: OutfitPieces
  picture?: string | null
  label: string
}) {
  if (pieces) {
    return (
      <span className="absolute inset-[7%]">
        <FlatLay pieces={pieces} picture={picture} label={label} />
      </span>
    )
  }
  return photo ? (
    <img src={photo} alt={label} loading="lazy" className={`absolute inset-0 h-full w-full object-contain p-[11%] ${flip ? "-scale-x-100" : ""}`} />
  ) : null
}

const frontOf = (post: Extract<Post, { kind: "PIECE" }>) => {
  const back = post.backFirst || !post.frontImageUrl
  return { photo: (back && smallBack(post)) || smallFront(post), flip: post.needsFlip && !(back && post.backImageUrl) }
}

export const tileClass =
  "group relative block aspect-[4/5] w-full overflow-hidden bg-black/[0.035] transition-colors hover:bg-black/[0.06] dark:bg-white/[0.05] dark:hover:bg-white/[0.09]"

/** Tags, each in a pill. */
export function TagPills({ tags }: { tags: string[] }) {
  if (tags.length === 0) return null
  return (
    <ul aria-label="Tags" className="flex flex-wrap gap-1.5">
      {tags.map((tag) => (
        <li key={tag} className="rounded-full border border-black/20 px-3 py-1 text-[10px] tracking-[0.12em] uppercase dark:border-white/25">
          {tag}
        </li>
      ))}
    </ul>
  )
}

export function PostTile({ post, onOpen }: { post: Post; onOpen: () => void }) {
  return (
    // Plain, for the lines between them (Posts, in ProfileView.tsx).
    <button
      type="button"
      onClick={onOpen}
      aria-label={`Open ${postTitle(post)}`}
      className="relative block aspect-[4/5] w-full overflow-hidden transition-colors hover:bg-black/[0.03] dark:hover:bg-white/[0.05]"
    >
      {post.kind === "OUTFIT" ? <TilePicture pieces={post.pieces} picture={post.pictureUrl} label="" /> : <TilePicture {...frontOf(post)} label="" />}
    </button>
  )
}

/** An outfit's pictures and its pieces, for anyone: nothing in it links into a closet. */
function OutfitShown({ name, pieces, picture, selfieUrl }: { name: string; pieces: OutfitPieces; picture: string | null; selfieUrl?: string | null }) {
  return (
    <div className="flex flex-col items-center gap-5">
      <Viewer outfit={{ pieces, pictureUrl: picture }} title={name} selfieUrl={selfieUrl} linked={false} />
      <ul className="w-full">
        {pieces.map((piece) => (
          <PieceRow key={piece._id} piece={piece} linked={false} />
        ))}
      </ul>
    </div>
  )
}

export function PostSheet({
  post,
  canReact,
  onNeedProfile,
  onClose,
}: {
  post: Post
  canReact: boolean
  onNeedProfile: () => void
  onClose: () => void
}) {
  const remove = useDeviceMutation(api.posts.remove)
  const { busy, problem, attempt } = useAttempt()
  const [removing, setRemoving] = useState(false)
  const title = postTitle(post)
  const kind =
    post.kind === "OUTFIT"
      ? "OUTFIT"
      : [post.brand, post.subcategory ?? categoryDisplayName(post.category)].filter(Boolean).join(" · ")

  return (
    <Sheet title="POST" onClose={onClose} width="sm:w-[520px]">
      <div className="flex flex-col gap-5 pb-1">
        {post.kind === "PIECE" && <PiecePhotos post={post} />}
        <div className={`flex flex-col gap-2.5 ${post.kind === "OUTFIT" ? "order-first" : ""}`}>
          <h3 className="text-[22px] leading-tight tracking-wide">{title}</h3>
          <p className="text-[11px] tracking-[0.15em] text-black/55 uppercase dark:text-white/55">{kind}</p>
          {post.caption && <p className="pt-1 text-[15px] leading-relaxed whitespace-pre-line [overflow-wrap:anywhere]">{post.caption}</p>}
          {post.kind === "OUTFIT" && <TagPills tags={post.tags} />}
          <Reactions post={post} canReact={canReact} onNeedProfile={onNeedProfile} />
          <p className={note}>
            {new Date(post.createdAt).toLocaleDateString(undefined, { month: "long", day: "numeric", year: "numeric" }).toUpperCase()}
          </p>
        </div>
        {post.kind === "OUTFIT" && <OutfitShown name={title} pieces={post.pieces} picture={post.pictureUrl} selfieUrl={post.selfieUrl} />}

        {/* Only the closet it's from is told where it is there. */}
        {post.source && (
          <div className="flex flex-col gap-2 border-t border-black/10 pt-4 dark:border-white/10">
            <Problem>{problem}</Problem>
            {removing ? (
              <>
                <p className={note}>TAKE IT OFF YOUR PROFILE? IT STAYS IN YOUR CLOSET.</p>
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={busy !== null}
                    onClick={async () => {
                      // The post's gone from the grid, and this sheet with it.
                      if (await attempt("remove", () => remove({ id: post._id }))) onClose()
                    }}
                    className={`${softButton} flex-1`}
                  >
                    {busy ? "REMOVING…" : "REMOVE POST"}
                  </button>
                  <button type="button" onClick={() => setRemoving(false)} className={`${softButton} flex-1`}>
                    KEEP IT
                  </button>
                </div>
              </>
            ) : (
              <div className="flex items-center justify-between gap-4">
                <Link href={`/${post.kind === "PIECE" ? "item" : "outfits"}/${post.source}`} className={`${quietButton} flex items-center`}>
                  OPEN IN YOUR CLOSET
                </Link>
                <button type="button" onClick={() => setRemoving(true)} className={quietButton}>
                  REMOVE POST
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </Sheet>
  )
}

function PiecePhotos({ post }: { post: Extract<Post, { kind: "PIECE" }> }) {
  const both = !!post.frontImageUrl && !!post.backImageUrl
  const [side, setSide] = useState<"front" | "back">(post.backFirst || !post.frontImageUrl ? "back" : "front")
  const photo = side === "back" ? post.backImageUrl : post.frontImageUrl
  return (
    <div className="flex flex-col items-center gap-3">
      <div className="flex aspect-square w-full items-center justify-center overflow-hidden rounded-2xl bg-black/[0.03] p-[9%] dark:bg-white/[0.04]">
        {photo && (
          <img
            key={side}
            src={photo}
            alt={`${postTitle(post)}${side === "back" ? " (back)" : ""}`}
            className={`h-full w-full object-contain ${post.needsFlip && side === "front" ? "-scale-x-100" : ""}`}
          />
        )}
      </div>
      {both && (
        <div role="radiogroup" aria-label="Photo" className="flex gap-2">
          {(["front", "back"] as const).map((which) => (
            <button
              key={which}
              type="button"
              role="radio"
              aria-checked={side === which}
              onClick={() => setSide(which)}
              className={`rounded-full border px-4 py-1.5 text-[10px] tracking-[0.18em] transition-colors ${
                side === which
                  ? "border-black bg-black text-white dark:border-neutral-200 dark:bg-neutral-200 dark:text-black"
                  : "border-black/15 text-black/55 hover:text-black dark:border-white/15 dark:text-white/55 dark:hover:text-white"
              }`}
            >
              {which.toUpperCase()}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
