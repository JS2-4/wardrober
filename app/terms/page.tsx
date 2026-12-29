import type { Metadata } from "next"
import { List, MySite, PolicyPage, Section, To } from "@/components/PolicyPage"
import { SERVICE_NAMES, SIGN_IN, type Service } from "@/convex/signInServices"

// TERMS: the rules for using the app. Linked from SETTINGS, TRY WARDROBER and
// where a profile's made (app/profile/ProfileForm.tsx), and given to Google
// with PRIVACY (README, "Sign-in"). Not a lawyer's work: it's worth one
// reading it before there's money in it. Change UPDATED along with it.

const UPDATED = "December 28, 2026"

export const metadata: Metadata = {
  title: "Terms of service · Wardrober",
  description: "The rules for using Wardrober.",
}

const services = (Object.keys(SIGN_IN) as Service[]).filter((service) => SIGN_IN[service]).map((service) => SERVICE_NAMES[service])
const service = services.join(" or ")

export default function TermsPage() {
  return (
    <PolicyPage
      title="TERMS OF SERVICE"
      updated={UPDATED}
      intro={
        <>
          <p>
            Wardrober is a personal project by Joseph Son, and it&apos;s free. These are the rules for using it. By using it, you agree
            to them. If you don&apos;t, please don&apos;t use it.
          </p>
          <List>
            <li>Your photos, and what you write, stay yours.</li>
            <li>Only post what you have the right to, and be decent to people.</li>
            <li>The AI gets things wrong. Take what it says as a suggestion.</li>
            <li>It&apos;s free and comes as it is, so keep your own copy of anything you&apos;d hate to lose.</li>
          </List>
        </>
      }
    >
      <Section title="WHO CAN USE IT">
        <p>You have to be 18 or over.</p>
      </Section>

      <Section title="LOOKING AFTER YOUR CLOSET">
        <List>
          <li>
            Anyone with your recovery code can open your closet, so keep it private. If someone else may have it, use New Code, in
            Settings → Data &amp; Backup → Codes &amp; Backups.
          </li>
          <li>
            If you lose it, clear your browser{service && " and haven't signed in"}, your closet can&apos;t be given back. Backup, in
            the same place, saves a copy you can restore.
          </li>
          <li>You&apos;re responsible for what&apos;s done from your closet and your profile.</li>
        </List>
      </Section>

      <Section title="WHAT'S YOURS">
        <p>
          You own the photos you add and the words you write. You give Wardrober permission to store them, make smaller or tidied-up
          copies, send them to the services listed in the <To href="/privacy">Privacy Policy</To>, and show them to the people you
          share them with. That&apos;s only to run the app, and it ends when you delete them, apart from copies left in backups for a
          while and any that other people saved.
        </p>
      </Section>

      <Section title="WHAT YOU CAN'T POST">
        <p>This goes for posts, selfies, captions, profiles and anything you share with a link:</p>
        <List>
          <li>Nudity or anything sexual.</li>
          <li>Hate, threats, bullying or harassment.</li>
          <li>Photos of other people without their permission, or anyone&apos;s private details.</li>
          <li>Someone else&apos;s work that you don&apos;t have the right to use.</li>
          <li>Pretending to be someone you&apos;re not.</li>
          <li>Spam, scams, or anything against the law.</li>
        </List>
        <p>
          A username, name, bio or caption with an offensive word in it is refused, and others aren&apos;t shown a piece or an
          outfit&apos;s name with a slur in it.
        </p>
      </Section>

      <Section title="WHAT YOU CAN'T DO">
        <List>
          <li>Try to get into someone else&apos;s closet, or see what they haven&apos;t shared with you.</li>
          <li>Break, overload or attack Wardrober, or get around its limits, such as the daily AI allowance.</li>
          <li>Collect other people&apos;s photos or profiles from it in bulk.</li>
        </List>
      </Section>

      <Section title="REPORTING SOMETHING">
        <p>
          If a post or a profile breaks these rules, use Report in its menu. They aren&apos;t told who reported them. For a shared
          link, or your own work used without your permission, contact me through <MySite />, with the link. You can also block
          someone from their profile.
        </p>
        <p>
          I can remove a post, a profile or a closet that breaks these rules, and stop someone from using Wardrober. A closet whose
          profile was taken down can&apos;t make another.
        </p>
      </Section>

      <Section title="AI AND SIZING">
        <p>AI is only used with your clothes if you say it can be. You can change that in Settings → AI Features.</p>
        <p>
          The names, descriptions, ratings, outfit ideas and fragrance details that AI writes can be wrong. A photo tidied up by
          Enhance Photos is redrawn by AI, so it may not match the real piece exactly.
        </p>
        <p>
          Sizing Help is an estimate from the measurements and size charts you give it. Check the shop&apos;s own sizing and returns
          before you buy.
        </p>
      </Section>

      <Section title="NO GUARANTEES">
        <p>
          Wardrober is free and provided as it is. It may have mistakes, stop working for a while, or lose something. As far as the law
          allows, I make no promises about it, and I&apos;m not responsible for losses that come from using it, such as lost photos,
          clothes that don&apos;t fit, or what other people post.
        </p>
        <p>
          Some places don&apos;t allow limits like these, so they may not all apply to you. Nothing here takes away rights the law gives
          you.
        </p>
      </Section>

      <Section title="CHANGES AND ENDING">
        <List>
          <li>
            You can stop whenever you like. Delete My Closet, in Settings → Data &amp; Backup, deletes everything. What else can be deleted is in the{" "}
            <To href="/privacy">Privacy Policy</To>.
          </li>
          <li>Wardrober may change, or close one day. If it&apos;s closing, I&apos;ll try to say so in the app first, so you can save a backup.</li>
          <li>If these terms change, the date at the top will too. Using Wardrober after that means you agree to the new ones.</li>
        </List>
      </Section>

      <Section title="CONTACT">
        <p>
          For any question about these terms, reach me through <MySite />.
        </p>
      </Section>
    </PolicyPage>
  )
}
