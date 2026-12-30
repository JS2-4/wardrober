"use client"

import { useState } from "react"
import { api } from "@/convex/_generated/api"
import { LONGEST_PROFILE } from "@/convex/profileRules"
import { useDeviceMutation } from "@/contexts/device"
import { ChevronLeftIcon } from "@/components/icons"
import type { Post } from "./Post"
import { doneButton, field, fieldName, Problem, Reacting, useAttempt } from "./parts"

// EDIT POST, from a post's own ••• (Post.tsx), in the post's place: its
// caption, and whether people can like it and give it stars (posts.edit in
// convex/posts.ts). What it's of stays: that's another post.
export function EditPost({ post, onDone }: { post: Post; onDone: () => void }) {
  const edit = useDeviceMutation(api.posts.edit)
  const { busy, problem, attempt } = useAttempt()
  const [caption, setCaption] = useState(post.caption ?? "")
  const [canLike, setCanLike] = useState(post.likes !== null)
  const [canRate, setCanRate] = useState(post.stars !== null)
  const changed = caption.trim() !== (post.caption ?? "") || canLike !== (post.likes !== null) || canRate !== (post.stars !== null)
  return (
    <form
      data-swipe
      onSubmit={async (event) => {
        event.preventDefault()
        if (!changed || (await attempt("save", () => edit({ id: post._id, caption, canLike, canRate })))) onDone()
      }}
      className="flex flex-col gap-5 pb-1"
    >
      <button
        type="button"
        data-back
        onClick={onDone}
        className="-ml-1.5 flex min-h-9 items-center gap-1 self-start text-[10px] tracking-[0.2em] text-black/55 hover:text-black dark:text-white/55 dark:hover:text-white"
      >
        <ChevronLeftIcon className="h-4 w-4" />
        BACK TO POST
      </button>
      <label className="flex flex-col gap-2">
        <span className={fieldName}>CAPTION</span>
        <textarea
          value={caption}
          onChange={(event) => setCaption(event.target.value)}
          maxLength={LONGEST_PROFILE.caption}
          rows={3}
          placeholder="Optional"
          className={`${field} resize-none py-2.5 leading-relaxed`}
        />
      </label>
      <div className="flex flex-col gap-5 border-y border-black/10 py-5 dark:border-white/10">
        <Reacting
          canLike={canLike}
          onLike={setCanLike}
          canRate={canRate}
          onRate={setCanRate}
          likes={post.likes?.count ?? 0}
          ratings={post.stars?.raters ?? 0}
        />
      </div>
      <Problem>{problem}</Problem>
      <button type="submit" disabled={busy !== null} className={doneButton}>
        {busy ? "SAVING…" : "SAVE"}
      </button>
    </form>
  )
}
