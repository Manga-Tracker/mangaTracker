// Serves the built site (dist/) in production (`npm start`, run with tsx), in place of `serve -s dist`.
// Same files, same single-page fallback, plus one thing static hosting can't
// do: for volume and series pages it writes that page's title, description,
// preview image and structured data into index.html before sending it. Link
// previews (Discord, iMessage, X, WhatsApp) and crawlers that don't run
// JavaScript only ever see this first HTML. The React app then takes over
// and keeps these tags up to date as people move around, as before.
//
// It also passes the browser's /api requests on to the API, so in production
// the API only needs Railway's private network (API_INTERNAL_URL) and the
// site and API share one domain.
//
import express, { type Request, type Response } from "express";
import http from "node:http";
import https from "node:https";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { answerOf, ApiBusy, RETRY_AFTER_SECONDS } from "./apiAnswer.ts";
import { isAppPage } from "./pagePaths.ts";
import { byName } from "./src/lib/searchText.ts";
// every address the same as the app's links and the API's sitemap: one rule
// (a copy here once kept a dash at the 80-letter cut after the others lost it)
import {
  editionCanonicalPath as editionPath,
  seriesCanonicalPath as seriesPath,
  slugify,
  volumePath,
} from "./src/lib/pricePaths.ts";
import { cloudflareProof, ORIGIN_HEADER, visitorIp } from "./visitorIp.ts";
import { ratingMarkup, type MarkedReview } from "./src/lib/reviewMarkup.ts";
import { WHY_COLLECTORS } from "./src/lib/whyCollectors.ts";
import { enoughPriced } from "./src/lib/enoughPriced.ts";
import { isFresh } from "./src/lib/priceAge.ts";
import { nextInEnglish, originalRun } from "./src/lib/seriesFacts.ts";
import { releaseDayText } from "./src/lib/releaseDate.ts";
import {
  BUDGETS,
  CHEAP_SERIES_LINK,
  CHEAP_SERIES_NOTE,
  CHEAP_SERIES_PATH,
  cheapSeriesDescription,
  cheapSeriesPath,
  cheapSeriesTitle,
  noCheapSeries,
  withinBudget,
  type Budget,
  type CheapSeries,
} from "./src/lib/content/cheapSeries.ts";
import { DEALS_DESCRIPTION, dealsTitle } from "./src/lib/content/deals.ts";
import { topDeals } from "./src/lib/topDeals.ts";
import { openedFromPlayApp } from "./src/lib/playAppReferrer.ts";
import {
  EDITIONS_TITLE,
  editionPageDescription,
  editionPageTitle,
  editionsDescription,
} from "./src/lib/editionsWords.ts";
import {
  answerLines,
  FAQ,
  FAQ_DESCRIPTION,
  faqJsonLd,
} from "./src/lib/content/faq.ts";
import { UPDATES, UPDATES_DESCRIPTION } from "./src/lib/content/updates.ts";
import {
  NEW_RELEASES_DESCRIPTION,
  NEW_RELEASES_TITLE,
} from "./src/lib/content/newReleases.ts";
import {
  answerSentence,
  INDEX_META,
  latestAnswerText,
  latestStop,
  leftBooks,
  leftLine,
  relatedShows,
  noAnswerLine,
  pageHeading,
  priceLine,
  seasonHeading,
  TABLE_FROM_SEASONS,
  showMeta,
  showQuestion,
  showQuestions,
  tableRow,
  withoutThe,
  type AnimeStop,
  type AnimeState,
  type MangaFacts,
  type SavedBook,
} from "./src/lib/afterAnimeText.ts";

const DIST = fileURLToPath(new URL("./dist/", import.meta.url));
// where this server reaches the API: the private address on Railway
// (http://mangatracker.railway.internal:8080), the public one otherwise
const API_URL = (
  process.env.API_INTERNAL_URL || process.env.VITE_API_URL
)?.replace(/\/+$/, "");
const PORT = process.env.PORT || 3000;
// a preview that takes longer than this isn't worth holding the page for
const API_TIMEOUT_MS = 2500;
const CACHE_MS = 10 * 60 * 1000;
const SHARE_CACHE_MS = 30 * 1000;
const CACHE_MAX = 1000;

const SITE_NAME = "Manga Tracker";
const template = readFileSync(`${DIST}index.html`, "utf8");

// ---------- the tags, matching client/src/lib/seo.ts ----------

const escapeHtml = (text: unknown) =>
  String(text).replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ]!,
  );

const clip = (text: string | null | undefined, max = 155) => {
  const flat = (text ?? "").replace(/\s+/g, " ").trim();
  if (flat.length <= max) return flat;
  return `${flat.slice(0, max - 1).replace(/\s+\S*$/, "")}…`;
};

const usd = (cents: number) => `$${(cents / 100).toFixed(2)}`;
// a total: "$1,560", or with cents when it's exact ("$1,357.35")
const usdTotal = (cents: number, exact: boolean) =>
  `$${(cents / 100).toLocaleString("en-US", {
    minimumFractionDigits: exact ? 2 : 0,
    maximumFractionDigits: exact ? 2 : 0,
  })}`;
// /api/ covers are served through this site, so link previews can fetch them
const apiImage = (url: string | null, origin: string) =>
  url?.startsWith("/api/") ? origin + url : url;

// what the API's /summary routes return (server/src/prices/service.ts)
type VolumeSummary = {
  isbn13: string;
  title: string;
  // what the page is called; the address stays on title
  heading?: string;
  authors: string | null;
  publisher: string | null;
  year: number | null;
  coverUrl: string | null;
  seriesName: string;
  seriesCoverUrl: string | null;
  stores: string[];
  lowCents: number | null;
  highCents: number | null;
  offerCount: number;
  // `known`: the store's name when readers know it (Walmart, eBay), so a
  // search result never says "at nuclearwaste"
  bestNew: { store: string; priceCents: number; known?: string | null } | null;
  // the stores readers know by name, from `stores`
  knownStores?: string[];
  // how many stores, a big store's sellers counted as the store
  storeCount?: number;
  // cheapest first; optional while an older API is still running
  offers?: {
    store: string;
    condition: string;
    format: string;
    priceCents: number;
  }[];
  // the release date ("2027-03-30" or "2014-05"), page count, the series'
  // description and the volumes around it; optional like offers
  published?: string | null;
  pages?: number | null;
  // readers' rating, and their reviews that aren't spoilers; missing from
  // an older API
  reviews?: {
    count: number;
    average: number | null;
    shown: MarkedReview[];
  } | null;
  seriesDescription?: string | null;
  // the publisher's description of this volume, when a trusted source has
  // it (a collector's list)
  description?: string | null;
  prev?: NearbyVolume | null;
  next?: NearbyVolume | null;
  nearby?: NearbyVolume[];
};
type NearbyVolume = { isbn13: string; title: string; volume: number };
type SeriesSummary = {
  name: string;
  description: string | null;
  coverUrl: string | null;
  genres: string[];
  // the original run, as AniList has it; missing from an older API
  status?: string | null;
  originalVolumes?: number | null;
  origin?: string | null;
  // `volume`: its number, so the list reads "One Piece, Vol. 28" whatever
  // the catalog called the book; missing from an older API
  volumes?: {
    isbn13: string;
    title: string;
    fromCents: number | null;
    fromCheckedAt?: string | null;
    volume?: number | null;
    published?: string | null;
  }[];
  // its omnibus and deluxe lines, book by book; missing from an older API
  // the real books only (the API's util/shelf/realBooks.ts)
  editions?: {
    key: string;
    label: string;
    books: {
      number: number;
      volumes: number[];
      listed?: boolean;
      sure?: boolean;
      published?: string | null;
    }[];
  }[];
};
// what the API's /api/share/:code returns, as far as a preview needs it
// (server/src/util/shelf/sharedShelf.ts)
type SharedShelf = {
  displayName: string;
  manga: {
    name: string;
    image: string | null;
    status: boolean;
    planned?: boolean;
    volumesOwned?: number | null;
    ownedList?: number[];
  }[];
};
// the tags one page gets, and the plain HTML that fills #root until the
// app starts (crawlers that don't run JavaScript only ever see this). A
// shared shelf only wants its link preview: no structured data, no body, and
// search engines kept away
type Tags = {
  title: string;
  description: string;
  path: string;
  image: string | null | undefined;
  // one object, or several (the page's own and its breadcrumbs)
  jsonLd?: Record<string, unknown> | Record<string, unknown>[];
  body?: string;
  noindex?: boolean;
  // a cover is tall: a big preview would crop it to a wide strip
  smallImage?: boolean;
  // the title as it is, without " | Manga Tracker" (the home page's own)
  fullTitle?: boolean;
  // the stores' sales on now, for the app to draw at once (src/
  // components/deals/loadDeals.ts dealsInPage)
  sales?: unknown[];
};

// ---------- the page body, for crawlers ----------

// AniList descriptions carry <br> and <i>: text only
const plainText = (text: string) =>
  text
    .replace(/<br\s*\/?>/gi, " ")
    .replace(/<[^>]*>/g, "")
    .replace(/\s+/g, " ")
    .trim();

