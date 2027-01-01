// The privacy policy: what the site and the Android app keep, what stays on
// the reader's device, who else sees anything, and how to delete it all.
// Kept true to the code: a new service, a new kind of data or a new way of
// sharing comes here when it's built. Drawn like the Acknowledgements page.
import { NavLink } from "react-router";
import { CONTACT_EMAIL } from "../../lib/contact";
import { usePageMeta } from "../../lib/seo";
import { acknowledgementsStyles as styles } from "../Acknowledgements/styles";

// the day this page last changed in what it says
const UPDATED = "December 31, 2026";

type Entry = { name: string; body: string };

// one titled section: a few lines, or a list of who and what
function Section({
  id,
  title,
  lines = [],
  entries = [],
}: {
  id: string;
  title: string;
  lines?: string[];
  entries?: Entry[];
}) {
  return (
    <section aria-labelledby={id}>
      <h2 id={id} className={styles.sectionTitle}>
        {title}
      </h2>
      {lines.map((line) => (
        <p key={line} className={styles.body}>
          {line}
        </p>
      ))}
      {entries.length > 0 && (
        // role: Safari stops announcing a list once its bullets are styled away
        <ul role="list" className={`${styles.items} mt-3`}>
          {entries.map((entry) => (
            <li key={entry.name} className={styles.item}>
              <p className="font-medium text-ink">{entry.name}</p>
              <p className={styles.itemBody}>{entry.body}</p>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

const KEPT: Entry[] = [
  {
    name: "Your account",
    body: "Your username and your password, stored only as a secure hash. If you sign in with Google, your Google account's ID number and the email Google has verified; with Apple, your Apple account's ID number and the email Apple gives (which can be Apple's private relay address). A Google or Apple name is used once, to make your username, which you can change in Settings.",
  },
  {
    name: "Your email, if you add one",
    body: "Added by you, or from Google or Apple if you sign in with them. Used for password reset links and the weekly email. Signing up with an email, or with Google or Apple, turns the weekly email on (in Europe, Canada, Japan, South Korea and Australia, a Google or Apple sign-up is asked first). With it on you also get a welcome, a tip a few days later if your shelf or prices aren't set up yet, and a note when volumes for your shelf are waiting after you've been away a month. Switch it off any time in Settings or from a link in any email, and all of these stop. Never shown to anyone else.",
  },
  {
    name: "Your shelf",
    body: "The series you add, the volumes you own, where you are, ratings, notes, your To buy list, what you paid for books, and your settings.",
  },
  {
    name: "Your shelf's history",
    body: "When you add a series, tick a volume, read on or finish one, with the date. It's what your year in manga is made from, and it's only shown to you.",
  },
  {
    name: "Your reviews",
    body: "Volume reviews you write, and reports you make about other reviews.",
  },
  {
    name: "Your plan",
    body: "Free, Premium, or an early member's. If you buy Premium in the iPhone or Android app: which plan, when it renews or ends, and the subscription's ID that Apple or Google confirms. Apple or Google takes the payment; your card never reaches Manga Tracker.",
  },
  {
    name: "How Manga Tracker is used",
    body: "The days you open it while signed in, to see how many people come back and to know when you've been away a month (for the note above). In your first week, until your shelf has a series, which steps you reach (seeing your empty shelf, opening Add, searching, finding nothing, choosing a series, opening the scanner, having no camera for it, scanning a book, opening Import) and when, to see where new people get stuck. What you type or scan isn't part of it, and it's deleted after 90 days. Store links followed are counted by store and day, with nothing about who followed them. Visits that came by a link in an email or alert are counted by the kind of message and the day, with nothing about who came; the browser remembers which kind for up to an hour, so a store link followed then is counted with it. All of it stays on Manga Tracker's own server.",
  },
  {
    name: "Alerts on your phone",
    body: "If you switch them on: the address your browser, or the Android or iPhone app, is given for sending alerts to that device. Nothing else about the device.",
  },
  {
    name: "Signing in",
    body: "One cookie keeps you signed in for a month after your last visit, in your browser or inside the Android or iPhone app. There are no advertising or analytics cookies.",
  },
];

const ON_DEVICE: Entry[] = [
  {
    name: "A copy of your shelf",
    body: "So it opens without a connection. It's removed when you sign out.",
  },
  {
    name: "Changes made offline",
    body: "Kept until they can be sent, then deleted from the device.",
  },
  {
    name: "Small preferences",
    body: "Things like light or dark mode, which tab you were on, when you first visited and which notes you've closed.",
  },
  {
    name: "The barcode scanner",
    body: "Reads the camera on your device. The picture never leaves it; only the barcode number is used.",
  },
];

const OTHERS: Entry[] = [
  {
    name: "Railway and Cloudflare",
    body: "Host Manga Tracker and its database, and pass its traffic. Like any web host, they see your IP address.",
  },
  {
    name: "Resend",
    body: "Sends Manga Tracker's emails (password resets, confirm links, the weekly email and the welcome, tip and away notes). It sees your email address and the email.",
  },
  {
    name: "Google sign-in",
    body: "If you choose Continue with Google, Google confirms it's you and tells us your Google account's ID, name and email. Google sees that you signed in to Manga Tracker.",
  },
  {
    name: "Apple",
    body: "If you choose Sign in with Apple, Apple confirms it's you and tells us your Apple account's ID, and your name and email if you share them. In the iPhone app, Apple takes Premium payments and tells us when a subscription starts, renews, ends or is refunded. In the Android app, Google Play does the same.",
  },
  {
    name: "Impact",
    body: "On the website, a script from the affiliate network Impact loads, to turn some store links into affiliate links and count them. It may set its own cookies. The Android and iPhone apps don't load it.",
  },
  {
    name: "Stores, when you follow a link",
    body: "Amazon, eBay, Books-A-Million and the others see your visit like any visit, and an affiliate link tells them it came from here. What you do there is under their privacy policy.",
  },
  {
    name: "Imports",
    body: "Importing from AniList or Kitsu asks them for that account's list. A file you import is read on your own device, in your browser or in the app.",
  },
  {
    name: "Series search",
    body: "When you type a series name to add it, your browser or phone asks AniList, and MangaBaka when AniList has nothing, for matching series. They see the words you typed and your IP address, like any visit, and nothing else about you.",
  },
  {
    name: "Device checks (apps only)",
    body: "Before live store prices are looked up, the Android app asks Google Play Integrity, and the iPhone app asks Apple's App Attest, to confirm the request comes from the real app on a real phone. They don't tell us who you are or what you look up.",
  },
  {
    name: "Push services",
    body: "On the website, phone alerts are delivered by your browser's own service (Google, Apple or Mozilla). In the Android app they go through Expo and Google's Firebase Cloud Messaging, and in the iPhone app through Expo and Apple's push service. They carry the alert, not your shelf.",
  },
];

export function PrivacyPage() {
  usePageMeta({
    title: "Privacy policy",
    description:
      "What Manga Tracker keeps, what stays on your device, who else sees anything, and how to delete it all.",
    path: "/privacy",
  });

  return (
    <article className={`${styles.page} fade-in`}>
      <header>
        <h1 className={styles.title}>Privacy policy</h1>
        <p className={styles.lead}>
          Your shelf is yours. No ads, nothing sold, and only what Manga Tracker
          needs to work. This covers the website and the Android and iPhone
          apps.
        </p>
        <p className={`${styles.body} mt-2`}>Last updated {UPDATED}.</p>
      </header>

      <Section id="pv-kept" title="What's kept" entries={KEPT} />
      <Section
        id="pv-device"
        title="What stays on your device"
        entries={ON_DEVICE}
      />

      <Section
        id="pv-use"
        title="What it's used for"
        lines={[
          "Only to run Manga Tracker: showing your shelf, checking for new volumes and prices, and sending its emails and alerts (each can be switched off in Settings).",
          "It's never sold, never used for ads, and never shared with anyone except the services below, for the job each one does.",
        ]}
      />

      <Section id="pv-others" title="Who else sees anything" entries={OTHERS} />

      <Section
        id="pv-shared"
        title="Shared only if you choose"
        entries={[
          {
            name: "Your shared shelf",
            body: "Off until you switch it on in Settings. Anyone with its link sees your username, your picture and what you picked to show. While it's on, a signed-in reader who knows your username (it shows on your reviews) can also find it, to follow you. Switch it off and the link stops working, and nobody can find it.",
          },
          {
            name: "Reviews",
            body: "Shown with your username and picture.",
          },
          {
            name: "Matches that help everyone",
            body: "When several readers' imports agree that a title is a certain series, the match is used for everyone. It never says whose import it came from.",
          },
        ]}
      />

      <Section
        id="pv-delete"
        title="Deleting your data"
        lines={[
          "Settings, Account, Delete my account removes your account and everything on your shelf for good. Download your list first if you might want it.",
          "Copies in the database's backups are replaced in time.",
          `Can't sign in? Email ${CONTACT_EMAIL} from the address on your account and it'll be deleted for you.`,
        ]}
      />

      <Section
        id="pv-kids"
        title="Children"
        lines={[
          "Manga Tracker isn't meant for children under 13, and doesn't knowingly keep anything about them. If you think a child has an account, email and it'll be removed.",
        ]}
      />

      <section aria-labelledby="pv-contact">
        <h2 id="pv-contact" className={styles.sectionTitle}>
          Questions and changes
        </h2>
        <p className={styles.body}>
          Ask anything at{" "}
          <a href={`mailto:${CONTACT_EMAIL}`} className={styles.itemName}>
            {CONTACT_EMAIL}
          </a>
          . If this policy changes, the date above changes with it, and big
          changes are listed on{" "}
          <NavLink to="/updates" className={styles.itemName} viewTransition>
            What's new
          </NavLink>
          .
        </p>
      </section>
    </article>
  );
}
