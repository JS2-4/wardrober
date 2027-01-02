import type { Metadata } from "next"
import { DAYS_KEPT } from "@/convex/daysKept"
import { List, MySite, Out, PolicyPage, Section } from "@/components/PolicyPage"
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
//   asking about AI      convex/aiChoice.ts
//   reports              convex/reports.ts
//   deleting it all      convex/closet.ts
//   deleting some of it  convex/deleted.ts, crons.ts
//   signing in           convex/accounts.ts (createGoogleUser, hiddenEmail)
//   what goes to AI      convex/analyze.ts, analyzeOutfit.ts, pieceTags.ts,
//                        wardrobeSummary.ts, sizingRead.ts, enhance.ts
//   photos on the way in app/photoPipeline.ts
//   shared pages         convex/outfits.ts sharedOutfit, pieceShare.ts sharedPiece
//   profiles             convex/profiles.ts (seenBy), posts.ts, follows.ts
//
// Not on it, since it's off: outfits pictured on the model, which would send
// Cloudflare the pieces' photos (modelsOn in convex/outfits.ts).

const UPDATED = "January 2, 2027"

export const metadata: Metadata = {
  title: "Privacy policy · Wardrober",
  description: "What Wardrober keeps about you, who else sees it, and how to delete it.",
}

const services = (Object.keys(SIGN_IN) as Service[]).filter((service) => SIGN_IN[service]).map((service) => SERVICE_NAMES[service])
const service = services.join(" or ")

export default function PrivacyPage() {
  return (
    <PolicyPage
      title="PRIVACY POLICY"
      updated={UPDATED}
      intro={
        <>
          <p>
            Wardrober is a personal project by Joseph Son. This page says what it keeps about you, who else sees it, and how to
            delete it.
          </p>
          <List>
            <li>Your closet is private unless you share or post something from it yourself.</li>
            <li>You don&apos;t need an account to use it. Only a profile takes one.</li>
            <li>There are no ads and no tracking, and nothing about you is sold.</li>
            <li>Photos of your clothes go to AI services to be described, rated and tidied up, but only if you say they can.</li>
          </List>
        </>
      }
    >
      <Section title="WHAT IT KEEPS">
        <List>
          <li>
            Your clothes and outfits: their photos, what you or the AI write about them (such as name, brand,
            color, size and price), your collections, how often you&apos;ve worn them, and which you&apos;ve marked out of season.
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
          <li>Whether you&apos;ve said AI can be used with your clothes.</li>
          <li>If you report a post or a profile: which one, why, and anything you wrote about it.</li>
          <li>
            A daily count of how much AI your closet has used, and how many people you&apos;ve asked to follow, which is cleared out
            in the days after.
          </li>
          <li>
            Your profile, if you make one: its username, name, photo and banner, what you post and any selfie you add to it, who
            follows you, who you follow, who you&apos;ve blocked, the likes and stars you give to posts, and your notifications.
            Profiles used to have a bio: if you wrote one, it&apos;s still kept, but nobody&apos;s shown it.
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
          Photos of your clothes have their background removed on your own phone or computer. Each is also kept as you took it,
          background included, so it can be enhanced later. Only your closet has that one: it&apos;s never on your profile or in
          anything you share, and it&apos;s deleted with the piece. The location your camera may have written into a photo, or a
          selfie, is left out.
        </p>
        <p>
          Your browser also keeps the key to your closet, your settings, and whether you&apos;re signed in. Wardrober sets no
          cookies.
        </p>
      </Section>

      <Section title="WHO ELSE SEES IT">
        <p>
          Wardrober asks before anything of yours goes to AI. Until you say yes, nothing is sent to Anthropic or Google&apos;s AI. You
          can change your answer with Use AI, in Settings → AI Features.
        </p>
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
            Google makes the AI behind Enhance Photos, which is on unless you switch it off when you add a photo, and which you
            can switch on or off when you edit a piece. It&apos;s sent the photo as you took it, background included, and for
            the back of a piece, the finished photo of its front too, so that the two match. If you
            added the piece before those were kept, it&apos;s sent the one with its background removed. Wardrober keeps what comes back only
            until the photo&apos;s finished, or for a week at most. Google says it doesn&apos;t use this to improve its products,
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
            broken or you ask me for help. If a post or a profile is reported, I&apos;m shown it, private or not, to decide whether it
            stays. Nobody&apos;s told who reported them.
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
          photo&apos;s address stops working once the photo&apos;s deleted for good.
        </p>
      </Section>

      <Section title="WHAT A PROFILE SHOWS">
        <p>You don&apos;t have a profile unless you make one. If you do:</p>
        <List>
          <li>
            Anyone can see its username, name, photo and banner, how many outfits it&apos;s posted, how many followers and people
            followed it has, and its log streak: how many days in a row you&apos;ve logged an outfit, whether or not you share them.
          </li>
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
            If you turn on likes for a post, everyone who can see it sees how many it has. Only you see who they&apos;re from:
            you&apos;re told of each one, and the number of likes on your post lists them. If you turn on star ratings, only you see
            how many there are and their average. You&apos;re told when there&apos;s a new one, but never who gave it.
          </li>
          <li>
            Only you see your calendar, unless you switch on Show My Calendar. Then your followers see every outfit you wore, and on
            which day, posted or not, except any you switch off with Share On My Profile, on its day. They aren&apos;t told
            there&apos;s one.
          </li>
          <li>
            Only you see the selfies on your calendar, unless you also switch on Show My Fit Pictures. Then your followers see the
            ones with every outfit you share there, including ones you added before. Switch it off and they&apos;re hidden again, but
            someone who saved a photo, or copied its address, still has it. Deleting the selfie stops the address working.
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
            A piece or an outfit you delete leaves your closet, your profile and any link you shared straight away. It&apos;s kept in
            Recently Deleted, in Settings → Data &amp; Backup, for {DAYS_KEPT} days so you can put it back, then it&apos;s deleted for good with
            its photos. Delete All Now, there, does that at once.
          </li>
          <li>
            Deleting a size chart or a selfie deletes its photo with it, and removing a post deletes its selfie. A copy of anything may
            stay in Convex&apos;s own backups for a while.
          </li>
          {service && (
            <li>Remove Account, in Settings → Account, forgets your {service} account. Your closet stays, on its recovery code.</li>
          )}
          <li>Delete Profile, in Edit Profile, deletes your profile, its photo, its posts, its followers and the likes and stars you gave. Your closet stays.</li>
          <li>Backup, in Settings → Data &amp; Backup → Codes &amp; Backups, saves a copy of your whole closet as a file you can keep.</li>
          <li>
            Delete My Closet, in Settings → Data &amp; Backup, deletes everything: your pieces, outfits, calendar, selfies, measurements, size charts,
            profile, posts and account, and what&apos;s in Recently Deleted. It can&apos;t be undone, though Convex&apos;s backups may hold a copy for a while too. If you
            reported something, the report stays, but not that it was you.
          </li>
        </List>
        <p>
          If you lose your recovery code, clear your browser and haven&apos;t signed in, nobody can tell which closet was yours,
          including me. It can&apos;t be given back or found to delete.
        </p>
      </Section>

      <Section title="KEEPING IT SAFE">
        <p>
          Your recovery code opens your closet, so treat it like a password. If someone else may have it, use New Code, in Settings → Data &amp; Backup → Codes &amp; Backups:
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
          any question, reach me through <MySite />.
        </p>
      </Section>
    </PolicyPage>
  )
}