const offerKind = (o: { condition: string; format: string }) =>
  o.format === "ebook"
    ? "Ebook"
    : o.condition.charAt(0).toUpperCase() + o.condition.slice(1);

// plain and readable for the moment before the app replaces it
const BODY_STYLE = `<style>
      .crawl-page { max-width: 46rem; margin: 0 auto; padding: 1.5rem 1rem; font-family: "IBM Plex Sans", system-ui, sans-serif; line-height: 1.5; }
      .crawl-page > * + * { margin-top: 0.75rem; }
      .crawl-page h2 { margin-top: 1.5rem; clear: both; }
      .crawl-page img { float: right; width: 8rem; height: auto; margin: 0.25rem 0 1rem 1rem; }
      .crawl-page dl { display: grid; grid-template-columns: auto 1fr; gap: 0.15rem 1rem; }
      .crawl-page dt { font-weight: 600; }
      .crawl-page table { border-collapse: collapse; }
      .crawl-page td, .crawl-page th { padding: 0.15rem 1rem 0.15rem 0; text-align: left; }
      .crawl-page a { color: inherit; text-decoration: underline; text-underline-offset: 3px; }
    </style>`;

const crumbs = (links: [string, string][]) =>
  `<nav>${links.map(([href, label]) => `<a href="${escapeHtml(href)}">${escapeHtml(label)}</a>`).join(" › ")}</nav>`;

// "2027-03-30" -> "March 30, 2027"; "2014-05" -> "May 2014"
const releaseDate = (published: string) => {
  const [y, m, d] = published.split("-").map(Number);
  if (!y || !m) return published;
  const date = new Date(Date.UTC(y, m - 1, d || 1));
  return date.toLocaleDateString("en-US", {
    timeZone: "UTC",
    year: "numeric",
    month: "long",
    ...(d ? { day: "numeric" } : {}),
  });
};

const volumeLink = (n: NearbyVolume, label = `Vol. ${n.volume}`) =>
  `<a href="${escapeHtml(volumePath(n.isbn13, n.title))}">${escapeHtml(label)}</a>`;

// readers' rating and reviews, as the page's "What readers say"; nothing
// for a volume nobody has rated
function readersSay(v: VolumeSummary) {
  const reviews = v.reviews;
  if (!reviews?.count || reviews.average === null) return "";
  const readers = `${reviews.count} reader${reviews.count === 1 ? "" : "s"}`;
  return `<h2>What readers say</h2>
      <p>Rated ${reviews.average} out of 5 by ${readers} who own or have read it.</p>
      ${
        reviews.shown.length
          ? `<ul>${reviews.shown
              .map(
                (review) =>
                  `<li>${review.rating} out of 5, ${escapeHtml(review.by)}: ${escapeHtml(review.text)}</li>`,
              )
              .join("")}</ul>`
          : ""
      }`;
}

