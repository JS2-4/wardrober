"use client"

import { useMemo, useSyncExternalStore } from "react"
import { encode } from "uqr"

// OPEN ON YOUR PHONE: a QR code of the app's own address, for someone trying
// it on a computer. It's made to be used on a phone (it installs to a home
// screen like an app), and a camera pointed at the screen is the quickest
// way there. Only shown on a computer: a big screen with a mouse.
const DESKTOP = "(hover: hover) and (pointer: fine) and (min-width: 1024px)"

function subscribe(onChange: () => void) {
  const query = window.matchMedia(DESKTOP)
  query.addEventListener("change", onChange)
  return () => query.removeEventListener("change", onChange)
}

export function useOnComputer(): boolean {
  return useSyncExternalStore(subscribe, () => window.matchMedia(DESKTOP).matches, () => false)
}

/**
 * The code, black on white whatever the theme: dark on light is what every
 * phone camera reads. Square modules, with the quiet border codes need.
 */
export function PhoneQr({ size = 112 }: { size?: number }) {
  const address = typeof window === "undefined" ? "" : window.location.origin
  const code = useMemo(() => (address ? encode(address, { ecc: "M", border: 2 }) : null), [address])
  if (!code) return null
  let path = ""
  code.data.forEach((row, y) =>
    row.forEach((dark, x) => {
      if (dark) path += `M${x} ${y}h1v1h-1z`
    })
  )
  return (
    <svg
      role="img"
      aria-label={`QR code for ${address}`}
      viewBox={`0 0 ${code.size} ${code.size}`}
      width={size}
      height={size}
      shapeRendering="crispEdges"
      className="shrink-0 rounded-lg"
    >
      <rect width={code.size} height={code.size} fill="#ffffff" />
      <path d={path} fill="#000000" />
    </svg>
  )
}
