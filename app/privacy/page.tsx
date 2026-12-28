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
//   profiles             convex/profiles.ts (seenBy), posts.ts, follows.ts
//
// Not on it, since it's off: outfits pictured on the model, which would send
// Cloudflare the pieces' photos (modelsOn in convex/outfits.ts).

const UPDATED = "December 28, 2026"

export const metadata: Metadata = {
  title: "Privacy policy · Wardrober",
  description: "What Wardrober keeps about you, who else sees it, and how to delete it.",
}

const services = (Object.keys(SIGN_IN) as Service[]).filter((service) => SIGN_IN[service]).map((service) => SERVICE_NAMES[service])
const service = services.join(" or ")

// Solid black (white in the dark), all capitals, and one size throughout: a
// heading is set apart by being bold, not bigger or by paler text around it.
// The capitals are the styling's (uppercase on the page), so the words below
// stay sentences for a screen reader.
const heading = "font-bold tracking-wide text-balance"

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-3 border-t border-black/10 pt-7 dark:border-white/10">
      <h2 className={heading}>{title}</h2>
      {children}
    </section>
  )
}

const List = ({ children }: { children: ReactNode }) => <ul className="flex list-disc flex-col gap-2 pl-5">{children}</ul>
const Out = ({ href, children }: { href: string; children: ReactNode }) => (
  <a href={href} target="_blank" rel="noopener noreferrer" className="underline underline-offset-4 hover:no-underline">
    {children}
  </a>
)

