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
    <p role="status" className="text-[10px] leading-relaxed tracking-widest text-black/50 dark:text-white/50">
      {left === 0
        ? `NONE LEFT TODAY, SO PHOTOS KEEP THEIR PLAIN CUT-OUT. MORE AT ${nextDay().toUpperCase()}.`
        : `${left} LEFT TODAY.`}
    </p>
  )
}
