import type { Metadata } from "next"
import Link from "next/link"
import type { ReactNode } from "react"
import { SERVICE_NAMES, SIGN_IN, type Service } from "@/convex/signInServices"

// PRIVACY: what the app keeps, who else sees it, and how to be rid of it.
// Linked from SETTINGS and the DEMO MODE question, and given to Google for its
// sign-in page (README, "Sign-in").
//
// It has to stay true (tests/privacy.test.ts notices a new table, but nothing
// else will). Change it, and UPDATED, along with anything that keeps
// something new, sends something somewhere new, or shows more on a shared
// page. What each part is about:
//
//   what's kept          convex/schema.ts
//   signing in           convex/accounts.ts (createGoogleUser, hiddenEmail)
//   what goes to AI      convex/analyze.ts, analyzeOutfit.ts, pieceTags.ts,
//                        wardrobeSummary.ts, sizingRead.ts, enhance.ts
//   photos on the way in app/photoPipeline.ts
//   shared pages         convex/outfits.ts sharedOutfit, pieceShare.ts sharedPiece
//
// Not on it, since it's off: outfits pictured on the model, which would send
// Cloudflare the pieces' photos (modelsOn in convex/outfits.ts).

const UPDATED = "December 27, 2026"

export const metadata: Metadata = {
  title: "Privacy · Wardrober",
  description: "What Wardrober keeps about you, who else sees it, and how to delete it.",
}

const services = (Object.keys(SIGN_IN) as Service[]).filter((service) => SIGN_IN[service]).map((service) => SERVICE_NAMES[service])
const service = services.join(" or ")

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-3 border-t border-black/10 pt-7 dark:border-white/10">
      <h2 className="text-xs tracking-[0.2em] text-black dark:text-white">{title}</h2>
      {children}
    </section>
  )
}

const List = ({ children }: { children: ReactNode }) => <ul className="flex list-disc flex-col gap-2 pl-5 marker:text-black/30 dark:marker:text-white/30">{children}</ul>
const Strong = ({ children }: { children: ReactNode }) => <strong className="font-medium text-black dark:text-white">{children}</strong>
const Out = ({ href, children }: { href: string; children: ReactNode }) => (
  <a href={href} target="_blank" rel="noopener noreferrer" className="underline decoration-black/30 underline-offset-4 hover:decoration-black dark:decoration-white/30 dark:hover:decoration-white">
    {children}
  </a>
)

