"use client"

import { useId, useState } from "react"
import Link from "next/link"
import { api } from "@/convex/_generated/api"
import type { Id } from "@/convex/_generated/dataModel"
import { useDeviceMutation } from "@/contexts/device"
import { Foot } from "@/components/MenuFoot"
import { Sheet } from "@/components/Sheet"
import { DrawnTick } from "@/components/Popup"
import { doneButton, field, fieldName, note, Problem, useAttempt } from "./parts"
import { besidePage } from "../address"

// REPORT (convex/reports.ts), on someone else's post or their profile: what's
// wrong with it, and anything else to say. It goes to whoever looks at
// reports (app/reports/page.tsx), and whoever's reported isn't told.

export const REASONS = {
  nudity: "Nudity or something sexual",
  hate: "Hate, threats or bullying",
  permission: "A photo of someone who didn't agree to it",
  pretending: "Pretending to be someone else",
  spam: "Spam or a scam",
  other: "Something else",
} as const
type Reason = keyof typeof REASONS

export function ReportSheet({ of, onClose }: { of: { post: Id<"posts"> } | { username: string }; onClose: () => void }) {
  const send = useDeviceMutation(api.reports.send)
  const { busy, problem, attempt } = useAttempt()
  const [reason, setReason] = useState<Reason | null>(null)
  const [more, setMore] = useState("")
  const [sent, setSent] = useState(false)
  const form = useId()
  return (
    <Sheet title={"post" in of ? "REPORT POST" : "REPORT PROFILE"} onClose={onClose}>
      {(close) =>
        sent ? (
          <div role="status" className="flex flex-col gap-5 pb-1">
            <DrawnTick className="h-10 w-10" />
            <p className={note}>Thanks. It&apos;ll be looked at, and taken down if it breaks the rules. They aren&apos;t told that you reported it.</p>
            <button type="button" onClick={close} className={doneButton}>
              DONE
            </button>
          </div>
        ) : (
          <form
            id={form}
            onSubmit={async (event) => {
              event.preventDefault()
              if (reason && (await attempt("send", () => send({ ...of, reason, note: more })))) setSent(true)
            }}
            className="flex flex-col gap-5 pb-1"
          >
            <fieldset className="flex flex-col">
              <legend className={`${note} pb-2`}>What&apos;s wrong with it?</legend>
              {(Object.keys(REASONS) as Reason[]).map((key) => (
                <label key={key} className="flex min-h-12 cursor-pointer items-center gap-3 border-b border-black/10 dark:border-white/10">
                  <input type="radio" name="reason" checked={reason === key} onChange={() => setReason(key)} className="h-4 w-4 shrink-0 accent-black dark:accent-white" />
                  <span className="sentence text-[14px]">{REASONS[key]}</span>
                </label>
              ))}
            </fieldset>
            <label className="flex flex-col gap-2">
              <span className={fieldName}>ANYTHING ELSE</span>
              <textarea value={more} onChange={(event) => setMore(event.target.value)} maxLength={300} rows={3} placeholder="OPTIONAL" className={`${field} as-typed py-2.5`} />
            </label>
            <Foot>
              <Problem>{problem}</Problem>
              <button type="submit" form={form} disabled={reason === null || busy !== null} className={doneButton}>
                {busy ? "SENDING…" : "SEND REPORT"}
              </button>
            </Foot>
            <p className={note}>
              What isn&apos;t allowed is in the{" "}
              <Link href={besidePage("/terms")} target="_blank" className="underline underline-offset-4 hover:no-underline">
                Terms of Service
              </Link>
              .
            </p>
          </form>
        )
      }
    </Sheet>
  )
}
