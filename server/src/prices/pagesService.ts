// The pages that aren't one volume or one series: the series index, link
// previews and crawler summaries, the deals page and the price home. Reads
// only what's stored. Part of the price service (service.ts lists the parts).
import { stillShown } from "../models/priceAge.js";
import { cardPrices, type CardPrices } from "./cardPrices.js";
import { getCheapSeries } from "./cheapSeries.js";
import { dealHidden } from "../owner/ownerPrices.js";
import { shownCopies, type CurrentRow } from "../models/priceBooks.js";
import { pickedPopular } from "./popularPicks.js";
import {
  dealStillShown,
  forgetDealPrices,
  isDealPrice,
} from "../models/priceLists.js";
import {
  DEALS_OF_A_SERIES,
  fewOfASeries,
  firstDeals,
  type DealShelfRow,
} from "./shelfDeals.js";
import { deliveredCents, isEbayStore } from "./shipping.js";
import { asBackground } from "./callLog.js";
import { genreOf } from "../util/shelf/pickGenre.js";
import { affiliateOfferUrl, isAffiliateUrl } from "./stores/storeLinks.js";
import { owns } from "../util/shelf/ownedList.js";
import { publicReviews } from "../reviews/reviews.js";
import {
  knownDaysOf,
  lineIsbns,
  linesWithDays,
  linesWithKnownDays,
  volumeAbout,
  type KnownDay,
} from "./volumeDetails.js";
import {
  volumeHeading,
  titleVolume,
  shopName,
  isWellKnown,
} from "./volumeNames.js";
import { hasNoCover } from "../models/coversAndSitemap.js";
import priceQueries, { SHOWN_FOR_MS } from "../models/priceQueries.js";
import { prisma } from "../config/prisma.js";
import { englishAuthors } from "./sources/catalog.js";
import {
  getSeriesInfo,
  getTrending,
  savedSeriesInfos,
  knownSeriesName,
  listKnownSeries,
} from "./sources/anilist.js";
import {
  editionOfTitle,
  seriesName,
  seriesOfBook,
  slugify,
} from "./stores/match.js";
import { volumesKey } from "./volumesKey.js";
import { editionsKey } from "./editionSource.js";
import {
  countedBooks,
  reportChanges,
  shownLines,
} from "../util/shelf/editionReports.js";
import type { EditionLine } from "./editionLines.js";
import { isCollection, type SeriesHit, type SeriesInfo } from "./types.js";
import { publisherOf } from "./publishers.js";
import { isRebind, getSeries } from "./seriesService.js";
import {
  type KnownVolume,
  findOnShelf,
  knownVolumesBySeries,
} from "./shelfService.js";
import { isNovelName, priceName } from "./lightNovel.js";

// ---------- series index ----------

// every series with volumes known, for the /series page: AniList's facts
// plus how many US volumes we know. A series someone only looked up, with no
// volume found yet, is a near-empty page: it joins once its list is built
// (the sitemap leaves it out the same way). Database and memory only
export async function getSeriesIndex() {
  const [series, bySeries] = await Promise.all([
    listKnownSeries(),
    knownVolumesBySeries(),
  ]);
  // one per volume number: the same volume is known under several ISBNs
  // (a rebind, a UK printing, another catalog's spelling), and counting
  // those said Naruto has 96 volumes
  const volumesKnown = (name: string) =>
    new Set(
      [...(bySeries.get(slugify(name))?.values() ?? [])]
        .map((v) => titleVolume(v.title))
        .filter((n) => n != null && Number.isInteger(n) && n >= 1),
    ).size;
  return series
    .map((info) => ({
      name: info.name,
      coverUrl: info.coverUrl,
      score: info.score,
      // only a few raters' mean: "Top rated" keeps it below the rest
      ...(info.fewRaters ? { fewRaters: true } : {}),
      popularityRank: info.popularityRank,
      genres: info.genres ?? [],
      // the one it shows (util/shelf/pickGenre.ts)
      genre: genreOf(info),
      status: info.status,
      volumes: info.volumes,
      knownVolumes: volumesKnown(info.name),
    }))
    .filter((entry) => entry.knownVolumes > 0);
}

// ---------- editions index ----------

