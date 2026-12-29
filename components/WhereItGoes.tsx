"use client"

import { api } from "@/convex/_generated/api"
import { useDeviceResult } from "@/contexts/device"

/**
 * What becomes of a piece or an outfit that's deleted, for the question
 * before it is: RECENTLY DELETED (convex/deleted.ts), or nothing, for one of
 * the demo's. The server's asked, so that it's never promised by a page
 * whose server doesn't keep them.
 */
export function WhereItGoes({ example }: { example: boolean }) {
  const { data: days, error } = useDeviceResult(api.deleted.days, example ? "skip" : {})
  if (example || error) return <>This can&apos;t be undone.</>
  return days === undefined ? null : (
    <>
      You can put it back for {days} days, from Recently Deleted in Settings.
    </>
  )
}
