"use client"

import { useId, useState } from "react"
import { api } from "@/convex/_generated/api"
import { LONGEST_PROFILE } from "@/convex/profileRules"
import { useDeviceMutation } from "@/contexts/device"
import { Foot } from "@/components/MenuFoot"
import type { Post } from "./Post"
import { BackButton } from "./PostOptions"
import { doneButton, field, fieldName, Problem, Reacting, useAttempt } from "./parts"

// EDIT POST, from a post's own ••• (./PostOptions.tsx): its caption, and whether people can like it and give it stars (posts.edit in
// convex/posts.ts). What it's of stays: that's another post.
export function EditPost({ post, onBack, onSaved }: { post: Post; onBack: () => void; onSaved: () => void }) {
  const edit = useDeviceMutation(api.posts.edit)
  const { busy, problem, attempt } = useAttempt()
  const form = useId()
  const [caption, setCaption] = useState(post.caption ?? "")
  const [canLike, setCanLike] = useState(post.likes !== null)
  const [canRate, setCanRate] = useState(post.stars !== null)
  const changed = caption.trim() !== (post.caption ?? "") || canLike !== (post.likes !== null) || canRate !== (post.stars !== null)
  return (
    <form
      id={form}
      data-swipe
      onSubmit={async (event) => {
        event.preventDefault()
        if (!changed || (await attempt("save", () => edit({ id: post._id, caption, canLike, canRate })))) onSaved()
      }}
      className="flex flex-col gap-5 pb-1"
    >
      <BackButton onClick={onBack}>POST OPTIONS</BackButton>
      <label className="flex flex-col gap-2">
        <span className={fieldName}>CAPTION</span>
        <textarea
          value={caption}
          onChange={(event) => setCaption(event.target.value)}
          maxLength={LONGEST_PROFILE.caption}
          rows={3}
          placeholder="OPTIONAL"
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
      <Foot>
        <Problem>{problem}</Problem>
        <button type="submit" form={form} disabled={busy !== null} className={doneButton}>
          {busy ? "SAVING…" : "SAVE"}
        </button>
      </Foot>
    </form>
  )
}