// one edition line of a series, as the /editions page lists it: its real
// books (util/shelf/realBooks.ts, the series page's own rule) with what each
// holds, whether a catalog lists it or it's vouched for, and its date
type EditionsEntryLine = {
  key: string;
  label: string;
  spans: {
    number: number;
    from: number;
    to: number;
    listed: boolean;
    sure: boolean;
    published: string | null;
    // its own price page (/prices/<isbn13>/<title>), when a catalog has it
    isbn13: string | null;
    title: string | null;
  }[];
};

// every series with an omnibus or deluxe line saved (editionSource.ts, beside
// its other lists), most popular first: the /editions page, its crawler text
// and the sitemap. Database and memory only, never a catalog
const EDITIONS_INDEX_MS = 10 * 60_000;
let editionsIndexKept: {
  at: number;
  // readers' reports and the owner's decisions as they stood: a new one
  // shows at once (util/shelf/editionReports.ts)
  changes: number;
  entries: Awaited<ReturnType<typeof readEditionsIndex>>;
} | null = null;
export async function getEditionsIndex(now = Date.now()) {
  if (
    editionsIndexKept &&
    now - editionsIndexKept.at < EDITIONS_INDEX_MS &&
    editionsIndexKept.changes === reportChanges()
  )
    return editionsIndexKept.entries;
  const changes = reportChanges();
  const entries = await readEditionsIndex();
  editionsIndexKept = { at: now, changes, entries };
  return entries;
}

async function readEditionsIndex() {
  const [rows, series, counted] = await Promise.all([
    prisma.seriesVolumes.findMany({
      where: { key: { endsWith: ":editions" } },
      select: { key: true, volumes: true },
    }),
    listKnownSeries(),
    countedBooks().catch(() => new Map()),
  ]);
  const linesByKey = new Map(
    rows.map((row) => [row.key, row.volumes as unknown as EditionLine[]]),
  );
  // every book's saved day, in one read
  const days = await knownDaysOf(
    [...linesByKey.values()].flatMap((lines) =>
      Array.isArray(lines) ? lineIsbns(lines) : [],
    ),
  ).catch(() => new Map<string, KnownDay>());
  const entries = [];
  for (const info of series) {
    const stored = linesByKey.get(editionsKey(info.name));
    if (!Array.isArray(stored)) continue;
    // as every page shows them (util/shelf/editionReports.ts shownLines)
    // with their books' saved days (volumeDetails.ts linesWithKnownDays)
    const saved = linesWithDays(shownLines(counted, info.name, stored), days);
    const lines: EditionsEntryLine[] = [];
    for (const line of saved) {
      // a line nothing lists or vouches for isn't shown at all
      if (!line.books.some((book) => book.listed || book.sure)) continue;
      const books = line.books;
      lines.push({
        key: line.key,
        label: line.label,
        spans: books.map((book) => ({
          number: book.number,
          from: Math.min(...book.volumes),
          to: Math.max(...book.volumes),
          listed: Boolean(book.listed),
          sure: Boolean(book.sure),
          published: book.published ?? null,
          isbn13: book.isbn13 ?? null,
          title: book.title ?? null,
        })),
      });
    }
    if (!lines.length) continue;
    entries.push({
      name: info.name,
      slug: slugify(info.name),
      coverUrl: info.coverUrl,
      popularityRank: info.popularityRank,
      lines,
    });
  }
  return entries.sort(
    (a, b) =>
      (a.popularityRank ?? Infinity) - (b.popularityRank ?? Infinity) ||
      a.name.localeCompare(b.name),
  );
}

// ---------- link previews ----------