function volumeBody(v: VolumeSummary, image: string | null | undefined) {
  const name = v.heading ?? v.title;
  const facts = [
    v.authors && ["Author", v.authors],
    v.publisher && ["Publisher", v.publisher],
    v.published
      ? ["Release date", releaseDate(v.published)]
      : v.year && ["Published", String(v.year)],
    v.pages && ["Pages", String(v.pages)],
    ["ISBN", v.isbn13],
  ].filter(Boolean) as [string, string][];
  const nearby = v.nearby ?? [];
  const offers = v.offers ?? [];
  return `<main class="crawl-page">
      ${crumbs([
        ["/", SITE_NAME],
        ["/series", "Series"],
        [seriesPath(v.seriesName), v.seriesName],
      ])}
      <h1>${escapeHtml(name)} price comparison</h1>
      ${image ? `<img src="${escapeHtml(image)}" alt="${escapeHtml(`${name} cover`)}" />` : ""}
      <p>${
        v.bestNew
          ? `Lowest new price we've found: ${usd(v.bestNew.priceCents)} at ${escapeHtml(v.bestNew.store)}.`
          : `US prices for ${escapeHtml(name)}, from ${escapeHtml(v.seriesName)}.`
      }</p>
      <dl>${facts.map(([k, val]) => `<dt>${k}</dt><dd>${escapeHtml(val)}</dd>`).join("")}</dl>
      ${
        offers.length
          ? `<h2>Prices</h2>
      <table>
        <thead><tr><th>Store</th><th>Copy</th><th>Price</th></tr></thead>
        <tbody>${offers.map((o) => `<tr><td>${escapeHtml(o.store)}</td><td>${escapeHtml(offerKind(o))}</td><td>${usd(o.priceCents)}</td></tr>`).join("")}</tbody>
      </table>`
          : ""
      }
      ${readersSay(v)}
      ${
        v.prev || v.next
          ? `<p>${[
              v.prev && `Previous: ${volumeLink(v.prev)}`,
              v.next && `Next: ${volumeLink(v.next)}`,
            ]
              .filter(Boolean)
              .join(" · ")}</p>`
          : ""
      }
      ${
        v.description
          ? `<h2>About this volume</h2>
      <p>${escapeHtml(clip(plainText(v.description), 600))}</p>`
          : ""
      }
      ${
        v.seriesDescription
          ? `<h2>About ${escapeHtml(v.seriesName)}</h2>
      <p>${escapeHtml(clip(plainText(v.seriesDescription), 400))}</p>`
          : ""
      }
      ${
        nearby.length
          ? `<h2>More ${escapeHtml(v.seriesName)} volumes</h2>
      <ul>${nearby.map((n) => `<li>${volumeLink(n, `${v.seriesName}, Vol. ${n.volume}`)}</li>`).join("")}</ul>
      <p><a href="${escapeHtml(seriesPath(v.seriesName))}">Every ${escapeHtml(v.seriesName)} volume and its prices</a></p>`
          : ""
      }
    </main>`;
}

// what some books all cost new, as the pages' boxes say it: exact when
// every one is priced and none over 30 days ago, else the priced ones plus the rest at their middle
// price, "about" and to the nearest $10. Null with fewer than half priced
// (src/lib/enoughPriced.ts)
function costText(
  books: { cents?: number | null; checkedAt?: string | null }[],
) {
  const prices = books.map((b) => b.cents);
  const priced = prices.filter((c): c is number => c != null);
  if (!enoughPriced(priced.length, prices.length)) return null;
  const sorted = [...priced].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  const usual =
    sorted.length % 2
      ? sorted[mid]!
      : Math.round((sorted[mid - 1]! + sorted[mid]!) / 2);
  const total =
    priced.reduce((sum, c) => sum + c, 0) +
    (prices.length - priced.length) * usual;
  const exact =
    priced.length === prices.length &&
    books.every((b) => isFresh(b.checkedAt, Date.now()));
  return `${exact ? "" : "about "}${usdTotal(exact ? total : Math.round(total / 1000) * 1000, exact)}`;
}

// what buying every volume new costs, as the series page's box says it
function seriesCostLine(s: SeriesSummary) {
  // out now only, as the page counts them: a preorder isn't bought yet
  const today = new Date().toISOString().slice(0, 10);
  const volumes = (s.volumes ?? []).filter(
    (v) => !v.published || v.published.slice(0, 10) <= today,
  );
  const cost = costText(
    volumes.map((v) => ({ cents: v.fromCents, checkedAt: v.fromCheckedAt })),
  );
  if (!cost) return null;
  const outNow = volumes.length < (s.volumes ?? []).length ? " out now" : "";
  return `Every ${s.name} volume new: ${cost} for all ${volumes.length}${outNow}.`;
}

// the run itself, as the page's facts say it (src/lib/seriesFacts.ts):
// "30 volumes in Japan, finished. Next in English: Vol. 23, out Mar 30, 2027."
function runLine(s: SeriesSummary) {
  const run = originalRun({
    name: s.name,
    volumes: s.originalVolumes,
    status: s.status,
    origin: s.origin,
  });
  const next = nextInEnglish(s.volumes ?? []);
  return [run && `${run.count} ${run.words}.`, next].filter(Boolean).join(" ");
}

function seriesBody(s: SeriesSummary) {
  const volumes = s.volumes ?? [];
  return `<main class="crawl-page">
      ${crumbs([
        ["/", SITE_NAME],
        ["/series", "Series"],
      ])}
      <h1>${escapeHtml(s.name)} manga prices</h1>
      ${s.coverUrl ? `<img src="${escapeHtml(s.coverUrl)}" alt="${escapeHtml(`${s.name} cover`)}" />` : ""}
      <p>Compare US prices for every ${escapeHtml(s.name)} volume in English.</p>
      ${seriesCostLine(s) ? `<p>${escapeHtml(seriesCostLine(s))}</p>` : ""}
      ${runLine(s) ? `<p>${escapeHtml(runLine(s))}</p>` : ""}
      ${s.description ? `<p>${escapeHtml(clip(plainText(s.description), 600))}</p>` : ""}
      ${s.genres?.length ? `<p>Genres: ${s.genres.map(escapeHtml).join(", ")}</p>` : ""}
      ${
        volumes.length
          ? `<h2>Volumes</h2>
      <ul>${volumes.map((v) => `<li><a href="${escapeHtml(volumePath(v.isbn13, v.title))}">${escapeHtml(v.volume != null ? `${s.name}, Vol. ${v.volume}` : v.title)}</a>${v.fromCents != null ? ` from ${usd(v.fromCents)}` : ""}</li>`).join("")}</ul>`
          : ""
      }
      ${editionsBody(s)}
    </main>`;
}

// "vols. 7–9", or "vol. 7" for a book of one
const heldText = (volumes: number[]) => {
  const first = Math.min(...volumes);
  const last = Math.max(...volumes);
  return first === last ? `vol. ${first}` : `vols. ${first}–${last}`;
};

// which volumes are in each of a series' omnibus or deluxe books, the
// question people search for ("Vagabond VIZBIG volumes"). Each line links
// its own page (/prices/series/vagabond/vizbig)
function editionsBody(s: SeriesSummary) {
  const lines = s.editions ?? [];
  if (!lines.length) return "";
  return `<h2>Other editions</h2>
      ${lines
        .map(
          (
            line,
          ) => `<h3><a href="${escapeHtml(editionPath(s.name, line.key))}">${escapeHtml(`${s.name} ${line.label}: which volumes are in each book`)}</a></h3>
      <ul>${line.books
        .map(
          (book) =>
            `<li>${escapeHtml(`${line.label} ${book.number}: ${heldText(book.volumes)}`)}</li>`,
        )
        .join("")}</ul>`,
        )
        .join("\n      ")}
      <p><a href="/editions">Every series with omnibus and deluxe editions</a></p>`;
}

// the stores readers know by name, then how many others: "at Walmart, eBay
// and 3 more stores." An older API without knownStores names them all
const storesLine = (v: VolumeSummary) => {
  const named = (v.knownStores ?? v.stores).slice(0, 4);
  const total = v.storeCount ?? v.stores.length;
  const others = total - named.length;
  const more =
    others > 0 ? `${others} more store${others === 1 ? "" : "s"}` : "";
  if (!named.length)
    return total
      ? `from ${total} store${total === 1 ? "" : "s"}.`
      : "across stores.";
  return `at ${named.join(", ")}${more ? ` and ${more}` : ""}.`;
};

// the trail the page shows, for search results: Manga Tracker > Series > ...
const breadcrumbLd = (origin: string, links: [string, string][]) => ({
  "@context": "https://schema.org",
  "@type": "BreadcrumbList",
  itemListElement: links.map(([path, name], i) => ({
    "@type": "ListItem",
    position: i + 1,
    name,
    item: origin + path,
  })),
});

function volumeTags(v: VolumeSummary, origin: string): Tags {
  const path = volumePath(v.isbn13, v.title);
  const description = clip(
    [
      // the lowest price first: it's what a search result shows
      v.bestNew
        ? `${v.heading ?? v.title}: new from ${usd(v.bestNew.priceCents)}${v.bestNew.known ? ` at ${v.bestNew.known}` : ""}.`
        : "",
      v.bestNew
        ? "Compare US prices"
        : `Compare US prices for ${v.heading ?? v.title}`,
      storesLine(v),
      v.publisher ? `Published by ${v.publisher}.` : "",
    ].join(" "),
  );
  const image = apiImage(v.coverUrl, origin) ?? v.seriesCoverUrl;
  const jsonLd = {
    "@context": "https://schema.org",
    // a Product only with prices: Google needs offers (or reviews) for one,
    // and a volume nobody has priced yet is just a Book
    "@type": v.offerCount ? ["Book", "Product"] : "Book",
    name: v.heading ?? v.title,
    isbn: v.isbn13,
    url: origin + path,
    ...(image && { image }),
    ...(v.authors && { author: { "@type": "Person", name: v.authors } }),
    ...(v.publisher && {
      publisher: { "@type": "Organization", name: v.publisher },
    }),
    // Product-only properties, with the Product type
    ...(v.offerCount && {
      gtin13: v.isbn13,
      ...(v.publisher && { brand: { "@type": "Brand", name: v.publisher } }),
    }),
    ...(v.year && { datePublished: String(v.year) }),
    isPartOf: { "@type": "BookSeries", name: v.seriesName },
    ...(v.offerCount && {
      offers: {
        "@type": "AggregateOffer",
        priceCurrency: "USD",
        lowPrice: ((v.lowCents ?? 0) / 100).toFixed(2),
        highPrice: ((v.highCents ?? 0) / 100).toFixed(2),
        offerCount: v.offerCount,
      },
    }),
    // readers' rating and reviews (as the app's own tags)
    ...ratingMarkup(v.reviews, v.reviews?.shown),
  };
  return {
    title: `${v.heading ?? v.title} price comparison`,
    description,
    path,
    image,
    jsonLd: [
      jsonLd,
      breadcrumbLd(origin, [
        ["/", SITE_NAME],
        ["/series", "Series"],
        [seriesPath(v.seriesName), v.seriesName],
        [path, v.heading ?? v.title],
      ]),
    ],
    body: volumeBody(v, image),
  };
}

function seriesTags(s: SeriesSummary, origin: string): Tags {
  const path = seriesPath(s.name);
  return {
    // as the app's own title (pages/Prices/pageMeta.ts seriesMeta)
    title: s.volumes?.length
      ? `${s.name} manga prices, all ${s.volumes.length} volumes`
      : `${s.name} manga prices`,
    description: clip(
      `Compare US prices for every ${s.name} volume in English. ${seriesCostLine(s) ?? ""} ${s.description ?? ""}`,
    ),
    path,
    image: s.coverUrl,
    jsonLd: [
      {
        "@context": "https://schema.org",
        "@type": "BookSeries",
        name: s.name,
        url: origin + path,
        ...(s.description && { description: clip(s.description, 300) }),
        ...(s.coverUrl && { image: s.coverUrl }),
        ...(s.genres?.length && { genre: s.genres }),
      },
      breadcrumbLd(origin, [
        ["/", SITE_NAME],
        ["/series", "Series"],
        [path, s.name],
      ]),
    ],
    body: seriesBody(s),
  };
}

// a line as the API's /api/prices/editions gives it, as far as its page
// needs: each book, the volumes in it and its price where one is stored
type EditionLineSummary = {
  key: string;
  label: string;
  books: {
    number: number;
    volumes: number[];
    isbn13: string | null;
    title: string | null;
    knownPriceCents?: number | null;
    knownCheckedAt?: string | null;
  }[];
};

// an edition's own page (/prices/series/vagabond/vizbig): named for the
// edition, its books with what each holds and costs, and what all of them
// come to. Title and description as the app's own (src/pages/Prices/
// pageMeta.ts editionMeta, both from src/lib/editionsWords.ts)
function editionTags(
  s: SeriesSummary,
  line: EditionLineSummary,
  origin: string,
): Tags {
  const path = editionPath(s.name, line.key);
  const books = line.books.length;
  const cost = costText(
    line.books.map((b) => ({
      cents: b.knownPriceCents,
      checkedAt: b.knownCheckedAt,
    })),
  );
  return {
    title: editionPageTitle(s.name, line.label, books),
    description: clip(editionPageDescription(s.name, line.label, books, cost)),
    path,
    image: s.coverUrl,
    jsonLd: [
      {
        "@context": "https://schema.org",
        "@type": "BookSeries",
        name: `${s.name} ${line.label}`,
        url: origin + path,
        ...(s.coverUrl && { image: s.coverUrl }),
      },
      breadcrumbLd(origin, [
        ["/", SITE_NAME],
        ["/series", "Series"],
        [seriesPath(s.name), s.name],
        [path, line.label],
      ]),
    ],
    body: `<main class="crawl-page">
      ${crumbs([
        ["/", SITE_NAME],
        ["/series", "Series"],
        [seriesPath(s.name), s.name],
      ])}
      <h1>${escapeHtml(`${s.name} ${line.label}`)}</h1>
      <p>${escapeHtml(editionPageDescription(s.name, line.label, books, cost))}</p>
      <h2>${escapeHtml(`Which volumes are in each ${line.label} book`)}</h2>
      <ul>${line.books
        .map((book) => {
          const name = `${line.label} ${book.number}: ${heldText(book.volumes)}`;
          const price =
            book.knownPriceCents != null
              ? ` from ${usd(book.knownPriceCents)}`
              : "";
          return `<li>${
            book.isbn13
              ? `<a href="${escapeHtml(volumePath(book.isbn13, book.title ?? ""))}">${escapeHtml(name)}</a>`
              : escapeHtml(name)
          }${price}</li>`;
        })
        .join("")}</ul>
      <p><a href="${escapeHtml(seriesPath(s.name))}">${escapeHtml(`Every ${s.name} volume and its prices`)}</a></p>
      <p><a href="/editions">Every series with omnibus and deluxe editions</a></p>
    </main>`,
  };
}

// ---------- the app's own pages ----------

// the home page's title and description, as index.html has them
const HOME_TITLE =
  /<title>([\s\S]*?)<\/title>/.exec(template)?.[1]?.trim() ?? SITE_NAME;
const HOME_DESCRIPTION =
  /<meta\s+name="description"\s+content="([^"]*)"/.exec(template)?.[1] ?? "";

type Highlights = { trending?: { name: string; slug: string }[] };
type SeriesIndexEntry = { name: string; knownVolumes?: number };

const linkList = (links: [href: string, label: string][]) =>
  `<ul>${links.map(([href, label]) => `<li><a href="${escapeHtml(href)}">${escapeHtml(label)}</a></li>`).join("")}</ul>`;

const SITE_LINKS: [string, string][] = [
  ["/series", "All manga series"],
  ["/editions", "Omnibus and deluxe editions"],
  ["/deals", "Manga deals"],
  [CHEAP_SERIES_PATH, CHEAP_SERIES_LINK],
  ["/after-the-anime", "Where does the anime leave off?"],
  ["/faq", "Questions and answers"],
  ["/new-releases", NEW_RELEASES_TITLE],
  ["/about", "About Manga Tracker"],
  ["/updates", "What's new"],
];

function homeTags(h: Highlights | null): Tags {
  const trending = h?.trending ?? [];
  return {
    title: HOME_TITLE,
    fullTitle: true,
    // index.html's, decoded: render escapes it again
    description: HOME_DESCRIPTION.replace(/&#39;/g, "'").replace(/&amp;/g, "&"),
    path: "/",
    image: null,
    body: `<main class="crawl-page">
      <h1>Compare US manga prices</h1>
      <p>See what US stores charge for every English manga volume, new and used, keep your place in every series you read, and find out when new volumes come out.</p>
      ${
        trending.length
          ? `<h2>Popular series</h2>
      ${linkList(trending.map((t) => [`/prices/series/${t.slug}`, t.name]))}`
          : ""
      }
      <h2>Why collectors use it</h2>
      ${WHY_COLLECTORS.map(
        (w) => `<h3>${escapeHtml(w.title)}</h3>
      <p>${escapeHtml(w.body)} <a href="${escapeHtml(w.link)}">${escapeHtml(w.label)}</a></p>`,
      ).join("\n      ")}
      ${linkList(SITE_LINKS)}
    </main>`,
  };
}

// every series, A to Z, linked: the way in to each one's page
function seriesIndexTags(all: SeriesIndexEntry[]): Tags {
  // only series with volumes to show, as the sitemap has them
  const sorted = all
    .filter((s) => s.knownVolumes !== 0)
    .sort((a, b) => a.name.localeCompare(b.name));
  return {
    // as SeriesIndex.tsx has it
    title: "All manga series",
    description: `Browse ${sorted.length || "every"} manga series and compare what US stores charge for each volume.`,
    path: "/series",
    image: null,
    body: `<main class="crawl-page">
      ${crumbs([["/", SITE_NAME]])}
      <h1>All series</h1>
      <p>Every manga series on Manga Tracker, A to Z. Each one lists its English volumes with what US stores charge for them.</p>
      ${linkList(sorted.map((s) => [seriesPath(s.name), s.name]))}
    </main>`,
  };
}

// /editions: every series with an omnibus or deluxe line, each line said as
// the question it answers and linked to the series page open on it. Title and
// description as the app's own (pages/Prices/EditionsIndex.tsx)
type EditionsEntry = {
  name: string;
  // the real books only (the API's util/shelf/realBooks.ts)
  lines: {
    key: string;
    label: string;
    spans: { number: number; from: number; to: number }[];
  }[];
};
// "9 books, vols. 1–27": what the page shows of a line
const editionsCountText = (line: EditionsEntry["lines"][number]) =>
  `${line.spans.length} books, vols. ${Math.min(...line.spans.map((s) => s.from))}–${Math.max(...line.spans.map((s) => s.to))}`;
function editionsIndexTags(all: EditionsEntry[]): Tags {
  return {
    title: EDITIONS_TITLE,
    description: editionsDescription(all.length),
    path: "/editions",
    image: null,
    body: `<main class="crawl-page">
      ${crumbs([
        ["/", SITE_NAME],
        ["/series", "Series"],
      ])}
      <h1>${escapeHtml(EDITIONS_TITLE)}</h1>
      <p>Which volumes are in each book, series by series. Each opens the series' page, with every book and its price.</p>
      ${linkList(
        all.flatMap((s) =>
          s.lines.map((line): [string, string] => [
            editionPath(s.name, line.key),
            `${s.name} ${line.label}: ${editionsCountText(line)}`,
          ]),
        ),
      )}
    </main>`,
  };
}

// /deals: what the page lists, as links search engines can follow. The title
// and description are the app's own (src/lib/content/deals.ts)
type Deal = {
  isbn13: string;
  title: string;
  series: string;
  priceCents: number;
  avgCents: number;
};

function dealsTags(deals: Deal[]): Tags {
  return {
    title: dealsTitle(),
    description: DEALS_DESCRIPTION,
    path: "/deals",
    image: null,
    body: `<main class="crawl-page">
      ${crumbs([["/", SITE_NAME]])}
      <h1>Manga deals</h1>
      <p>Volumes selling for less than they usually do, biggest discount first. Open one to see every store's price.</p>
      ${
        deals.length
          ? `<ul>${deals
              .map(
                (d) =>
                  `<li><a href="${escapeHtml(volumePath(d.isbn13, d.title))}">${escapeHtml(d.title)}</a> ${usd(d.priceCents)}, usually ${usd(d.avgCents)}</li>`,
              )
              .join("")}</ul>`
          : "<p>No deals right now.</p>"
      }
      ${linkList(SITE_LINKS.filter(([href]) => href !== "/deals"))}
    </main>`,
  };
}

// /complete-series-under-60 and the other budgets: the same list, as text
// with links. Null when the API had no answer: nothing is said of it then
function cheapSeriesTags(budget: Budget, all: CheapSeries[] | null): Tags {
  const series = all && withinBudget(all, budget);
  return {
    title: cheapSeriesTitle(budget),
    description: cheapSeriesDescription(budget),
    path: cheapSeriesPath(budget),
    image: null,
    body: `<main class="crawl-page">
      ${crumbs([["/", SITE_NAME]])}
      <h1>${escapeHtml(cheapSeriesTitle(budget))}</h1>
      ${
        series?.length
          ? `<ul>${series
              .map(
                (s) =>
                  `<li><a href="${escapeHtml(seriesPath(s.name))}">${escapeHtml(s.name)}</a>: ${usd(s.totalCents)}${s.shippingExtra ? " plus shipping" : ""}</li>`,
              )
              .join("")}</ul><p>${escapeHtml(CHEAP_SERIES_NOTE)}</p>`
          : series
            ? `<p>${escapeHtml(noCheapSeries(budget))}</p>`
            : ""
      }
      ${linkList(BUDGETS.filter((b) => b !== budget).map((b) => [cheapSeriesPath(b), cheapSeriesTitle(b)]))}
      ${linkList(SITE_LINKS.filter(([href]) => href !== CHEAP_SERIES_PATH))}
    </main>`,
  };
}

// what /api/after-anime sends, as much of it as these pages use
type AfterAnimeShow = { name: string; slug: string; genres?: string[] };
type AfterAnime = {
  name: string;
  slug: string;
  coverUrl: string | null;
  stops: AnimeStop[];
  checkedAt?: string | null;
  manga?: MangaFacts;
  books?: SavedBook[];
  anime?: AnimeState | null;
};
// "18 November 2026", for "Checked on"
const longDate = (at: string) =>
  new Date(at).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });

// /after-the-anime: every show with an answer, linked. The title and
// description are the app's own (src/lib/afterAnimeText.ts)
const afterAnimeShowPath = (name: string) =>
  `/after-the-anime/${slugify(name)}`;

function afterAnimeIndexTags(shows: AfterAnimeShow[]): Tags {
  return {
    title: INDEX_META.title,
    description: INDEX_META.description,
    path: "/after-the-anime",
    image: null,
    body: `<main class="crawl-page">
      ${crumbs([["/", SITE_NAME]])}
      <h1>Where does the anime leave off?</h1>
      <p>Finished a season? Look the show up to see which chapter of the manga to start at, which volume that's in, and what it costs.</p>
      ${linkList(shows.map((show) => [afterAnimeShowPath(show.name), show.name]))}
      ${linkList(SITE_LINKS.filter(([href]) => href !== "/after-the-anime"))}
    </main>`,
  };
}

// one show: each season's answer in words, as the page says it. A show with
// no answer isn't indexed (showMeta)
function afterAnimeTags(
  show: AfterAnime,
  others: AfterAnimeShow[],
  origin: string,
): Tags {
  // never null for a show that loaded
  const meta = showMeta(show, false, origin)!;
  const latest = latestStop(show.stops);
  // newest first, as the page has them
  const rows = [...show.stops].reverse().map((stop) => {
    const row = tableRow(stop);
    return `<tr><th scope="row">${escapeHtml(row.watched)}</th><td>${escapeHtml(row.start)}</td><td>${escapeHtml(row.volume)}</td></tr>`;
  });
  // Said once, as the page says it (pages/AfterAnime/AfterAnimeShow.tsx): the
  // latest season is the opening answer, the earlier ones follow, the table
  // only for a long show, and only the questions the page hasn't answered
  // above. Google kept few of these pages when each said its answer four
  // times over (2026-12-06)
  const earlier = [...show.stops]
    .reverse()
    .filter((stop) => stop !== latest)
    .map(
      (stop) =>
        `<h3>${escapeHtml(seasonHeading(stop))}</h3><p>${escapeHtml(answerSentence(stop))}</p>`,
    );
  const questions = showQuestions(show)
    .filter((question) => question.shown)
    .map(
      ({ shown, a, list }) =>
        `<h3>${escapeHtml(shown!)}</h3><p>${escapeHtml(a)}</p>${
          list?.length
            ? `<ul>${list.map((line) => `<li>${escapeHtml(line)}</li>`).join("")}</ul>`
            : ""
        }`,
    );
  // the page's "More shows" rule, with room for more links
  const more = relatedShows(show.slug, others, 12);
  // what no other answer has: the price of the volume to buy, and what's
  // left after the anime (saved prices only)
  const buying = latest
    ? [
        priceLine(latest, show.books ?? []),
        show.manga ? leftLine(latest, show.manga, show.books ?? []) : "",
      ].filter(Boolean)
    : [];
  // the volumes one by one, as the page lists them (LeftList.tsx)
  const leftRows = latest ? leftBooks(latest, show.books ?? []) : [];
  const leftList =
    leftRows.length > 1
      ? `<ol>${leftRows
          .slice(0, 10)
          .map((row) => {
            const day = row.published
              ? `, out ${releaseDayText(row.published)}`
              : "";
            return `<li>${escapeHtml(`Vol. ${row.volume}${day}`)}</li>`;
          })
          .join("")}</ol>`
      : "";
  return {
    title: meta.title,
    fullTitle: meta.fullTitle,
    description: meta.description ?? INDEX_META.description,
    path: meta.path!,
    image: show.coverUrl,
    smallImage: true,
    noindex: meta.noindex,
    jsonLd: meta.jsonLd,
    body: `<main class="crawl-page">
      ${crumbs([
        ["/", SITE_NAME],
        ["/after-the-anime", "After the anime"],
      ])}
      <h1>${escapeHtml(pageHeading(show.name, show.stops.length > 0))}</h1>
      ${
        latest
          ? `<p>${escapeHtml(latestAnswerText(latest))}</p>
      ${buying.map((line) => `<p>${escapeHtml(line)}</p>`).join("")}
      ${leftList}
      ${show.checkedAt ? `<p>Checked on <time datetime="${escapeHtml(show.checkedAt)}">${escapeHtml(longDate(show.checkedAt))}</time>.</p>` : ""}
      ${show.stops.length >= TABLE_FROM_SEASONS ? `<table><thead><tr><th>You watched</th><th>Start at chapter</th><th>Buy volume</th></tr></thead><tbody>${rows.join("")}</tbody></table>` : ""}
      ${earlier.length ? `<h2>Earlier seasons</h2>${earlier.join("")}` : ""}
      ${questions.length ? `<h2>Questions</h2>${questions.join("")}` : ""}`
          : `<p>${escapeHtml(noAnswerLine(show.name, show.anime ?? null))}</p>`
      }
      <p><a href="${escapeHtml(seriesPath(show.name))}">See all ${escapeHtml(show.name)} volumes and prices</a></p>
      ${more.length ? `<h2>More shows</h2>${linkList(more.map((other) => [afterAnimeShowPath(other.name), `Where does the ${withoutThe(other.name)} anime leave off?`]))}` : ""}
    </main>`,
  };
}

// About, What's new, Acknowledgements and How New works: their titles and
// descriptions as the pages set them (usePageMeta), and a line of what each is
const STATIC_PAGES: Record<
  string,
  {
    title: string;
    description: string;
    heading: string;
    // what the page says, for a crawler: plain paragraphs, or titled ones
    body?: { name?: string; text: string }[];
  }
> = {
  "/about": {
    title: "About",
    heading: "About Manga Tracker",
    description:
      "Why Manga Tracker exists: compare what US and Canadian stores charge for each manga volume, keep your place in every series, and see which ones have new volumes out.",
    // the About page's own words (src/pages/About/About.tsx)
    body: [
      {
        text: "Manga Tracker is made by one developer who collects physical manga. Keeping your place when you read several series at once is hard, and so is knowing when a new volume of each one comes out. Your shelf keeps track of both.",
      },
      {
        text: "Collecting is expensive, too. Price check finds the cheapest copies of each volume across US and Canadian stores.",
      },
      {
        name: "Your shelf",
        text: "Save the last chapter you read, rate what you finish, and track the volumes you own. The New tab and the release calendar say when the next ones are out.",
      },
      {
        name: "Price check",
        text: "See what US and Canadian stores charge for any volume, and its price history.",
      },
    ],
  },
  "/updates": {
    title: "What's new",
    heading: "What's new",
    description: UPDATES_DESCRIPTION,
    body: UPDATES.map((update) => ({ name: update.name, text: update.body })),
  },
  "/new-releases": {
    title: NEW_RELEASES_TITLE,
    heading: "How New works",
    description: NEW_RELEASES_DESCRIPTION,
  },
  "/privacy": {
    title: "Privacy policy",
    heading: "Privacy policy",
    description:
      "What Manga Tracker keeps, what stays on your device, who else sees anything, and how to delete it all.",
  },
  "/acknowledgements": {
    title: "Acknowledgements",
    heading: "Acknowledgements",
    description:
      "The services and tools behind Manga Tracker, where its prices come from, the fonts it uses and how its affiliate links work.",
  },
};

const staticTags = (path: string): Tags | null => {
  const page = STATIC_PAGES[path];
  if (!page) return null;
  return {
    title: page.title,
    description: page.description,
    path,
    image: null,
    body: `<main class="crawl-page">
      ${crumbs([["/", SITE_NAME]])}
      <h1>${escapeHtml(page.heading)}</h1>
      <p>${escapeHtml(page.description)}</p>
      ${(page.body ?? [])
        .map(
          ({ name, text }) =>
            `${name ? `<h2>${escapeHtml(name)}</h2>` : ""}<p>${escapeHtml(text)}</p>`,
        )
        .join("")}
      ${linkList(SITE_LINKS.filter(([href]) => href !== path))}
    </main>`,
  };
};

// the FAQ: every question and answer in the page a crawler reads, and as
// FAQPage markup (the same list the app's page shows: src/lib/content/faq.ts)
const faqTags = (): Tags => ({
  title: "FAQ",
  description: FAQ_DESCRIPTION,
  path: "/faq",
  image: null,
  jsonLd: faqJsonLd(),
  body: `<main class="crawl-page">
      ${crumbs([["/", SITE_NAME]])}
      <h1>Manga Tracker FAQ</h1>
      ${FAQ.map(
        (group) =>
          `<h2>${escapeHtml(group.name)}</h2>${group.questions
            .map(
              ({ q, a }) =>
                `<h3>${escapeHtml(q)}</h3>${answerLines(a)
                  .map((line) => `<p>${escapeHtml(line)}</p>`)
                  .join("")}`,
            )
            .join("")}`,
      ).join("")}
      ${linkList(SITE_LINKS.filter(([href]) => href !== "/faq"))}
    </main>`,
});

// the volumes someone owns, as the shared page counts them: their exact list
// when it has gaps, otherwise 1 up to the count
const ownedOf = (m: SharedShelf["manga"][number]) =>
  m.ownedList?.length
    ? m.ownedList
    : Array.from({ length: Math.max(0, m.volumesOwned ?? 0) }, (_, i) => i + 1);

// "1–3, 5, 8–10", as on the page
const ranges = (volumes: number[]) => {
  const out: string[] = [];
  const sorted = [...new Set(volumes)].sort((a, b) => a - b);
  for (let i = 0; i < sorted.length; i++) {
    const start = sorted[i]!;
    while (sorted[i + 1] === sorted[i]! + 1) i++;
    out.push(start === sorted[i] ? `${start}` : `${start}–${sorted[i]}`);
  }
  return out.join(", ");
};

const plural = (n: number, one: string, many = `${one}s`) =>
  `${n} ${n === 1 ? one : many}`;

// someone's shelf, or one series on it (?series=, as the page opens it)
function shelfTags(
  shelf: SharedShelf,
  code: string,
  seriesName: string | undefined,
  origin: string,
): Tags {
  const owner = shelf.displayName;
  const path = `/u/${encodeURIComponent(code)}`;
  const one =
    seriesName &&
    // as the page itself opens it (SharedShelf.tsx)
    byName(shelf.manga, seriesName, (m) => m.name);
  if (one) {
    const owned = ownedOf(one);
    const where = one.status ? "finished" : one.planned ? "to read" : "reading";
    return {
      title: `${one.name} on ${owner}'s shelf`,
      description: owned.length
        ? `${owner} owns ${plural(owned.length, "volume")} of ${one.name} (Vol. ${ranges(owned)}), ${where}. See the rest of their manga shelf.`
        : `${one.name} is on ${owner}'s manga shelf, ${where}. See the rest of their shelf.`,
      path: `${path}?${new URLSearchParams({ series: one.name })}`,
      image: apiImage(one.image, origin),
      noindex: true,
      smallImage: true,
    };
  }
  const volumes = shelf.manga.reduce((n, m) => n + ownedOf(m).length, 0);
  // what they have most of says the most about the shelf
  const top = [...shelf.manga]
    .sort((a, b) => ownedOf(b).length - ownedOf(a).length)
    .slice(0, 3);
  return {
    title: `${owner}'s manga shelf`,
    description: clip(
      [
        `${plural(shelf.manga.length, "series", "series")}, ${plural(volumes, "volume")} owned.`,
        top.length ? `With ${top.map((m) => m.name).join(", ")}.` : "",
      ]
        .filter(Boolean)
        .join(" "),
      // previews show about two lines: all of it is about their shelf
      200,
    ),
    path,
    // a wide picture of their covers fanned out, made by the API
    // (server util/shelf/shelfCard.ts) from AniList's covers. With none of
    // those on the shelf: one cover, small, as before
    ...(shelf.manga.some((m) => m.image?.includes("/anilistcdn/"))
      ? {
          image: `${origin}/api/prices/cover/shelf/${encodeURIComponent(code)}`,
        }
      : {
          image: apiImage(top.find((m) => m.image)?.image ?? null, origin),
          smallImage: true,
        }),
    noindex: true,
  };
}

