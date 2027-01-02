import type { Metadata } from "next"
import { List, MySite, Out, PolicyPage, Section } from "@/components/PolicyPage"

// ACCESSIBILITY: how well the app works for people who use it in other ways,
// and where it doesn't yet. Linked beside PRIVACY and TERMS.
//
// It has to stay true, the second half most of all: when something on it is
// fixed, or a new page falls short, change it and UPDATED. What it says was
// checked with axe-core (WCAG 2.2 A and AA) and with the keyboard alone, on
// the wardrobe, a piece, outfits, the builder, the feed, a profile,
// analytics, sizing help and settings, light and dark, phone and computer.

const UPDATED = "January 2, 2027"

export const metadata: Metadata = {
  title: "Accessibility statement · Wardrober",
  description: "How Wardrober works with screen readers, keyboards, bigger text and less motion, and what still needs work.",
}

export default function AccessibilityPage() {
  return (
    <PolicyPage
      title="ACCESSIBILITY STATEMENT"
      updated={UPDATED}
      intro={
        <>
          <p>
            Wardrober should work for everyone, whether you use a screen reader, a keyboard, bigger text or less motion. This page says
            how it does that, and what still needs work.
          </p>
          <p>
            It aims for level AA of the <Out href="https://www.w3.org/TR/WCAG22/">Web Content Accessibility Guidelines 2.2</Out>. It
            meets much of that, but not all of it yet.
          </p>
        </>
      }
    >
      <Section title="WHAT WORKS">
        <List>
          <li>Buttons, links and boxes to fill in have names a screen reader can read out.</li>
          <li>You can get around with a keyboard. What you&apos;re on has an outline, and Esc closes menus and windows.</li>
          <li>With Reduce Motion on, on your phone or computer, things stop sliding and pulsing.</li>
          <li>Pages fit a small screen without scrolling sideways, and a photo of a piece can be zoomed in on.</li>
          <li>There&apos;s a dark mode, in Settings → Appearance.</li>
          <li>
            The buttons that put a tutorial away are held for a second. With a keyboard, hold Enter or the space bar. Settings →
            Tutorials turns them all off at once.
          </li>
        </List>
      </Section>

      <Section title="WHAT DOESN'T YET">
        <List>
          <li>Some small gray text is paler than the guidelines ask for, such as the tabs you&apos;re not on, some headings and notes.</li>
          <li>Many labels are small and in capitals, which can be harder to read. Text doesn&apos;t follow your phone&apos;s text size setting, and pages can&apos;t be pinched bigger on a phone. Your phone&apos;s own Zoom, in its accessibility settings, works, and so does your browser&apos;s on a computer.</li>
          <li>Some windows, such as Add Item, don&apos;t move the keyboard into them when they open, or keep it there.</li>
          <li>A photo of a piece is read out by the piece&apos;s name. If it has no name, you&apos;ll hear its code, such as HD-04.</li>
        </List>
      </Section>

      <Section title="HOW IT'S CHECKED">
        <p>
          The main pages have been checked with an automated tool, in light and dark, at phone and computer sizes, and with a
          keyboard alone. That doesn&apos;t catch everything. Nobody from outside has checked it, and neither has anyone who uses a
          screen reader every day.
        </p>
        <p>Signing in happens on Google&apos;s own page, which I can&apos;t change.</p>
      </Section>

      <Section title="CONTACT ME">
        <p>
          If something is hard to use, or you can&apos;t do something at all, contact me through <MySite />. It helps to say which page
          you were on and what you use, such as VoiceOver on an iPhone. I&apos;ll do my best to fix it, or to find you another way.
        </p>
      </Section>
    </PolicyPage>
  )
}