// what a shared link's preview needs, from the database alone: no catalog,
// no store APIs, so the site's preview server can ask on every page load
export async function getVolumeSummary(isbn13: string) {
  const book = await priceQueries.getBook(isbn13);
  if (!book) return null;
  const [stored, usual] = await Promise.all([
    priceQueries.getCurrentOffers(isbn13),
    priceQueries.getNewPriceMedian(isbn13),
  ]);
  const offers = shownCopies(stored, usual, "us");
  // box sets and omnibuses are listed on the page, but aren't this volume's price
  const inStock = offers.filter((o) => o.inStock && !isCollection(o));
  const newPrint = inStock.filter(
    (o) => o.condition === "new" && o.format === "print",
  );
  const bestNew = inStock.find(
    (o) => o.condition === "new" && o.format === "print",
  );
  const [series, saved, [coverRow], about] = await Promise.all([
    getSeriesInfo(seriesOfBook(book.title)).catch(() => null),
    priceQueries.getSavedVolume(isbn13).catch(() => null),
    priceQueries.getCoverIds([isbn13]).catch(() => []),
    // its day as its list shows it, as on its own page (volumeService.ts
    // reads the list saved under the same name: seriesOfBook)
    volumeAbout(isbn13, seriesOfBook(book.title)).catch(() => null),
  ]);
  const seriesLabel = series?.name ?? seriesOfBook(book.title);
  return {
    isbn13: book.isbn13.trim(),
    title: book.title,
    // what the page is called (the address stays on the title)
    heading: volumeHeading(book.title, seriesLabel, saved),
    // saved before englishAuthors: "尾田栄一郎" alone shows none
    authors:
      englishAuthors(book.authors?.split(/,\s*/)) ??
      (series?.authors?.join(", ") || null),
    publisher: publisherOf(book.isbn13, { work: [book.publisher] }),
    year: book.year,
    // an edition we know has no cover: none, so previews and search engines
    // get the series' picture instead of an image address that answers 404
    coverUrl: hasNoCover(coverRow) ? null : book.coverUrl,
    seriesName: series?.name ?? seriesOfBook(book.title),
    seriesCoverUrl: series?.coverUrl ?? null,
    // stores people know first; `knownStores` is just those, for search
    // results, where "at nuclearwaste" reads as spam
    stores: [...new Set(offers.map((o) => o.store))].sort(
      (a, b) => Number(isWellKnown(b)) - Number(isWellKnown(a)),
    ),
    // stores, counting a big store's sellers as the store
    storeCount: new Set(offers.map((o) => shopName(o.store))).size,
    knownStores: [
      ...new Set(
        offers
          .map((o) => o.store)
          .filter(isWellKnown)
          .map(shopName),
      ),
    ],
    // the range search engines get (AggregateOffer): new print copies only,
    // as the page's "New from" line says. An ebook or a used copy made it
    // read $6.99 to $69.99 beside "New from $11.77"
    lowCents: newPrint[0]?.priceCents ?? null,
    highCents: newPrint.at(-1)?.priceCents ?? null,
    offerCount: newPrint.length,
    bestNew: bestNew
      ? {
          store: bestNew.store,
          priceCents: bestNew.priceCents,
          // the name to show in a search result, when it's one people know
          known: isWellKnown(bestNew.store) ? shopName(bestNew.store) : null,
        }
      : null,
    // the day the volume's own page shows (volumeAbout: ranked, and only
    // once out); a preorder's coming day from its list
    published: about?.published ?? saved?.published ?? null,
    pages: saved?.pages ?? about?.pages ?? null,
    // the publisher's description of this volume (a collector's list, or
    // Google's): the crawler text's own words, not only the series'
    description: about?.description ?? null,
    // readers' rating, and the reviews anyone may be shown (never a spoiler)
    reviews: await publicReviews(book.isbn13.trim()).catch(() => null),
    seriesDescription: series?.description ?? null,
    ...(await nearbyVolumes(isbn13, book.title, seriesLabel)),
    // the stored prices, cheapest first, written into the page for crawlers
    offers: inStock.slice(0, SUMMARY_OFFERS).map((o) => ({
      store: o.store,
      condition: o.condition,
      format: o.format,
      priceCents: o.priceCents,
    })),
  };
}

const SUMMARY_OFFERS = 12;

const NEARBY_VOLUMES = 12;

