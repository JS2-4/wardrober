"use client"

import type { ReactNode } from "react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import { sayPassing } from "./asLeft"
import { isPolicyPage } from "./policies"

/**
 * A link to one of the policies. From another of them, it takes that one's
 * place rather than going on from it, so that ‹ is always back to where they
 * were opened, SETTINGS, however many have been read since.
 */
export function PolicyLink({ href, className, onGo, children }: { href: string; className: string; onGo?: () => void; children: ReactNode }) {
  const pathname = usePathname()
  const from = isPolicyPage(pathname)
  return (
    <Link href={href} replace={from} onClick={onGo} onNavigate={() => from && pathname !== href && sayPassing(true)} className={className}>
      {children}
    </Link>
  )
}