export default function PrivacyPage() {
  return (
    <main className="flex min-h-dvh flex-col bg-white text-black tracking-normal uppercase dark:bg-neutral-950 dark:text-white">
      <header className="flex shrink-0 items-center px-5 py-5 lg:px-6">
        <Link href="/" className="text-xs tracking-[0.3em]">
          WARDROBER
        </Link>
      </header>
      <article className="mx-auto flex w-full max-w-[640px] flex-col gap-8 px-5 pt-6 pb-24 text-base leading-relaxed text-pretty">
        <div className="flex flex-col gap-3">
          <h1 className={heading}>PRIVACY POLICY</h1>
          <p>Last updated: {UPDATED}</p>
          <p>
            Wardrober is a personal project by Joseph Son. This page says what it keeps about you, who else sees it, and how to
            delete it.
          </p>
          <List>
            <li>Your closet is private unless you share or post something from it yourself.</li>
            <li>You don&apos;t need an account to use it. Only a profile takes one.</li>
            <li>There are no ads and no tracking, and nothing about you is sold.</li>
            <li>Photos of your clothes are sent to AI services to be described, rated and tidied up.</li>
          </List>
        </div>

        <Section title="WHAT IT KEEPS">
          <List>
            <li>
              Your clothes and outfits: their photos, what you or the AI write about them (such as name, brand,
              color, size and price), your collections, and how often you&apos;ve worn them.
            </li>
            <li>
              Your calendar: the days you wore each outfit, and any selfies you add.
            </li>
            <li>
              Your measurements, if you enter them in Sizing Help: height, weight, sex and body measurements, and
              the size charts you add.
            </li>
            <li>
              Stars you give to outfits and pieces other people share with you.
            </li>
            <li>
              A daily count of how much AI your closet has used, and how many people you&apos;ve asked to follow, which is cleared out
              in the days after.
            </li>
            <li>
              Your profile, if you make one: its username, name, bio and photo, what you post and any selfie you add to
              it, who follows you, who you follow, who you&apos;ve blocked, the likes and stars you give to posts, and your
              notifications.
            </li>
            {service && (
              <li>
                If you sign in with {service}: an ID that {service} gives your account, and part of your email
                address, like &ldquo;jo&bull;&bull;&bull;&bull;@gmail.com&rdquo;, to tell one account from another. Your name,
                picture and full address may be sent to Wardrober when you sign in, but they aren&apos;t kept. They&apos;re only
                used to sign you in.
              </li>
            )}
          </List>
          <p>
            Photos of your clothes have their background removed on your own phone or computer before they&apos;re saved, and the
            location your camera may have written into a photo, or a selfie, is left out.
          </p>
          <p>
            Your browser also keeps the key to your closet, your settings, and whether you&apos;re signed in. Wardrober sets no
            cookies.
          </p>
        </Section>

        <Section title="WHO ELSE SEES IT">
          <List>
            <li>
              Convex stores your closet and its photos, encrypted, and runs Wardrober&apos;s server. (
              <Out href="https://www.convex.dev/security">Convex&apos;s security</Out>)
            </li>
            <li>
              Vercel hosts the site. Like any web host, it sees your IP address and which browser you use. (
              <Out href="https://vercel.com/legal/privacy-policy">Vercel&apos;s privacy policy</Out>)
            </li>
            <li>
              Anthropic makes the AI that names, describes and rates your clothes. It&apos;s sent photos of your
              pieces, the pieces in your outfits, your size charts, and what&apos;s written about your clothes, and it looks
              fragrances up on the web. Guided Shuffle also sends it the occasion and tags you type, and today&apos;s date, to pick an
              outfit. Wardrober doesn&apos;t keep those. When you add a
              piece, it&apos;s also sent a small copy of the photo as you took it, background included, to suggest its category.
              Anthropic says it doesn&apos;t train its AI on this, and deletes it within 30 days except where it has to keep it
              longer, such as for safety or the law. (<Out href="https://www.anthropic.com/legal/privacy">Anthropic&apos;s privacy policy</Out>)
            </li>
            <li>
              Google makes the AI behind Enhance Photos, which is on unless you switch it off when you add a photo.
              It&apos;s sent the photo with its background removed. Google says it doesn&apos;t use this to improve its products,
              and keeps it for a limited time only to catch misuse. (
              <Out href="https://policies.google.com/privacy">Google&apos;s privacy policy</Out>)
            </li>
            {service && (
              <li>
                {service} knows you use Wardrober if you sign in with it, but not what&apos;s in your closet.
              </li>
            )}
            <li>
              Me. I run the database, so I&apos;m able to see what&apos;s in it. I only look when something&apos;s
              broken or you ask me for help.
            </li>
          </List>
          <p>Your selfies, measurements, prices and calendar are never sent to AI.</p>
        </Section>

        <Section title="WHAT SHARING SHOWS">
          <p>
            Sharing an outfit or a piece makes a link that anyone who has it can open. It shows the photos, name, brand and type,
            and for an outfit its description and tags. A piece&apos;s price only shows if you choose to include it. It doesn&apos;t
            say whose it is. The selfies on your calendar and your measurements are never on it.
          </p>
          <p>
            Stop Sharing ends the link. If someone saved a photo, or copied the photo&apos;s own address, they still have it. A
            photo&apos;s address stops working when you delete the photo.
          </p>
        </Section>

        <Section title="WHAT A PROFILE SHOWS">
          <p>You don&apos;t have a profile unless you make one. If you do:</p>
          <List>
            <li>Anyone can see its username, name, photo and bio, and how many followers and people followed it has.</li>
            <li>Anyone with a profile of their own can find it by searching for its username or name, private or not.</li>
            <li>
              It may be suggested to other people with a profile. A private one is only suggested to people it follows, and to people
              who follow one of its followers, who are told which. Switch off Suggest My Profile, in Edit Profile, and it&apos;s never
              suggested to anyone.
            </li>
            <li>
              It starts private: only followers you approve can see your posts, who follows you and who you follow. If you make it
              public, anyone can.
            </li>
            <li>
              A post shows its photos, name, brand and type, an outfit&apos;s tags and pieces, and your caption. Never a price. If you
              add a selfie to an outfit&apos;s post, everyone who can see the post sees it.
            </li>
            <li>
              If you turn on likes for a post, everyone who can see it sees how many it has, and you&apos;re told who liked it. If
              you turn on star ratings, only you see how many there are and their average. You&apos;re told when there&apos;s a new
              one, but never who gave it.
            </li>
            <li>
              Only you see your calendar, unless you switch on Show My Calendar. Then your followers see every outfit you wore, and on
              which day, posted or not.
            </li>
            <li>
              Only you see the selfies on your calendar, unless you also switch on Show My Fit Pictures. Then your followers see all of
              them, including ones you added before. Switch it off and they&apos;re hidden again, but someone who saved a photo, or
              copied its address, still has it. Deleting the selfie stops the address working.
            </li>
            <li>
              Posting an outfit marks it worn on your calendar too, on the day you pick, with a copy of the post&apos;s selfie, unless
              you switch that off. Removing the post doesn&apos;t change your calendar.
            </li>
            <li>Someone you block can&apos;t open your profile while they&apos;re using their closet, and isn&apos;t told why.</li>
          </List>
          <p>Followers can save what they see, as anyone with a shared link can.</p>
        </Section>

        <Section title="HOW LONG IT'S KEPT, AND DELETING IT">
          <p>Your closet is kept until you delete it.</p>
          <List>
            <li>
              Deleting a piece, an outfit, a size chart or a selfie deletes its photos with it, and removing a post deletes its
              selfie. A copy may stay in Convex&apos;s own backups for a while.
            </li>
            {service && (
              <li>Remove Account, in Settings, forgets your {service} account. Your closet stays, on its recovery code.</li>
            )}
            <li>Delete Profile, in Edit Profile, deletes your profile, its photo, its posts, its followers and the likes and stars you gave. Your closet stays.</li>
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