// the site's own picture for a shared link, 1200 by 630
const SHARE_IMAGE = "/share.png";

// swaps the default tags in index.html for the page's own
function render(
  {
    title,
    description,
    path,
    image,
    jsonLd,
    body,
    noindex,
    smallImage,
    fullTitle: asIs,
    sales,
  }: Tags,
  origin: string,
) {
  const fullTitle = asIs ? title : `${title} | ${SITE_NAME}`;
  const url = origin + path;
  // a page with no picture of its own shows the site's (public/share.png,
  // drawn by server scripts/shareCard.html): a link on Reddit or Discord is
  // never bare text
  const shown = image || `${origin}${SHARE_IMAGE}`;
  const tags = [
    `<title>${escapeHtml(fullTitle)}</title>`,
    `<meta name="description" content="${escapeHtml(description)}" />`,
    `<link rel="canonical" href="${escapeHtml(url)}" />`,
    `<meta property="og:type" content="website" />`,
    `<meta property="og:site_name" content="${SITE_NAME}" />`,
    `<meta property="og:title" content="${escapeHtml(fullTitle)}" />`,
    `<meta property="og:description" content="${escapeHtml(description)}" />`,
    `<meta property="og:url" content="${escapeHtml(url)}" />`,
    `<meta property="og:image" content="${escapeHtml(shown)}" />`,
    // (its size said for the site's own, so the first share shows it wide
    // before the picture has been fetched)
    !image && `<meta property="og:image:width" content="1200" />`,
    !image && `<meta property="og:image:height" content="630" />`,
    `<meta name="twitter:card" content="${smallImage && image ? "summary" : "summary_large_image"}" />`,
    noindex && `<meta name="robots" content="noindex" />`,
    // "<" escaped so a title can never close the script early
    jsonLd &&
      `<script id="page-jsonld" type="application/ld+json">${JSON.stringify(
        jsonLd,
      ).replace(/</g, "\\u003c")}</script>`,
    sales?.length &&
      `<script id="sales-now" type="application/json">${JSON.stringify(
        sales,
      ).replace(/</g, "\\u003c")}</script>`,
    body && BODY_STYLE,
  ].filter(Boolean);

  return (
    template
      .replace(/<title>[\s\S]*?<\/title>\s*/, "")
      .replace(/<meta\s+name="description"[\s\S]*?\/>\s*/, "")
      .replace(/<meta\s+property="og:[^"]+"[\s\S]*?\/>\s*/g, "")
      .replace(/<meta\s+name="twitter:card"[\s\S]*?\/>\s*/, "")
      // a function, so a "$'" or "$&" in a title is kept as written rather than
      // read as a replace pattern
      .replace("</head>", () => `    ${tags.join("\n    ")}\n  </head>`)
      // createRoot replaces whatever is inside #root when the app starts
      .replace(
        '<div id="root"></div>',
        () => `<div id="root">${body ?? ""}</div>`,
      )
  );
}

