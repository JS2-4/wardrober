"use client"

import { useEffect, useState } from "react"

/**
 * A URL to show a file picked in the browser (a photo before it's uploaded),
 * or null without one. It's revoked once the file changes or the component
 * goes, so previews don't pile up in memory.
 */
export function useObjectUrl(file: Blob | null): string | null {
  // With the file it's for: the last one's URL is no good for the next.
  const [made, setMade] = useState<{ file: Blob; url: string } | null>(null)
  useEffect(() => {
    if (!file) return
    const url = URL.createObjectURL(file)
    // An object URL is a resource outside React, made and let go of in step
    // with the file, which is what an effect is for; the state is only how
    // the render gets it. The lint rule can't tell that apart from deriving
    // state in an effect.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setMade({ file, url })
    return () => URL.revokeObjectURL(url)
  }, [file])
  return file && made?.file === file ? made.url : null
}
