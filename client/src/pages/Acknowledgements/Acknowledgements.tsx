// Credits for the services behind the site. MangaDex and MangaUpdates require a
// credit, Open Library asks for a link, Wikipedia's text is shared on the
// condition it's credited, Hardcover's covers are uploaded by its readers so
// a takedown route must be listed, and Amazon and eBay require the affiliate wording
// below word for word. Add a service here when the site starts using it, and
// its affiliate line when its links start earning.
import { CONTACT_EMAIL } from "../../lib/contact";
import { usePageMeta } from "../../lib/seo";
import { acknowledgementsStyles as styles } from "./styles";

const DATA = [
  {
    name: "MangaDex",
    url: "https://mangadex.org",
    body: "Chapter and volume data behind the next release dates, which chapters are in which volume, and the covers of volumes out in Japan.",
  },
  {
    name: "MangaUpdates",
    url: "https://www.mangaupdates.com",
    body: "Chapter counts, whether a series has finished, and a rating for series the others have no score for.",
  },
  {
    name: "Wikipedia",
    url: "https://www.wikipedia.org",
    body: "Which chapters are in which volume, from its chapter lists, where MangaDex doesn't say.",
  },
  {
    name: "MangaBaka",
    url: "https://mangabaka.org",
    body: "Series details: names, genres, status, authors and ratings.",
  },
  {
    name: "AniList",
    url: "https://anilist.co",
    body: "Series details, scores, genres and what's trending.",
  },
  {
    name: "MyAnimeList",
    url: "https://myanimelist.net",
    body: "Series scores, through its own API.",
  },
  {
    name: "Kitsu",
    url: "https://kitsu.app",
    body: "Importing a list from a Kitsu account, and the anime pictures on After the anime pages.",
  },
  {
    name: "Open Library",
    url: "https://openlibrary.org",
    body: "Volume details, release months, and cover images.",
  },
  {
    name: "Hardcover",
    url: "https://hardcover.app",
    body: "Cover images Open Library doesn't have, matched to each volume by its ISBN.",
  },
  {
    name: "Google Books",
    url: "https://books.google.com",
    body: "New and upcoming volumes, their release dates, covers neither Open Library nor Hardcover has, and ebook prices.",
  },
  {
    name: "Penguin Random House",
    url: "https://developer.penguinrandomhouse.com",
    body: "Release dates, missing volumes and edition books, for the series it publishes and distributes.",
  },
  {
    name: "Anime News Network",
    url: "https://www.animenewsnetwork.com/encyclopedia/",
    body: "English releases from its encyclopedia: volumes, edition books and what each holds, and release dates.",
  },
  {
    name: "National Diet Library",
    url: "https://ndlsearch.ndl.go.jp",
    body: "The ISBNs of Japanese volumes, from its catalogue through the NDL Search API (CC BY 4.0), so the stores in Japan open the right book.",
  },
];

// where the prices come from
const PRICES = [
  {
    name: "eBay",
    url: "https://www.ebay.com",
    body: "New and used prices, through eBay's own API.",
  },
  {
    name: "Books-A-Million",
    url: "https://www.booksamillion.com",
    body: "Prices and box sets.",
  },
  {
    name: "Better World Books",
    url: "https://www.betterworldbooks.com",
    body: "Used prices, through Impact.",
  },
];

// the open-source code doing the heavy lifting
const TOOLS = [
  {
    name: "ZXing",
    url: "https://github.com/zxing-js/library",
    body: "Reading barcodes with your camera.",
  },
  {
    name: "sharp",
    url: "https://sharp.pixelplumbing.com",
    body: "Resizing covers so pages load fast.",
  },
];

type Credit = { name: string; url: string; body: string };

// one titled list of credits
function CreditList({
  id,
  title,
  credits,
}: {
  id: string;
  title: string;
  credits: Credit[];
}) {
  return (
    <section aria-labelledby={id}>
      <h2 id={id} className={styles.sectionTitle}>
        {title}
      </h2>
      {/* role: Safari stops announcing a list once its bullets are styled away */}
      <ul role="list" className={styles.items}>
        {credits.map((credit) => (
          <li key={credit.name} className={styles.item}>
            <a
              href={credit.url}
              target="_blank"
              rel="noreferrer"
              className={styles.itemName}
            >
              {credit.name}
            </a>
            <p className={styles.itemBody}>{credit.body}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function AcknowledgementsPage() {
  usePageMeta({
    title: "Acknowledgements",
    description:
      "The services and tools behind Manga Tracker, where its prices come from, the fonts it uses and how its affiliate links work.",
    path: "/acknowledgements",
  });

  return (
    <article className={`${styles.page} fade-in`}>
      <header>
        <h1 className={styles.title}>Acknowledgements</h1>
        <p className={styles.lead}>
          Manga Tracker is built on the work of these services and tools. Thank
          you.
        </p>
      </header>

      <CreditList id="ack-data" title="Manga and book data" credits={DATA} />
      <CreditList id="ack-prices" title="Prices" credits={PRICES} />

      <section aria-labelledby="ack-fonts">
        <h2 id="ack-fonts" className={styles.sectionTitle}>
          Fonts
        </h2>
        <p className={styles.body}>
          Bangers, Caveat, Comic Neue, Dela Gothic One, Fraunces, IBM Plex Mono
          and IBM Plex Sans, served by{" "}
          <a
            href="https://fonts.google.com"
            target="_blank"
            rel="noreferrer"
            className={styles.itemName}
          >
            Google Fonts
          </a>
          .
        </p>
      </section>

      <section aria-labelledby="ack-affiliate">
        <h2 id="ack-affiliate" className={styles.sectionTitle}>
          Affiliate links
        </h2>
        <p className={styles.body}>
          Some store links are affiliate links: buying through one pays Manga
          Tracker a small commission, at no extra cost to you.
        </p>
        <p className={styles.body}>
          As an Amazon Associate I earn from qualifying purchases.
        </p>
        <p className={styles.body}>
          As an eBay Partner Network Affiliate, I earn from qualifying
          purchases.
        </p>
        <p className={styles.body}>
          I also earn from qualifying purchases through Bookshop.org links,
          Books-A-Million links, Better World Books links (through Impact) and
          CDJapan links.
        </p>
      </section>

      <CreditList id="ack-tools" title="Open-source tools" credits={TOOLS} />

      <section aria-labelledby="ack-ownership">
        <h2 id="ack-ownership" className={styles.sectionTitle}>
          Manga titles and covers
        </h2>
        <p className={styles.body}>
          Manga titles and covers belong to their creators and publishers.
        </p>
      </section>

      <section id="takedowns" aria-labelledby="ack-takedowns">
        <h2 id="ack-takedowns" className={styles.sectionTitle}>
          Taking something down
        </h2>
        <p className={styles.body}>
          Own a cover or other work shown here and want it removed? Email{" "}
          <a href={`mailto:${CONTACT_EMAIL}`} className={styles.itemName}>
            {CONTACT_EMAIL}
          </a>
          .
        </p>
        <p className={styles.body}>
          Say which work it is, the page it's on, and that you own it or act for
          its owner. It's taken down once that's checked.
        </p>
      </section>
    </article>
  );
}