// the volumes around this one in its series, from what's known (memory and
// database only): the one before and after, and a dozen nearest by number,
// for the page's links. One volume per number
async function nearbyVolumes(isbn13: string, title: string, series: string) {
  const bySeries = await knownVolumesBySeries().catch(() => null);
  const byNumber = new Map<number, KnownVolume>();
  for (const key of new Set([slugify(series), slugify(seriesName(title))])) {
    for (const v of bySeries?.get(key)?.values() ?? []) {
      const n = titleVolume(v.title);
      if (n == null) continue;
      // this volume itself wins its number
      if (!byNumber.has(n) || v.isbn13.trim() === isbn13) byNumber.set(n, v);
    }
  }
  // this page's own book holds its number, even an edition the series' list
  // passed over (a rebind someone opened)
  const own = titleVolume(title);
  if (own != null) byNumber.set(own, { isbn13, title });
  const list = [...byNumber.entries()]
    .sort(([a], [b]) => a - b)
    .map(([volume, v]) => ({
      isbn13: v.isbn13.trim(),
      title: v.title,
      volume,
    }));
  const at = list.findIndex((v) => v.isbn13 === isbn13);
  if (at === -1) return { prev: null, next: null, nearby: [] };
  const nearby = list
    .filter((_, i) => i !== at)
    .map((v, i) => ({ v, d: Math.abs(i + (i >= at ? 1 : 0) - at) }))
    .sort((a, b) => a.d - b.d)
    .slice(0, NEARBY_VOLUMES)
    .map(({ v }) => v)
    .sort((a, b) => a.volume - b.volume);
  return { prev: list[at - 1] ?? null, next: list[at + 1] ?? null, nearby };
}
const SUMMARY_VOLUMES = 200;

export async function getSeriesSummary(asked: string) {
  const name = await knownSeriesName(asked);
  const info = await getSeriesInfo(name).catch(() => null);
  if (!info) return null;
  // the volumes we know, with the lowest new price we already have: memory
  // and database only, like the shelf
  const bySeries = await knownVolumesBySeries().catch(() => null);
  const known = new Map<string, KnownVolume>();
  for (const key of new Set([slugify(info.name), slugify(seriesName(asked))])) {
    bySeries?.get(key)?.forEach((v, isbn) => known.set(isbn, v));
  }
  // one per volume number: the same volume turns up under several ISBNs and
  // spellings ("ONE PIECE 28", "One Piece, Vol. 28", a library rebind). The
  // publisher's edition first, then one with a price. A book with no number
  // (a guidebook) isn't one of the run
  const candidates = [...known.values()].filter(
    (v) => titleVolume(v.title) != null,
  );
  // (as its cards show it: cardPrices.ts)
  const prices = await cardPrices(
    candidates.map((v) => v.isbn13),
    "us",
  ).catch(() => new Map<string, CardPrices>());
  // a recent price, then an older one, then none
  const pricedRank = (price?: CardPrices["new"]) =>
    price ? (stillShown(price.checkedAt) ? 0 : 1) : 2;
  const rank = (v: KnownVolume) =>
    (isRebind(v.isbn13) ? 3 : 0) + pricedRank(prices.get(v.isbn13.trim())?.new);
  const byNumber = new Map<number, KnownVolume>();
  for (const v of candidates) {
    const n = titleVolume(v.title)!;
    const had = byNumber.get(n);
    if (!had || rank(v) < rank(had)) byNumber.set(n, v);
  }
  const volumes = [...byNumber.entries()]
    .sort(([a], [b]) => a - b)
    .map(([, v]) => v)
    .slice(0, SUMMARY_VOLUMES);
  // its omnibus and deluxe lines as saved, book by book: which volumes each
  // holds, for the crawler text's "Other editions" (database only)
  const savedLines = await prisma.seriesVolumes
    .findUnique({
      where: { key: editionsKey(info.name) },
      select: { volumes: true },
    })
    .catch(() => null);
  // as every page shows them (util/shelf/editionReports.ts shownLines)
  const editions = (
    await linesWithKnownDays(
      shownLines(
        await countedBooks().catch(() => new Map()),
        info.name,
        Array.isArray(savedLines?.volumes)
          ? (savedLines.volumes as unknown as EditionLine[])
          : [],
      ),
    )
  )
    .map((line) => ({
      key: line.key,
      label: line.label,
      books: line.books.map((book) => ({
        number: book.number,
        volumes: book.volumes,
        listed: Boolean(book.listed),
        sure: Boolean(book.sure),
        published: book.published ?? null,
      })),
    }))
    .filter((line) => line.books.length);
  return {
    name: info.name,
    editions,
    description: info.description,
    coverUrl: info.coverUrl,
    genres: info.genres,
    genre: genreOf(info),
    // the original run, as AniList has it, for the crawler text's "30 volumes
    // in Japan, finished" (client/src/lib/seriesFacts.ts originalRun)
    status: info.status ?? null,
    originalVolumes: info.volumes ?? null,
    origin: info.origin ?? null,
    volumes: volumes.map((v) => ({
      isbn13: v.isbn13.trim(),
      title: v.title,
      volume: titleVolume(v.title),
      // a preorder is listed, but not in what the series costs today
      published: v.published ?? null,
      fromCents: prices.get(v.isbn13.trim())?.new?.cents ?? null,
      fromCheckedAt: prices.get(v.isbn13.trim())?.new?.checkedAt ?? null,
    })),
  };
}