// ---------- asking the API, briefly cached ----------

// `missing`: the API said the page's volume or series doesn't exist (404).
// An answer it couldn't give right now ("slow down", an error, too slow)
// throws ApiBusy, and the page goes out as 503 (apiAnswer.ts): never as a
// blank or noindexed 200 that makes a real page look empty to search engines
type Summary<T> = { data: T | null; missing: boolean };
const cache = new Map<string, { at: number; answer: Summary<unknown> }>();

// `ip`: the visitor's, so the API's rate limit is per visitor (a crawler)
// rather than this one server for everyone
async function summary<T>(path: string, ip?: string): Promise<Summary<T>> {
  const hit = cache.get(path);
  // a shared shelf briefly: one switched off, or renamed, stops showing
  // in link previews within the minute
  const keptFor = path.startsWith("/api/share/") ? SHARE_CACHE_MS : CACHE_MS;
  if (hit && Date.now() - hit.at < keptFor) return hit.answer as Summary<T>;
  let res: globalThis.Response;
  try {
    res = await fetch(API_URL + path, {
      // marks us as a crawler, so the API never spends a paid price refresh
      headers: {
        "User-Agent": "mangatracker-preview/1.0",
        ...(ip && { "X-Forwarded-For": ip }),
      },
      signal: AbortSignal.timeout(API_TIMEOUT_MS),
    });
  } catch {
    // too slow, or not reachable at all
    throw new ApiBusy(path, "timeout");
  }
  const kind = answerOf(res.status);
  // a body nobody reads still holds its connection: let it go
  if (res.status !== 200) await res.body?.cancel().catch(() => {});
  // not asked again for a while, so a busy API isn't kept busy
  if (kind === "busy") throw new ApiBusy(path, res.status);
  const answer: Summary<T> = {
    data: kind === "found" ? ((await res.json()) as T) : null,
    missing: kind === "missing",
  };
  // only real answers are kept: a failure is asked again next time
  if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value!);
  cache.set(path, { at: Date.now(), answer });
  return answer;
}

