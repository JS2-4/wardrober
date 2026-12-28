"use client"

import { api } from "@/convex/_generated/api"
import { useDeviceQuery } from "@/contexts/device"

// Under the ENHANCE PHOTOS switch while it's on: how many are left today
// (convex/aiBudget.ts), once there aren't many. Nothing before that, or for a
// closet with no limit.
const FEW = 5

/** When the day starts again, midnight UTC, on this phone's clock: "4:00 PM". */
function nextDay(): string {
  const now = new Date()
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1)).toLocaleTimeString(undefined, {
    hour: "numeric",
    minute: "2-digit",
  })
}

export function EnhancesLeft({ on }: { on: boolean }) {
  const left = useDeviceQuery(api.aiBudget.enhancesLeft, on ? {} : "skip")
  if (left === undefined || left === null || left > FEW) return null
  return (
    <p role="status" className="sentence text-black/60 dark:text-white/60">
      {left === 0
        ? `None left today, so photos keep their plain cut-out. More at ${nextDay()}.`
        : `${left} left today.`}
    </p>
  )
}