// ---------- price home ----------

// latest deals: volumes now cheaper than their own average, from prices we
// already have. Recently checked: the latest volumes anyone looked up
// the popular row: only series we've found English books for. AniList's
// trending list is full of series read in English only on apps, or not yet
// translated, whose pages would say there's nothing to price. One not looked
// up yet is looked up after answering, a few at a time, and joins the row
// once its books are found
const TRENDING_SHOWN = 12;
const TRENDING_CHECKS_PER_VISIT = 6;
const checkingTrending = new Set<string>();
// what a background check found, by the name the row asked about (the series
// may be saved under another): rechecked after a day when it found nothing
const TRENDING_RECHECK_MS = 24 * 60 * 60 * 1000;
const trendingFound = new Map<string, { at: number; books: number }>();
async function withEnglishBooks(hits: SeriesHit[]) {
  const keyOf = (h: SeriesHit) => volumesKey(h.name);
  const nativeKeyOf = (h: SeriesHit) => `${volumesKey(h.name)}:native`;
  // (and the books found under its author's name: seriesService.ts)
  const authorKeyOf = (h: SeriesHit) => `${volumesKey(h.name)}:author`;
  const sizes = await priceQueries
    .getSavedListSizes(
      hits.flatMap((h) => [keyOf(h), nativeKeyOf(h), authorKeyOf(h)]),
    )
    .catch(() => null);
  // the database down: the row as AniList has it rather than an empty one
  if (!sizes) return hits.slice(0, TRENDING_SHOWN);
  const books = (h: SeriesHit) =>
    (sizes.get(keyOf(h))?.size ?? 0) +
    (sizes.get(nativeKeyOf(h))?.size ?? 0) +
    (sizes.get(authorKeyOf(h))?.size ?? 0) +
    (trendingFound.get(h.name)?.books ?? 0);
  const checked = (h: SeriesHit) => {
    const found = trendingFound.get(h.name);
    return found
      ? found.books > 0 || Date.now() - found.at < TRENDING_RECHECK_MS
      : sizes.has(keyOf(h)) && (sizes.get(keyOf(h))?.size ?? 0) > 0;
  };
  const unchecked = hits
    .filter((h) => !checked(h) && !checkingTrending.has(h.name))
    .slice(0, TRENDING_CHECKS_PER_VISIT);
  void (async () => {
    for (const h of unchecked) {
      checkingTrending.add(h.name);
      const series = await getSeries(h.name).catch(() => null);
      if (series)
        trendingFound.set(h.name, {
          at: Date.now(),
          books: series.volumes.length,
        });
      checkingTrending.delete(h.name);
    }
  })();
  return hits.filter((h) => books(h) > 0).slice(0, TRENDING_SHOWN);
}

// the /deals page: volumes now well under their usual new price, the same
// believable price each volume's page shows (a fake one never headlines),
// each with its series (for the page's genre filter, and for which are on a
// reader's shelf) and its series' cover for one without its own. Worked out
// at most every few minutes, as the prices under it are (priceLists.ts)
const DEALS_MOST = 240;
const DEALS_MS = 5 * 60 * 1000;
// series with nothing saved about them yet, looked up after answering a few
// at a time, so their genre and cover are there next time
const DEAL_LOOKUPS_PER_VISIT = 6;
const lookingUpDeals = new Set<string>();
let dealsPage: { at: number; deals: Promise<DealCard[]> } | null = null;

