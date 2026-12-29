import Link from "next/link"
import type { ReactNode } from "react"

// PRIVACY, TERMS and ACCESSIBILITY (app/privacy, app/terms,
// app/accessibility): how the three are laid out, and the links to them, in
// SETTINGS, TRY WARDROBER and along the bottom of each.

export const POLICIES = [
  { href: "/privacy", label: "PRIVACY" },
  { href: "/terms", label: "TERMS" },
  { href: "/accessibility", label: "ACCESSIBILITY" },
] as const

/** Whether a page is one of them. */
export const isPolicyPage = (pathname: string) => POLICIES.some(({ href }) => href === pathname)

export function PolicyLinks({ className = "", onGo }: { className?: string; onGo?: () => void }) {
  return (
    <nav aria-label="Policies" className={`flex flex-wrap items-center justify-center gap-x-5 ${className}`}>
      {POLICIES.map(({ href, label }) => (
        <Link
          key={href}
          href={href}
          onClick={onGo}
          className="py-2 text-[10px] tracking-widest text-black/60 underline-offset-4 transition-colors hover:text-black hover:underline dark:text-white/60 dark:hover:text-white"
        >
          {label}
        </Link>
      ))}
    </nav>
  )
}

// Solid black (white in the dark), all capitals, and one size throughout: a
// heading is set apart by being bold, not bigger or by paler text around it.
// The capitals are the styling's (uppercase on the page), so the words
// themselves stay sentences for a screen reader.
const heading = "font-bold tracking-wide text-balance"

/** `intro` is what comes under the title and the date. */
export function PolicyPage({ title, updated, intro, children }: { title: string; updated: string; intro: ReactNode; children: ReactNode }) {
  return (
    <main className="flex min-h-dvh flex-col bg-white text-black tracking-normal uppercase dark:bg-neutral-950 dark:text-white">
      <header className="flex shrink-0 items-center px-5 py-5 lg:px-6">
        <Link href="/" className="text-xs tracking-[0.3em]">
          WARDROBER
        </Link>
      </header>
      <article className="mx-auto flex w-full max-w-[640px] flex-col gap-8 px-5 pt-6 pb-16 text-base leading-relaxed text-pretty">
        <div className="flex flex-col gap-3">
          <h1 className={heading}>{title}</h1>
          <p>Last updated: {updated}</p>
          {intro}
        </div>
        {children}
      </article>
      <PolicyLinks className="px-5 pb-12" />
    </main>
  )
}

export function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-3 border-t border-black/10 pt-7 dark:border-white/10">
      <h2 className={heading}>{title}</h2>
      {children}
    </section>
  )
}

export const List = ({ children }: { children: ReactNode }) => <ul className="flex list-disc flex-col gap-2 pl-5">{children}</ul>

const link = "underline underline-offset-4 hover:no-underline"
export const Out = ({ href, children }: { href: string; children: ReactNode }) => (
  <a href={href} target="_blank" rel="noopener noreferrer" className={link}>
    {children}
  </a>
)
export const To = ({ href, children }: { href: string; children: ReactNode }) => (
  <Link href={href} className={link}>
    {children}
  </Link>
)

/** Where to reach Joseph, on all three. */
export const MySite = () => <Out href="https://js2-4.github.io/#contact">my site</Out>
