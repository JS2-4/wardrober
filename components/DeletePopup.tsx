"use client"

import { api } from "@/convex/_generated/api"
import { useDeviceResult } from "@/contexts/device"
import { questionLine, QuestionPopup } from "./QuestionPopup"

/**
 * The question before a piece or an outfit is deleted: what it is, what stays,
 * and how to have it back (RECENTLY DELETED, convex/deleted.ts), or that it
 * can't be, for one of the demo's. The server's asked how long it's kept, so
 * that it's never promised by a page whose server doesn't.
 */
export function DeletePopup({
  what,
  name,
  example,
  deleting,
  onDelete,
  onCancel,
}: {
  what: "PIECE" | "OUTFIT"
  name: string
  example: boolean
  deleting: boolean
  onDelete: () => void
  onCancel: () => void
}) {
  const { data: days, error } = useDeviceResult(api.deleted.days, example ? "skip" : {})
  const gone = example || !!error
  return (
    <QuestionPopup title={`DELETE ${what}?`} yes={deleting ? "DELETING..." : "DELETE"} busy={deleting} onYes={onDelete} onNo={onCancel}>
      <p className="text-[15px] leading-snug tracking-[0.1em] text-balance uppercase [overflow-wrap:anywhere]">{name}</p>
      <p className={questionLine}>{what === "OUTFIT" ? "YOUR PIECES WILL STAY IN YOUR CLOSET." : "YOUR OUTFITS WILL STAY, WITHOUT THIS PIECE."}</p>
      {/* Its place is kept until it's known how long. */}
      <p className={`${questionLine} ${gone || days !== undefined ? "" : "invisible"}`}>
        {gone ? "THIS CAN'T BE UNDONE." : `RESTORE THIS ${what} WITHIN ${days ?? 30} DAYS FROM SETTINGS → RECENTLY DELETED.`}
      </p>
    </QuestionPopup>
  )
}