export type DealCard = {
  isbn13: string;
  title: string;
  volume: number | null;
  series: string;
  genres: string[];
  coverUrl: string | null;
  seriesCoverUrl: string | null;
  // what a reader pays: the price, plus eBay's shipping (prices/shipping.ts)
  priceCents: number;
  // the eBay shipping in that (0: free); null at other stores
  shippingCents: number | null;
  avgCents: number;
  // when that store's price was checked
  checkedAt: Date;
  // the store with that price and its link (our affiliate one where we
  // have it): a deal's card opens it. Null when no link is known
  store: string | null;
  url: string | null;
  affiliate: boolean;
};

// the deals worked out again at the next ask (an owner's edit)
export const forgetDeals = () => {
  forgetDealPrices();
  dealsPage = null;
  highlightsPage = null;
};

export function getDealsPage(): Promise<DealCard[]> {
  if (dealsPage && Date.now() - dealsPage.at < DEALS_MS) return dealsPage.deals;
  const deals = workOutDeals();
  dealsPage = { at: Date.now(), deals };
  // a failed one is dropped, unless a newer one has taken its place
  deals.catch(() => {
    if (dealsPage?.deals === deals) dealsPage = null;
  });
  return deals;
}

// worked out again in the background, put in place once ready, so nobody
// waits on it (startPageWarmer)
function rewarmDeals() {
  const deals = workOutDeals();
  deals.then(() => (dealsPage = { at: Date.now(), deals })).catch(() => {});
  return deals;
}

async function workOutDeals(): Promise<DealCard[]> {
  const rows = await priceQueries.getDeals(DEALS_MOST * 2);
  // the store offer behind each price (believable ones only, as each volume's
  // page shows): its price, its link and when it was checked
  const offers = await priceQueries.getKnownOffers(
    rows.map((r) => r.isbn13.trim()),
    "us",
    true,
  );
  const deals = rows
    // one the owner kept off the deals (owner/ownerPrices.ts)
    .filter((r) => !dealHidden(r.isbn13))
    .flatMap((r) => {
      const offer = offers.get(r.isbn13.trim());
      const priceCents = offer ? deliveredCents(offer) : null;
      if (!offer || priceCents === null) return [];
      // the usual price for this kind of store (priceLists.ts)
      const avgCents =
        isEbayStore(offer.store) === r.onEbay ? r.avgCents : r.otherAvgCents;
      return avgCents !== null &&
        dealStillShown(offer.fetchedAt) &&
        isDealPrice(priceCents, avgCents)
        ? [{ ...r, priceCents, avgCents, offer }]
        : [];
    })
    .sort((a, b) => a.priceCents / a.avgCents - b.priceCents / b.avgCents)
    .slice(0, DEALS_MOST);
  const names = [...new Set(deals.map((r) => seriesOfBook(r.title)))];
  const infos = await savedSeriesInfos(names).catch(
    () => new Map<string, SeriesInfo>(),
  );
  lookUpLater(names.filter((n) => !infos.has(n)));
  return deals.map((r) => {
    const series = seriesOfBook(r.title);
    const info = infos.get(series);
    return {
      isbn13: r.isbn13.trim(),
      title: r.title,
      volume: titleVolume(r.title),
      series,
      genres: info?.genres ?? [],
      coverUrl: r.coverUrl,
      seriesCoverUrl: info?.coverUrl ?? null,
      priceCents: r.priceCents,
      avgCents: r.avgCents,
      checkedAt: r.offer.fetchedAt,
      ...dealLink(r.offer, r.isbn13.trim()),
    };
  });
}

// a deal's store and link: the offer behind its price
function dealLink(offer: CurrentRow, isbn13: string) {
  const url = affiliateOfferUrl(offer, isbn13);
  return {
    store: offer.store,
    url,
    affiliate: isAffiliateUrl(url),
    shippingCents: isEbayStore(offer.store) ? offer.shippingCents! : null,
  };
}

function lookUpLater(names: string[]) {
  const next = names
    .filter((n) => !lookingUpDeals.has(n))
    .slice(0, DEAL_LOOKUPS_PER_VISIT);
  void (async () => {
    for (const name of next) {
      lookingUpDeals.add(name);
      await getSeriesInfo(name).catch(() => null);
      lookingUpDeals.delete(name);
    }
  })();
}