// ---------- the server ----------

const app = express();
app.set("trust proxy", 1); // Railway's proxy, for the https:// in URLs
app.disable("x-powered-by");
// the visitor's own address, past Cloudflare (visitorIp.ts)
const throughOurCloudflare = cloudflareProof(
  process.env.CLOUDFLARE_ORIGIN_SECRET,
);
const ipOf = (req: Request) =>
  visitorIp(
    req.ip,
    req.get("cf-connecting-ip"),
    throughOurCloudflare(req.get(ORIGIN_HEADER)),
  );

// what a browser is told about every page of the site itself. (/api answers
// carry the API's own headers.) The content policy enforced is the part
// that can't blank a page: no framing by others, no plugins, no <base>
// pointing scripts elsewhere. Which scripts may run is only reported for
// now (the browser's console says what it would block): covers and
// scripts come from several hosts, and a wrong list blanks the page
const SCRIPTS_REPORTED = [
  "script-src 'self' 'unsafe-inline' https://accounts.google.com/gsi/client https://challenges.cloudflare.com",
  "object-src 'none'",
  "base-uri 'self'",
].join("; ");
app.use((_req, res, next) => {
  res.set({
    "Content-Security-Policy":
      "frame-ancestors 'self'; object-src 'none'; base-uri 'self'",
    "Content-Security-Policy-Report-Only": SCRIPTS_REPORTED,
    // the camera for the barcode scanner, nothing else of the device's
    "Permissions-Policy":
      "camera=(self), microphone=(), geolocation=(), payment=(), usb=()",
    "Strict-Transport-Security": "max-age=31536000; includeSubDomains",
    "X-Content-Type-Options": "nosniff",
    // nobody else's page can put this site in a frame and trick a click
    "X-Frame-Options": "SAMEORIGIN",
    "Referrer-Policy": "strict-origin-when-cross-origin",
  });
  next();
});

// The browser calls /api on this site; each request is streamed to the API
// and its answer streamed back (live price checks included). The forwarded
// headers tell the API the visitor's IP and that they're on https, so its
// secure session cookie is still set
const HOP_BY_HOP = [
  "connection",
  "keep-alive",
  "proxy-authorization",
  "proxy-authenticate",
  "proxy-connection",
  "te",
  "trailer",
  "upgrade",
  "forwarded",
  "x-real-ip",
];
// a slow price lookup takes a while; nothing takes this long
const PASS_THROUGH_MS = 90_000;

