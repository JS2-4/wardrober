import type { Metadata } from "next"

// People's profiles stay out of search engines, public or not: a link is for
// whoever it's given to.
export const metadata: Metadata = {
  title: "Profile · Wardrober",
  robots: { index: false, follow: false },
}

export default function ProfilesLayout({ children }: { children: React.ReactNode }) {
  return children
}