export default function PrivacyPage() {
  return (
    <main className="flex min-h-dvh flex-col bg-white text-black dark:bg-neutral-950 dark:text-white">
      <header className="flex shrink-0 items-center px-5 py-5 lg:px-6">
        <Link href="/" className="text-xs tracking-[0.3em]">
          WARDROBER
        </Link>
      </header>
      <article className="mx-auto flex w-full max-w-[640px] flex-col gap-8 px-5 pt-6 pb-24 text-[15px] leading-relaxed text-black/70 dark:text-white/70">
        <div className="flex flex-col gap-3">
          <h1 className="text-[26px] leading-tight tracking-wide text-black dark:text-white">Privacy</h1>
          <p className="text-[13px] text-black/50 dark:text-white/50">Updated {UPDATED}</p>
          <p>
            Wardrober is a personal project by Joseph Son. This page says what it keeps about you, who else sees it, and how to
            delete it.
          </p>
          <List>
            <li>Your closet is private unless you share something from it yourself.</li>
            <li>You don&apos;t need an account to use it.</li>
            <li>There are no ads and no tracking, and nothing about you is sold.</li>
            <li>Photos of your clothes are sent to AI services to be described, rated and tidied up.</li>
          </List>
        </div>

        <Section title="WHAT IT KEEPS">
          <List>
            <li>
              <Strong>Your clothes and outfits:</Strong> their photos, what you or the AI write about them (such as name, brand,
              color, size and price), your collections, and how often you&apos;ve worn them.
            </li>
            <li>
              <Strong>Your calendar:</Strong> the days you wore each outfit, and any selfies you add.
            </li>
            <li>
              <Strong>Your measurements, if you enter them</Strong> in Sizing Help: height, weight, sex and body measurements, and
              the size charts you add.
            </li>
            <li>
              <Strong>Stars</Strong> you give to outfits and pieces other people share with you.
            </li>
            <li>
              <Strong>A daily count</Strong> of how much AI your closet has used, which is cleared out in the days after.
            </li>
            {service && (
              <li>
                <Strong>If you sign in with {service}:</Strong> an ID that {service} gives your account, and part of your email
                address, like &ldquo;jo&bull;&bull;&bull;&bull;@gmail.com&rdquo;, to tell one account from another. Your name,
                picture and full address may be sent to Wardrober when you sign in, but they aren&apos;t kept. They&apos;re only
                used to sign you in.
              </li>
            )}
          </List>
          <p>
            Photos of your clothes have their background removed on your own phone or computer before they&apos;re saved, and the
            location your camera may have written into a photo is left out.
          </p>
          <p>
            Your browser also keeps the key to your closet, your settings, and whether you&apos;re signed in. Wardrober sets no
            cookies.
          </p>
        </Section>

        <Section title="WHO ELSE SEES IT">
          <List>
            <li>
              <Strong>Convex</Strong> stores your closet and its photos, encrypted, and runs Wardrober&apos;s server. (
              <Out href="https://www.convex.dev/security">Convex&apos;s security</Out>)
            </li>
            <li>
              <Strong>Vercel</Strong> hosts the site. Like any web host, it sees your IP address and which browser you use. (
              <Out href="https://vercel.com/legal/privacy-policy">Vercel&apos;s privacy policy</Out>)
            </li>
            <li>
              <Strong>Anthropic</Strong> makes the AI that names, describes and rates your clothes. It&apos;s sent photos of your
              pieces, the pieces in your outfits, your size charts, and what&apos;s written about your clothes, and it looks
              fragrances up on the web. When you add a
              piece, it&apos;s also sent a small copy of the photo as you took it, background included, to suggest its category.
              Anthropic says it doesn&apos;t train its AI on this, and deletes it within 30 days except where it has to keep it
              longer, such as for safety or the law. (<Out href="https://www.anthropic.com/legal/privacy">Anthropic&apos;s privacy policy</Out>)
            </li>
            <li>
              <Strong>Google</Strong> makes the AI behind Enhance Photos, which is on unless you switch it off when you add a photo.
              It&apos;s sent the photo with its background removed. Google says it doesn&apos;t use this to improve its products,
              and keeps it for a limited time only to catch misuse. (
              <Out href="https://policies.google.com/privacy">Google&apos;s privacy policy</Out>)
            </li>
            {service && (
              <li>
                <Strong>{service}</Strong> knows you use Wardrober if you sign in with it, but not what&apos;s in your closet.
              </li>
            )}
            <li>
              <Strong>Me.</Strong> I run the database, so I&apos;m able to see what&apos;s in it. I only look when something&apos;s
              broken or you ask me for help.
            </li>
          </List>
          <p>Your selfies, measurements, prices and calendar are never sent to AI.</p>
        </Section>

        <Section title="WHAT SHARING SHOWS">
          <p>
            Sharing an outfit or a piece makes a link that anyone who has it can open. It shows the photos, name, brand and type,
            and for an outfit its description and tags. A piece&apos;s price only shows if you choose to include it. It doesn&apos;t
            say whose it is. Your calendar, selfies and measurements can&apos;t be shared.
          </p>
          <p>
            Stop Sharing ends the link. If someone saved a photo, or copied the photo&apos;s own address, they still have it. A
            photo&apos;s address stops working when you delete the photo.
          </p>
        </Section>

        <Section title="HOW LONG IT'S KEPT, AND DELETING IT">
          <p>Your closet is kept until you delete it.</p>
          <List>
            <li>
              Deleting a piece, an outfit, a size chart or a selfie deletes its photos with it. A copy may stay in Convex&apos;s own
              backups for a while.
            </li>
            {service && (
              <li>Remove Account, in Settings, forgets your {service} account. Your closet stays, on its recovery code.</li>
            )}
            <li>Backup, in Settings, saves a copy of your whole closet as a file you can keep.</li>
            <li>To have your whole closet deleted, contact me.</li>
          </List>
          <p>
            If you lose your recovery code, clear your browser and haven&apos;t signed in, nobody can tell which closet was yours,
            including me. It can&apos;t be given back or found to delete.
          </p>
        </Section>

        <Section title="KEEPING IT SAFE">
          <p>
            Your recovery code opens your closet, so treat it like a password. If someone else may have it, use New Code in Settings:
            the old one stops working straight away.
          </p>
        </Section>

        <Section title="AGE">
          <p>Wardrober is for people aged 18 and over. Google&apos;s AI, which it uses, requires that.</p>
        </Section>

        <Section title="CHANGES AND CONTACT">
          <p>If this changes, the date at the top will too.</p>
          <p>
            Depending on where you live, you may have a legal right to see, correct or delete what&apos;s kept about you. For that, or
            any question, reach me through <Out href="https://js2-4.github.io/#contact">my site</Out>.
          </p>
        </Section>
      </article>
    </main>
  )
}
