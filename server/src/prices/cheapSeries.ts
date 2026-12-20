// The "Complete series under $60" pages (and $120, $200): finished
// manga whose every volume is in stock new, at a total of the highest budget
// or less. One list for them all: the site keeps what's within the budget
// picked. Saved prices only, so it never sets off a check.
//
// A total is only said when it's whole: every volume out in English, every
// one priced in the last 30 days (models/priceAge.ts) at a store readers
// know. Amazon is left out of it.
import {
  getCheapestCopies,
  type CheapestCopy,
} from "../models/priceHistory.js";
import { isNovelName } from "./lightNovel.js";
import { isRebind } from "./rebinds.js";
import { isEbayStore } from "./shipping.js";
import { knownVolumesBySeries, type KnownVolume } from "./shelfService.js";
import { listKnownSeries } from "./sources/anilist.js";
import { editionOfTitle, slugify } from "./stores/match.js";
import { isKnownShop } from "./stores/storeLinks.js";
import type { SeriesInfo } from "./types.js";
import { titleVolume } from "./volumeNames.js";

// in dollars, each with its own address on the site (client
// src/lib/content/cheapSeries.ts BUDGETS), lowest first
export const CHEAP_SERIES_BUDGETS = [60, 120, 200];
export const CHEAP_SERIES_CENTS = Math.max(...CHEAP_SERIES_BUDGETS) * 100;
// more books than this hardly ever come to $200 new: not worth reading their
// prices (the longest that did in December 2026 had 23)
const MOST_VOLUMES = 25;

export type CheapSeries = {
  name: string;
  coverUrl: string | null;
  volumes: number;
  totalCents: number;
  // some of it is from a store whose shipping isn't in the total (eBay's is)
  shippingExtra: boolean;
  // the day its oldest price was checked
  checkedAt: Date;
};

type Finished = Pick<
  SeriesInfo,
  "name" | "coverUrl" | "volumes" | "status" | "popularityRank" | "score"
>;
type Run = { info: Finished; books: string[][] };

// a plain volume in English: an omnibus's or a deluxe's vol. 1 holds other
// chapters, and another language's ISBN starts with another number
const isSingle = (v: KnownVolume) =>
  /^(9780|9781|9798)/.test(v.isbn13.trim()) &&
  !isRebind(v.isbn13) &&
  !editionOfTitle(v.title);

// any name Amazon goes by, its sellers' too ("Amazon.com - Bookseller")
const isAmazon = (store: string) => /^amazon\b/i.test(store.trim());

// a finished manga's books by volume, each with every ISBN it's known by
// (the publisher's first). Null unless every volume is out in English, or when
// there are more of them than AniList counts: "Vols. 1–4" isn't all of it then
export function wholeRun(
  info: Finished,
  known: KnownVolume[],
  now = new Date(),
): Run | null {
  const count = info.volumes ?? 0;
  if (info.status !== "FINISHED" || count < 2 || count > MOST_VOLUMES)
    return null;
  if (isNovelName(info.name)) return null;
  const today = now.toISOString().slice(0, 10);
  const singles = known.filter(isSingle);
  if (singles.some((v) => (titleVolume(v.title) ?? 0) > count)) return null;
  const books: string[][] = [];
  for (let n = 1; n <= count; n++) {
    const isbns = singles
      .filter((v) => titleVolume(v.title) === n)
      .filter((v) => !v.published || v.published.slice(0, 10) <= today)
      .map((v) => v.isbn13.trim());
    if (!isbns.length) return null;
    books.push(isbns);
  }
  return { info, books };
}

// the runs that can be bought whole for the money, best known first
export function underThePrice(
  runs: Run[],
  copies: Map<string, { new: CheapestCopy | null }>,
  most = CHEAP_SERIES_CENTS,
): CheapSeries[] {
  const found = runs.flatMap(({ info, books }) => {
    const bought = books.map(
      (isbns) =>
        isbns
          .flatMap((isbn) => copies.get(isbn)?.new ?? [])
          .sort((a, b) => a.cents - b.cents)[0],
    );
    // one volume with no price: no total to say
    if (!bought.every((copy) => copy !== undefined)) return [];
    const totalCents = bought.reduce((sum, copy) => sum + copy.cents, 0);
    if (totalCents > most) return [];
    return [
      {
        info,
        series: {
          name: info.name,
          coverUrl: info.coverUrl,
          volumes: books.length,
          totalCents,
          shippingExtra: bought.some((copy) => !isEbayStore(copy.store)),
          checkedAt: new Date(
            Math.min(...bought.map((copy) => copy.checkedAt.getTime())),
          ),
        },
      },
    ];
  });
  return found
    .sort(
      (a, b) =>
        (a.info.popularityRank ?? Infinity) -
          (b.info.popularityRank ?? Infinity) ||
        (b.info.score ?? 0) - (a.info.score ?? 0) ||
        a.series.totalCents - b.series.totalCents,
    )
    .map(({ series }) => series);
}

const KEPT_MS = 60 * 60_000;
// with the work failing, an answer older than this isn't given any more
const TOO_OLD_MS = 24 * 60 * 60_000;
let kept: { at: number; series: Promise<CheapSeries[]> } | null = null;
let working: Promise<CheapSeries[]> | null = null;
export const forgetCheapSeries = () => {
  kept = null;
};

// worked out at most once an hour. An old answer is given while the new one
// is worked out, so only the first reader after a restart waits
export function getCheapSeries(now = Date.now()): Promise<CheapSeries[]> {
  if (kept && now - kept.at < KEPT_MS) return kept.series;
  if (!working) {
    const series = workOut();
    working = series;
    series
      .then(() => (kept = { at: now, series }))
      .catch((e: Error) => console.error(`cheap series: ${e.message}`))
      .finally(() => (working = null));
  }
  return kept && now - kept.at < TOO_OLD_MS ? kept.series : working;
}

async function workOut() {
  const [series, bySeries] = await Promise.all([
    listKnownSeries(),
    knownVolumesBySeries(),
  ]);
  const runs = series.flatMap(
    (info) =>
      wholeRun(info, [...(bySeries.get(slugify(info.name))?.values() ?? [])]) ??
      [],
  );
  const copies = await getCheapestCopies(
    [...new Set(runs.flatMap((run) => run.books.flat()))],
    (store) => isKnownShop(store) && !isAmazon(store),
  );
  return underThePrice(runs, copies);
}