// the deals whose series is on this reader's shelf (the /deals page's "On my
// shelf"), found as a volume's page finds its series there (/api/manga/match):
// a light novel only finds the novel, the manga only the manga
// `owned`: of those, the ones whose volume they own already, so the page can
// say "Yours" rather than offer it as a deal to buy again
// `first`: the few to show first in the home page's deals row (shelfDeals.ts)
export async function dealsOnShelf(
  shelf: (Parameters<typeof priceName>[0] & DealShelfRow)[],
): Promise<{ isbns: string[]; owned: string[]; first: DealCard[] }> {
  const deals = await getDealsPage();
  const names = [...new Set(deals.map((d) => d.series))];
  const named = shelf.map((m) => ({ ...m, name: priceName(m) }));
  const onShelf = new Map<string, (typeof named)[number]>();
  await Promise.all(
    names.map(async (name) => {
      const mine = named.filter(
        (m) => Boolean(m.lightNovel) === isNovelName(name),
      );
      const found = await findOnShelf(mine, name).catch(() => null);
      if (found) onShelf.set(name, found);
    }),
  );
  const theirs = deals.filter((d) => onShelf.has(d.series));
  const first = firstDeals(
    theirs.map((d) => ({
      deal: {
        isbn13: d.isbn13,
        volume: d.volume,
        isEdition: Boolean(editionOfTitle(d.title)),
      },
      manga: onShelf.get(d.series)!,
    })),
  );
  return {
    first: first.map((isbn) => theirs.find((d) => d.isbn13 === isbn)!),
    isbns: theirs.map((d) => d.isbn13),
    // an edition's book (VIZBIG 3) is numbered as a book, not by the
    // volumes it holds (7-9): its number says nothing of what they own, so
    // it's never called theirs from it
    owned: theirs
      .filter(
        (d) =>
          d.volume != null &&
          !editionOfTitle(d.title) &&
          owns(onShelf.get(d.series)!, d.volume),
      )
      .map((d) => d.isbn13),
  };
}

const HOME_DEALS = 8;
// the next ones after them, for a signed-in reader's row: deals on volumes
// they own are left out there, and these fill their places (client
// lib/dealsShown.ts). Apart from `deals`, so older app builds show 8 as before
const HOME_DEALS_SPARE = 16;

// the home page's rows, kept 5 minutes like the deals (and worked out again
// in the background before then: startPageWarmer)
const HIGHLIGHTS_MS = 5 * 60 * 1000;
let highlightsPage: {
  at: number;
  rows: ReturnType<typeof workOutHighlights>;
} | null = null;
export function getHighlights() {
  if (highlightsPage && Date.now() - highlightsPage.at < HIGHLIGHTS_MS)
    return highlightsPage.rows;
  const rows = workOutHighlights();
  highlightsPage = { at: Date.now(), rows };
  // a failed one is dropped, unless a newer one has taken its place
  rows.catch(() => {
    if (highlightsPage?.rows === rows) highlightsPage = null;
  });
  return rows;
}

// The deals page and the home page's rows took over a second to work out
// when nobody had asked in five minutes (1.7s and 1.2s against 0.1s). They're
// worked out again every 4 minutes, the new answer put in place once it's
// ready, so a visitor always finds one waiting
const WARM_EVERY_MS = 4 * 60 * 1000;
export function startPageWarmer() {
  const failed = (e: Error) =>
    console.error("warming the price pages:", e.message);
  const warmHighlights = () => {
    const rows = workOutHighlights();
    return rows.then(() => {
      highlightsPage = { at: Date.now(), rows };
    });
  };
  // the deals first (the home page's deals row is their top), then the
  // home page's rows, even when the deals failed. One warming at a time: one
  // still going when the next is due (the catalogs slow) lets that one go
  // It runs as a background job, under its own name (callLog.ts): nobody is
  // waiting on it, so its catalog lookups go after the ones a person is
  // waiting on (sources/openLibrary.ts), and its Google Books calls count as
  // the background's, not visitors' share
  let warming = false;
  const run = () => {
    if (warming) return;
    warming = true;
    void asBackground(
      () =>
        rewarmDeals()
          .catch(failed)
          .then(warmHighlights)
          .catch(failed)
          // kept an hour: after a restart nobody waits for it
          .then(() => getCheapSeries())
          .catch(failed),
      "page warmer",
    ).finally(() => {
      warming = false;
    });
  };
  setTimeout(run, 30_000).unref();
  setInterval(run, WARM_EVERY_MS).unref();
}

