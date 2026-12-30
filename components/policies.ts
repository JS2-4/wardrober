// PRIVACY, TERMS and ACCESSIBILITY, by their addresses (./PolicyPage.tsx).
export const POLICIES = [
  { href: "/privacy", label: "PRIVACY" },
  { href: "/terms", label: "TERMS" },
  { href: "/accessibility", label: "ACCESSIBILITY" },
] as const

/** Whether a page is one of them. */
export const isPolicyPage = (pathname: string) => POLICIES.some(({ href }) => href === pathname)
