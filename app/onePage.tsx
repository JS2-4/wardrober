"use client"

import { Suspense, type ComponentType } from "react"
import { useSearchParams } from "next/navigation"

/**
 * The iPhone app's one page for every piece, outfit or person
 * (app/address.ts), from the site's page for each. Another one's a new page,
 * as it is there.
 */
export function onePage(Page: ComponentType) {
  function Which() {
    return <Page key={useSearchParams().get("id")} />
  }
  return function OnePage() {
    return (
      <Suspense>
        <Which />
      </Suspense>
    )
  }
}