app.use("/api", (req, res) => {
  if (!API_URL) {
    res.status(502).json({ error: [{ msg: "API_INTERNAL_URL isn't set" }] });
    return;
  }
  const target = new URL(req.originalUrl, API_URL);
  // only ever the API itself: a request line naming another address
  // ("GET http://elsewhere/api/x") would otherwise send this server there
  // and only its /api: "/api/../x" or "/api/%2e%2e/x" would otherwise
  // reach the API's other routes once the dots are resolved
  if (
    target.origin !== new URL(API_URL).origin ||
    !target.pathname.startsWith("/api/") ||
    /(^|\/)(\.|%2e){1,2}(\/|$)|\\/i.test(req.path)
  ) {
    res.status(400).json({ error: [{ msg: "Bad request" }] });
    return;
  }
  const client = target.protocol === "https:" ? https : http;
  // the visitor's address goes on as X-Forwarded-For, worked out here; the
  // header it came from, and our Cloudflare proof, stop here
  const headers: http.OutgoingHttpHeaders = {
    ...req.headers,
    host: target.host,
    "x-forwarded-for": ipOf(req),
    "x-forwarded-proto": req.protocol,
    "x-forwarded-host": req.get("host") ?? "",
  };
  delete headers["cf-connecting-ip"];
  delete headers[ORIGIN_HEADER];
  // headers about this one connection, not for the next hop (RFC 9110)
  for (const name of HOP_BY_HOP) delete headers[name];
  const upstream = client.request(
    target,
    {
      method: req.method,
      headers,
    },
    (answer) => {
      res.writeHead(answer.statusCode ?? 502, answer.headers);
      // the API gone partway through an answer: the visitor isn't left waiting
      answer.on("error", () => res.destroy());
      answer.pipe(res);
    },
  );
  // an API that stops answering, or a visitor who leaves, lets go of the
  // connection rather than holding it open
  upstream.setTimeout(PASS_THROUGH_MS, () =>
    upstream.destroy(new Error("timed out")),
  );
  let visitorLeft = false;
  res.on("close", () => {
    if (res.writableFinished) return;
    // (once the API has failed, this closing is ours, not the visitor's)
    visitorLeft = !upstream.destroyed;
    upstream.destroy();
  });
  upstream.on("error", (e) => {
    // our own letting go, above, comes back as "socket hang up": nothing
    // failed, and there's nobody to answer
    if (visitorLeft) return;
    console.error(`API pass-through failed for ${req.originalUrl}:`, e.message);
    if (res.headersSent) res.destroy();
    else
      res.status(502).json({
        error: [{ msg: "The server isn't answering. Try again in a moment." }],
      });
  });
  req.pipe(upstream);
});

// The sitemap is made by the API, which knows every series and volume, but
// search engines trust a sitemap on the site's own domain most. So it's
// passed through here, and robots.txt points at this copy
// the last sitemap the API gave us, served whenever the API can't answer
// (mid-deploy, restarting, slow) so a crawler never reads an error
let lastSitemap: string | null = null;

async function fetchSitemap() {
  const upstream = await fetch(`${API_URL}/sitemap.xml`, {
    signal: AbortSignal.timeout(10_000),
  });
  if (!upstream.ok) throw new Error(`API responded ${upstream.status}`);
  const xml = await upstream.text();
  if (!xml.startsWith("<?xml") || !xml.includes("<urlset")) {
    throw new Error("API answered with something that isn't a sitemap");
  }
  lastSitemap = xml;
  return xml;
}

// before anything has worked: the pages every visitor can reach
const basicSitemap = (origin: string) =>
  `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${["/", "/series", "/editions", "/deals", ...BUDGETS.map(cheapSeriesPath), "/faq", "/new-releases", "/about", "/updates"].map((path) => `  <url><loc>${origin}${path}</loc></url>`).join("\n")}
</urlset>
`;

app.get("/sitemap.xml", async (req, res) => {
  let xml: string;
  try {
    xml = await fetchSitemap();
  } catch (e) {
    console.error("sitemap pass-through failed:", (e as Error).message);
    xml = lastSitemap ?? basicSitemap(`${req.protocol}://${req.get("host")}`);
  }
  res
    .type("application/xml")
    .set("Cache-Control", "public, max-age=3600")
    .send(xml);
});

// have a copy ready from the start
if (API_URL) fetchSitemap().catch(() => {});

// the built robots.txt names the API's sitemap; this one names ours
const robots = readFileSync(`${DIST}robots.txt`, "utf8").replace(
  /^Sitemap:.*$/m,
  "",
);
// Digital Asset Links: says the Google Play app (lib/playAppReferrer.ts
// PLAY_PACKAGE) may show this site full screen, without an address bar.
// ANDROID_CERT_SHA256 holds the SHA-256 fingerprints of the keys the app is
// signed with, comma-separated: your own upload key, and Google Play's app
// signing key once it's in the Play Console. None set: an empty list, and
// the app still opens, with Chrome's address bar showing
// (ANDROID_APP_FINGERPRINTS, read by an older copy of this route, counts
// too: the two lists are one)
const ANDROID_FINGERPRINTS = [
  process.env.ANDROID_CERT_SHA256,
  process.env.ANDROID_APP_FINGERPRINTS,
]
  .join(",")
  .split(",")
  .map((f) => f.trim().toUpperCase())
  .filter((f) => /^([0-9A-F]{2}:){31}[0-9A-F]{2}$/.test(f));
app.get("/.well-known/assetlinks.json", (_req, res) => {
  res
    .type("application/json")
    .set("Cache-Control", "public, max-age=3600")
    .send(
      JSON.stringify(
        ANDROID_FINGERPRINTS.length
          ? [
              {
                relation: ["delegate_permission/common.handle_all_urls"],
                target: {
                  namespace: "android_app",
                  package_name: "xyz.mangatracker.app",
                  sha256_cert_fingerprints: ANDROID_FINGERPRINTS,
                },
              },
            ]
          : [],
      ),
    );
});