// the hand-picked series first (popularPicks.ts), then AniList's trending
// ones to fill the row, each only once
async function popularRow() {
  const [picked, trending] = await Promise.all([
    pickedPopular().catch(() => []),
    getTrending(),
  ]);
  const seen = new Set<string>();
  const row = [...picked, ...trending].filter((hit) => {
    if (seen.has(hit.slug)) return false;
    seen.add(hit.slug);
    return true;
  });
  return withEnglishBooks(row);
}

async function workOutHighlights() {
  const [trending, latest] = await Promise.all([
    popularRow(),
    priceQueries.getRecentBestPrices(40),
  ]);
  // the same believable price the volume's own page shows, so a fake one can't
  // headline as a deal
  const known = await priceQueries.getKnownPrices(
    latest.map((r) => r.isbn13.trim()),
  );
  const recent = latest.flatMap((r) => {
    const price = known.get(r.isbn13.trim());
    return price ? [{ ...r, priceCents: price.priceCents }] : [];
  });
  // the deals row is the top of the deals page, a few to a series as there
  // (client lib/topDeals.ts), so the two agree
  const topDeals = fewOfASeries(
    await getDealsPage().catch(() => []),
    (d) => d.series,
    DEALS_OF_A_SERIES,
  );
  const dealRows = topDeals.slice(0, HOME_DEALS);
  const moreDealRows = topDeals.slice(
    HOME_DEALS,
    HOME_DEALS + HOME_DEALS_SPARE,
  );
  const recentRows = recent.slice(0, 12);

  // each series' AniList cover, shown when a volume has no US cover of its
  // own. Cached a week, and a series AniList can't find just goes without
  const names = [...new Set(recentRows.map((r) => seriesOfBook(r.title)))];
  const infos = await Promise.all(
    names.map((name) => getSeriesInfo(name).catch(() => null)),
  );
  const seriesCovers = new Map(
    names.map((name, i) => [name, infos[i]?.coverUrl ?? null]),
  );

  const toCard = (r: (typeof recent)[number]) => ({
    isbn13: r.isbn13.trim(),
    title: r.title,
    volume: titleVolume(r.title),
    coverUrl: r.coverUrl,
    seriesCoverUrl: seriesCovers.get(seriesOfBook(r.title)) ?? null,
    priceCents: r.priceCents,
    avgCents: r.avgCents,
    checkedAt: r.fetchedAt,
  });
  return {
    trending,
    deals: dealRows,
    moreDeals: moreDealRows,
    recent: recentRows.map(toCard),
  };
}

// ---------- the About page's count ----------

// How many volumes have a price found in the last 30 days, US or Canada:
// "12,345 volumes priced". A real in-stock price, not just a look (a store
// saying "we don't have it" is a look). Only recent ones, so it stays true
// as old prices age out (priceAge.ts). Worked out at most once an hour
const PRICED_COUNT_MS = 60 * 60_000;
let pricedCount: { at: number; volumes: number } | null = null;

export async function getPricedCount(now = Date.now()) {
  if (pricedCount && now - pricedCount.at < PRICED_COUNT_MS)
    return pricedCount.volumes;
  const since = new Date(now - SHOWN_FOR_MS);
  const rows = await prisma.$queryRaw<{ volumes: bigint }[]>`
    SELECT COUNT(*) AS volumes FROM (
      SELECT isbn13 FROM price_samples
      WHERE fetched_at > ${since} AND in_stock
      UNION
      SELECT isbn13 FROM ca_price_samples
      WHERE fetched_at > ${since} AND in_stock
    ) priced
  `;
  pricedCount = { at: now, volumes: Number(rows[0]?.volumes ?? 0) };
  return pricedCount.volumes;
}