// Old addresses the owner sends on to new ones (owner area, Settings):
// asked of the API every minute, followed with a 302, the query kept. Never
// for the API or the owner area. One the API can't give leaves the last
let redirects = new Map<string, string>();
async function fetchRedirects() {
  if (!API_URL) return;
  try {
    const res = await fetch(`${API_URL}/api/site/redirects`, {
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) return;
    const { redirects: pairs } = (await res.json()) as {
      redirects: [string, string][];
    };
    redirects = new Map(pairs.map(([from, to]) => [from.toLowerCase(), to]));
  } catch {
    // the API is busy or down: the last list stands
  }
}
void fetchRedirects();
setInterval(() => void fetchRedirects(), 60_000).unref();
// a target on this site only: "//x" and "/\\x" are other websites to a
// browser. Checked again here, whatever the API stored
const SAME_SITE = /^\/(?![/\\])[^\s\\]*$/;
app.use((req, res, next) => {
  if (!redirects.size || req.method !== "GET") return next();
  const path = req.path.replace(/\/+$/, "").toLowerCase() || "/";
  const to = redirects.get(path);
  if (!to || !SAME_SITE.test(to)) return next();
  const query = req.originalUrl.slice(req.path.length);
  // 302, kept briefly: a redirect the owner removes stops at once, where a
  // 301 would stay in browsers for good
  res.set("Cache-Control", "public, max-age=300");
  res.redirect(302, to.includes("?") ? to : to + query);
});

app.get("/robots.txt", (req, res) => {
  const origin = `${req.protocol}://${req.get("host")}`;
  res.type("text/plain").send(`${robots.trimEnd()}
Sitemap: ${origin}/sitemap.xml
`);
});

// Links that open the app instead, for anyone who has it (the app's
// +native-intent.tsx takes each to its screen). Only the pages the app has:
// signing in, help and the legal pages stay in the browser. iPhone: Universal
// Links, for the App Store app (team 84JH94RQR3)
const APP_PAGES = [
  "/u/*",
  "/prices",
  "/prices/*",
  "/deals",
  "/series",
  "/year",
  "/year/*",
  "/after-the-anime",
  "/after-the-anime/*",
  "/calendar",
  "/to-buy",
  "/new-releases",
  "/details/*",
];
app.get("/.well-known/apple-app-site-association", (_req, res) => {
  res.type("application/json").send({
    applinks: {
      details: [
        {
          appIDs: ["84JH94RQR3.xyz.mangatracker.app"],
          components: APP_PAGES.map((page) => ({ "/": page })),
        },
      ],
    },
  });
});

// hashed build files never change; everything else is checked each time
app.use(
  "/assets",
  express.static(`${DIST}assets`, { immutable: true, maxAge: "1y" }),
);
app.use(express.static(DIST, { index: false, maxAge: 0 }));

const sendPage = (res: Response, html: string) =>
  res.set("Cache-Control", "no-cache").type("html").send(html);

// the page's own tags when we can get them; the plain app if not. A page
// whose volume or series doesn't exist still shows the app (it says so), but
// with a real 404, so search engines don't index it as a page
const withTags =
  (
    load: (req: Request, origin: string) => Promise<Tags | "missing" | null>,
    redirectTo = false,
  ) =>
  async (req: Request, res: Response) => {
    const origin = `${req.protocol}://${req.get("host")}`;
    try {
      const tags = API_URL ? await load(req, origin) : null;
      // a volume under an old or ISBN-only address: a permanent redirect to
      // its own, rather than the app swapping the address in the browser
      if (redirectTo && tags && tags !== "missing" && req.path !== tags.path) {
        const query = req.originalUrl.slice(req.path.length);
        res.redirect(301, tags.path + query);
        return;
      }
      if (tags === "missing") res.status(404);
      // the Play app opening: no crawler text flashing before the app starts
      // (lib/playAppReferrer.ts), only the splash colour. Its tags stay
      const fromApp = openedFromPlayApp(req.get("referer") ?? "");
      sendPage(
        res,
        tags && tags !== "missing"
          ? render(fromApp ? { ...tags, body: undefined } : tags, origin)
          : template,
      );
    } catch (e) {
      console.error(
        `preview tags failed for ${req.originalUrl}:`,
        (e as Error).message,
      );
      // the API couldn't answer now: "come back later" to search engines,
      // who keep the page as they last saw it. A reader still gets the app,
      // which loads the page itself
      if (e instanceof ApiBusy)
        res.status(503).set("Retry-After", String(RETRY_AFTER_SECONDS));
      sendPage(res, template);
    }
  };

// the series a /prices/series/... address names, as the API has it stored
async function seriesSummaryOf(req: Request) {
  const name =
    (typeof req.query.name === "string" && req.query.name) ||
    String(req.params.slug).replace(/-/g, " ");
  // a bare address is held to the series' own names, as the page is
  const strict: Record<string, string> =
    typeof req.query.name === "string" ? {} : { strict: "true" };
  return summary<SeriesSummary>(
    `/api/prices/summary/series?${new URLSearchParams({ name, ...strict })}`,
    ipOf(req),
  );
}

// nothing stored to describe it: a made-up name, or a series nobody has
// opened yet. Not indexed, so a made-up one never counts as a page (a "soft
// 404"); a real one gets its tags once someone opens it
const unknownSeriesTags = (req: Request): Tags => ({
  title: "Manga prices",
  description: HOME_DESCRIPTION.replace(/&#39;/g, "'").replace(/&amp;/g, "&"),
  path: req.path,
  image: null,
  noindex: true,
});

app.get(
  "/prices/series/:slug",
  withTags(async (req, origin) => {
    const { data, missing } = await seriesSummaryOf(req);
    if (missing) return "missing";
    if (!data) return unknownSeriesTags(req);
    const tags = seriesTags(data, origin);
    // a series whose anime we can answer for links to that page
    const anime = await summary<AfterAnime>(
      `/api/after-anime?${new URLSearchParams({ name: data.name })}`,
      ipOf(req),
    ).catch(() => ({ data: null }));
    if (anime.data?.stops.length && tags.body)
      tags.body = tags.body.replace(
        "</main>",
        () =>
          `<p><a href="${escapeHtml(afterAnimeShowPath(data.name))}">${escapeHtml(showQuestion(data.name))}</a></p></main>`,
      );
    return tags;
  }),
);

// an edition's own page. Whether the series has it, and its books, come
// from the stored summary, so a slow catalog never costs the page its own
// title and address; the books' prices are added when the editions answer
// in time. An edition the series doesn't have gets the series page's tags,
// which name the series' own address as the one to index
app.get(
  "/prices/series/:slug/:edition",
  withTags(async (req, origin) => {
    const { data, missing } = await seriesSummaryOf(req);
    if (missing) return "missing";
    if (!data) return unknownSeriesTags(req);
    const key = String(req.params.edition);
    const stored = data.editions?.find((l) => l.key === key);
    if (!stored) return seriesTags(data, origin);
    const priced = await summary<{ lines: EditionLineSummary[] }>(
      `/api/prices/editions?${new URLSearchParams({ name: data.name })}`,
      ipOf(req),
    ).catch(() => ({ data: null }));
    const pricedLine = priced.data?.lines?.find((l) => l.key === key);
    const line: EditionLineSummary = {
      key: stored.key,
      label: stored.label,
      books: stored.books.map((book) => {
        const found = pricedLine?.books.find((b) => b.number === book.number);
        return {
          number: book.number,
          volumes: book.volumes,
          isbn13: found?.isbn13 ?? null,
          title: found?.title ?? null,
          knownPriceCents: found?.knownPriceCents ?? null,
          knownCheckedAt: found?.knownCheckedAt ?? null,
        };
      }),
    };
    return editionTags(data, line, origin);
  }),
);

app.get(
  "/prices/:isbn{/:slug}",
  withTags(async (req, origin) => {
    const isbn = String(req.params.isbn);
    if (!/^[\dXx-]{10,17}$/.test(isbn)) return "missing";
    const { data, missing } = await summary<VolumeSummary>(
      `/api/prices/summary/volume/${encodeURIComponent(isbn)}`,
      ipOf(req),
    );
    if (missing) return "missing";
    return data && volumeTags(data, origin);
  }, true),
);

// a shared shelf: a link preview with their name and what's on it. Not
// shared (or never was): the plain app, which says so
app.get(
  "/u/:code",
  withTags(async (req, origin) => {
    const code = String(req.params.code);
    if (!/^[\w-]{4,40}$/.test(code)) return null;
    const { data } = await summary<SharedShelf>(
      `/api/share/${encodeURIComponent(code)}`,
      ipOf(req),
    );
    const series =
      typeof req.query.series === "string" ? req.query.series : undefined;
    return data && shelfTags(data, code, series, origin);
  }),
);

// someone's year in manga, on their shared shelf's link: their title and
// its line, with the covers of their shelf (the magazine cover is drawn in
// the browser, so the preview uses the shelf's fanned covers)
type SharedYear = {
  displayName: string;
  year: { year: number; title: { name: string; line: string } };
};
app.get(
  "/u/:code/year{/:year}",
  withTags(async (req, origin) => {
    const code = String(req.params.code);
    if (!/^[\w-]{4,40}$/.test(code)) return null;
    const asked = req.params.year
      ? `?year=${encodeURIComponent(String(req.params.year))}`
      : "";
    const { data } = await summary<SharedYear>(
      `/api/share/${encodeURIComponent(code)}/year${asked}`,
      ipOf(req),
    );
    if (!data) return null;
    const { displayName, year } = data;
    return {
      title: `${displayName}'s ${year.year} in manga: ${year.title.name}`,
      description: clip(year.title.line, 200),
      path: `/u/${encodeURIComponent(code)}/year/${year.year}`,
      image: `${origin}/api/prices/cover/shelf/${encodeURIComponent(code)}`,
      noindex: true,
    };
  }),
);

// the home page and the full series list: their own tags and a body of
// links. A page of the list (?page=2) or a filter is the plain app, which
// sets its own canonical
app.get(
  "/",
  withTags(async (req) => {
    const none = () => ({ data: null });
    const [highlights, sales] = await Promise.all([
      summary<Highlights>("/api/prices/highlights", ipOf(req)).catch(none),
      summary<{ deals: unknown[] }>("/api/collector/deals", ipOf(req)).catch(
        none,
      ),
    ]);
    return { ...homeTags(highlights.data), sales: sales.data?.deals };
  }),
);

app.get(
  "/series",
  withTags(async (req) => {
    if (Object.keys(req.query).length) return null;
    const { data } = await summary<SeriesIndexEntry[]>(
      "/api/prices/series-index",
      ipOf(req),
    );
    return Array.isArray(data) ? seriesIndexTags(data) : null;
  }),
);

app.get(
  "/editions",
  withTags(async (req) => {
    const { data } = await summary<EditionsEntry[]>(
      "/api/prices/editions-index",
      ipOf(req),
    );
    return Array.isArray(data) ? editionsIndexTags(data) : null;
  }),
);

app.get(
  "/deals",
  withTags(async (req) => {
    const { data } = await summary<{ deals: Deal[] }>(
      "/api/prices/deals",
      ipOf(req),
    );
    return dealsTags(topDeals(data?.deals ?? []));
  }),
);

for (const budget of BUDGETS) {
  app.get(
    cheapSeriesPath(budget),
    withTags(async (req) => {
      const { data } = await summary<{ series: CheapSeries[] }>(
        "/api/prices/cheap-series",
        ipOf(req),
      );
      return cheapSeriesTags(budget, data?.series ?? null);
    }),
  );
}

app.get(
  "/after-the-anime",
  withTags(async (req) => {
    const { data } = await summary<AfterAnimeShow[]>(
      "/api/after-anime/index",
      ipOf(req),
    );
    return afterAnimeIndexTags(Array.isArray(data) ? data : []);
  }),
);

app.get(
  "/after-the-anime/:slug",
  withTags(async (req, origin) => {
    // the owner's review page is the plain app
    if (req.params.slug === "review") return null;
    const name =
      (typeof req.query.name === "string" && req.query.name) ||
      String(req.params.slug).replace(/-/g, " ");
    const { data, missing } = await summary<AfterAnime>(
      `/api/after-anime?${new URLSearchParams({ name })}`,
      ipOf(req),
    );
    if (missing) return "missing";
    if (!data) return null;
    // the other shows, for the links at its foot; the page is whole without
    const others = await summary<AfterAnimeShow[]>(
      "/api/after-anime/index",
      ipOf(req),
    ).catch(() => ({ data: null }));
    return afterAnimeTags(
      data,
      Array.isArray(others.data) ? others.data : [],
      origin,
    );
  }),
);

app.get(
  "/faq",
  withTags(async () => faqTags()),
);

app.get(
  Object.keys(STATIC_PAGES),
  withTags(async (req) => staticTags(req.path)),
);

// every other address is the single-page app, as `serve -s` did. One that
// isn't a page shows the app's not-found page, with a real 404
app.get("/{*path}", (req, res) => {
  if (!isAppPage(req.path)) res.status(404);
  sendPage(res, template);
});

app.listen(PORT, () => {
  console.log(`site on http://localhost:${PORT}`);
});
