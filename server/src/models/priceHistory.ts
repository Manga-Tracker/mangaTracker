// What prices have been over time: a volume's history, its usual price, and
// the cheapest copy known now. Part of the price queries (priceQueries.ts
// lists the parts).
import { prisma } from "../config/prisma.js";
import {
  dropUnlikelyNew,
  unlikelyNewTest,
} from "../prices/stores/retailers.js";
import type { Offer } from "../prices/types.js";
import {
  type PriceKind,
  type KindHistory,
  type PriceHistory,
  type CurrentRow,
  type StoredOffer,
  currentOf,
  currentRows,
  shownCopies,
  lookedAt,
  groupBy,
} from "./priceBooks.js";
import {
  shownSamples,
  tablesOf,
  withoutEbayShipping,
  type Country,
} from "./priceTables.js";
import { isHiddenRow } from "../prices/canada/canadaLinks.js";
import { SHOWN_FOR_MS, stillShown } from "./priceAge.js";
import { NO_NEW_FOR_DAYS, type NewSightings } from "../prices/hardToFind.js";
import { deliveredCents, isEbayStore } from "../prices/shipping.js";

// samples saved before a rule changed, that it would have kept out: each is judged
// against the other copies in its own check, the same way a new check is
async function getUnbelievableSampleIds(
  isbn13: string,
  median: number | null | undefined,
  country: Country,
) {
  const [rows, usual] = await Promise.all([
    prisma.$queryRaw<(StoredOffer & { id: string; source: string | null })[]>`
      SELECT id::text AS id, store, format, condition, price_cents AS "priceCents",
             currency, in_stock AS "inStock", url, fetched_at AS "fetchedAt",
             source
      FROM ${tablesOf(country).samples}
      WHERE isbn13 = ${isbn13} AND in_stock
    `,
    median !== undefined ? median : getNewPriceMedian(isbn13, country),
  ]);
  const checks = groupBy(rows, (row) => new Date(row.fetchedAt).getTime());
  return [...checks.values()].flatMap((check) => {
    const unlikely = unlikelyNewTest(check, usual);
    // a Google Shopping row that can't send people straight to the store
    // (saved before that rule, 2026-12-04): never shown, so never counted
    return check
      .filter((row) => unlikely(row) || isHiddenRow(row, country))
      .map((row) => row.id);
  });
}

// everything we've seen for one volume, worked out from the stored samples
// every time (they're the only record, so the numbers can't drift from
// them). Each kind of copy gets its own lowest, highest and median across
// every in-stock price at every check; mixing them would compare a $5
// ebook with a $25 collector's copy
// `median`: the volume's usual new price, if the caller already has it
export async function getPriceHistory(
  isbn13: string,
  median?: number | null,
  country: Country = "us",
): Promise<PriceHistory> {
  const samples = tablesOf(country).samples;
  const ignored = await getUnbelievableSampleIds(isbn13, median, country);
  const [kinds, checks] = await Promise.all([
    prisma.$queryRaw<KindHistory[]>`
      WITH s AS (
        SELECT
          CASE WHEN format = 'ebook' THEN 'ebook'
               WHEN condition = 'new' THEN 'new'
               ELSE 'marketplace' END AS kind,
          price_cents AS p, fetched_at AS at, store
        FROM ${samples}
        -- box sets and omnibuses are other products: not this volume's history
        WHERE isbn13 = ${isbn13} AND in_stock AND format NOT IN ('set', 'omnibus')
          AND id::text <> ALL(${ignored}::text[])
      )
      SELECT
        kind,
        COUNT(*)::int AS "listings",
        (ARRAY_AGG(p ORDER BY p ASC, at ASC))[1]::int AS "lowCents",
        (ARRAY_AGG(at ORDER BY p ASC, at ASC))[1] AS "lowAt",
        (ARRAY_AGG(store ORDER BY p ASC, at ASC))[1] AS "lowStore",
        (ARRAY_AGG(p ORDER BY p DESC, at ASC))[1]::int AS "highCents",
        (ARRAY_AGG(at ORDER BY p DESC, at ASC))[1] AS "highAt",
        (ARRAY_AGG(store ORDER BY p DESC, at ASC))[1] AS "highStore",
        ROUND(percentile_cont(0.5) WITHIN GROUP (ORDER BY p))::int AS "medianCents"
      FROM s
      GROUP BY kind
    `,
    prisma.$queryRaw<Omit<PriceHistory, "kinds">[]>`
      SELECT COUNT(DISTINCT fetched_at)::int AS "checks",
             MIN(fetched_at) AS "since", MAX(fetched_at) AS "lastSeen"
      FROM ${samples}
      WHERE isbn13 = ${isbn13} AND in_stock AND id::text <> ALL(${ignored}::text[])
    `,
  ]);
  const order: PriceKind[] = ["new", "marketplace", "ebook"];
  return {
    ...checks[0]!,
    kinds: kinds.sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind)),
  };
}

// the median of a volume's believable new print prices so far, for judging
// a new check's prices before they're stored. Null with no history yet
export async function getNewPriceMedian(
  isbn13: string,
  country: Country = "us",
): Promise<number | null> {
  const rows = await prisma.$queryRaw<{ median: number | null }[]>`
    SELECT ROUND(percentile_cont(0.5) WITHIN GROUP (ORDER BY price_cents))::int AS "median"
    FROM ${tablesOf(country).samples}
    WHERE isbn13 = ${isbn13} AND in_stock AND condition = 'new' AND format = 'print'
      AND ${withoutEbayShipping} AND ${shownSamples(country)}
  `;
  return rows[0]?.median ?? null;
}

// each volume's usual new print price (the median of every one saved), the
// yardstick for a "new" price too far off to believe
export async function newMedians(isbns: string[], country: Country) {
  const rows = await prisma.$queryRaw<{ isbn13: string; median: number }[]>`
    SELECT isbn13,
           ROUND(percentile_cont(0.5) WITHIN GROUP (ORDER BY price_cents))::int AS median
    FROM ${tablesOf(country).samples}
    WHERE isbn13 = ANY(${isbns}::text[])
      AND in_stock AND condition = 'new' AND format = 'print'
      AND ${withoutEbayShipping} AND ${shownSamples(country)}
    GROUP BY isbn13
  `;
  return new Map(rows.map((u) => [u.isbn13.trim(), u.median]));
}

// What a volume has gone for: the median of every in-stock print price ever
// recorded for it, used and new apart, so a price never goes stale (a check
// that finds nothing doesn't wipe it, and each look adds to it). The last 12
// months win when there are any: a price from years ago is only the fallback.
// For the shelf tools (collector/); database only
export type RecordedPrice = { used: number | null; new: number | null };
export async function getRecordedMedians(
  isbns: string[],
  country: Country = "us",
): Promise<Map<string, RecordedPrice>> {
  if (!isbns.length) return new Map();
  const rows = await prisma.$queryRaw<
    (Offer & { isbn13: string; fetchedAt: Date })[]
  >`
    SELECT isbn13, store, format, condition, price_cents AS "priceCents",
           currency, in_stock AS "inStock", url, fetched_at AS "fetchedAt"
    FROM ${tablesOf(country).samples}
    WHERE isbn13 = ANY(${isbns}::text[]) AND in_stock AND format = 'print'
      AND ${shownSamples(country)}
  `;
  const yearAgo = Date.now() - 365 * 24 * 60 * 60 * 1000;
  const mid = (cents: number[]) => {
    if (!cents.length) return null;
    const sorted = [...cents].sort((a, b) => a - b);
    const m = Math.floor(sorted.length / 2);
    return sorted.length % 2
      ? sorted[m]!
      : Math.round((sorted[m - 1]! + sorted[m]!) / 2);
  };
  const out = new Map<string, RecordedPrice>();
  for (const [isbn, samples] of groupBy(rows, (r) => r.isbn13.trim())) {
    // each check's "new" prices held to the believable-price rule first, as
    // the price pages hold them: one collector's edition or mislabelled row
    // mustn't move what a volume goes for
    const usual = mid(
      samples.filter((s) => s.condition === "new").map((s) => s.priceCents),
    );
    const kept = [
      ...groupBy(samples, (s) => String(s.fetchedAt.getTime())).values(),
    ].flatMap((check) => dropUnlikelyNew(check, usual));
    const pick = (cond: (s: (typeof kept)[number]) => boolean) => {
      const all = kept.filter(cond);
      const recent = all.filter((s) => s.fetchedAt.getTime() > yearAgo);
      return mid((recent.length ? recent : all).map((s) => s.priceCents));
    };
    out.set(isbn, {
      used: pick((s) => s.condition !== "new"),
      new: pick((s) => s.condition === "new"),
    });
  }
  return out;
}

// the cheapest new and the cheapest used print copy in stock among each
// volume's prices now, with the store and link: for the shelf tools
// (collector/). The same believable-price rule as getKnownPrices; database
// only, never a lookup
export type CheapestCopy = {
  // what a reader pays: the price, plus eBay's shipping (prices/shipping.ts)
  cents: number;
  // the shipping in that, on an eBay copy (0: free); absent at other stores
  shippingCents?: number;
  store: string;
  url: string | null;
  // when its own store was last asked: the date to show beside this price
  checkedAt: Date;
  // its link pays us: set where the link is made (collector.ts tagged)
  affiliate?: boolean;
};
// `fromStore`: only copies at stores it says yes to (a buy button names a
// store readers know); every store when it's left out. `checkedSince`: only
// copies asked about since then (an alert tells only a price asked lately,
// so an older, cheaper copy mustn't hide a fresh one)
export async function getCheapestCopies(
  isbns: string[],
  fromStore: (store: string) => boolean = () => true,
  country: Country = "us",
  checkedSince: Date | null = null,
  // how old a price may be (priceAge.ts)
  forMs = SHOWN_FOR_MS,
): Promise<
  Map<string, { new: CheapestCopy | null; used: CheapestCopy | null }>
> {
  const out = new Map<
    string,
    { new: CheapestCopy | null; used: CheapestCopy | null }
  >();
  if (!isbns.length) return out;
  const [rows, looked, usual] = await Promise.all([
    currentRows(isbns, country),
    lookedAt(isbns, country),
    newMedians(isbns, country),
  ]);
  // by what a reader pays; an eBay copy whose shipping isn't known can't be
  // the cheapest, since its real cost isn't known
  const cheapest = (offers: CurrentRow[]): CheapestCopy | null => {
    let best: CurrentRow | null = null;
    let bestPaid = Infinity;
    for (const offer of offers) {
      const paid = deliveredCents(offer);
      if (paid !== null && paid < bestPaid) [best, bestPaid] = [offer, paid];
    }
    if (!best) return null;
    return {
      cents: bestPaid,
      ...(isEbayStore(best.store) && { shippingCents: best.shippingCents! }),
      store: best.store,
      url: best.url,
      checkedAt: new Date(best.fetchedAt),
    };
  };
  for (const [isbn, group] of groupBy(rows, (row) => row.isbn13.trim())) {
    const copies = shownCopies(
      currentOf(group, looked.get(isbn), country),
      usual.get(isbn),
      country,
    ).filter(
      (o) =>
        o.inStock &&
        o.format === "print" &&
        fromStore(o.store) &&
        // too old to show (priceAge.ts)
        stillShown(o.fetchedAt, Date.now(), forMs) &&
        (!checkedSince || new Date(o.fetchedAt) >= checkedSince),
    );
    out.set(isbn, {
      new: cheapest(copies.filter((o) => o.condition === "new")),
      used: cheapest(copies.filter((o) => o.condition !== "new")),
    });
  }
  return out;
}

// the cheapest new print price from each volume's latest check, for showing
// prices on series pages and shelves without fetching anything
export async function getKnownPrices(
  isbns: string[],
  country: Country = "us",
): Promise<Map<string, { priceCents: number; checkedAt: Date }>> {
  if (!isbns.length) return new Map();
  const [rows, looked, checks, usual] = await Promise.all([
    currentRows(isbns, country),
    lookedAt(isbns, country),
    // "checked": the oldest of each volume's source checks still young
    // enough to show, as on its page
    prisma.$queryRaw<{ isbn13: string; oldest: Date }[]>`
      SELECT isbn13, MIN(checked_at) AS oldest FROM ${tablesOf(country).checks}
      WHERE isbn13 = ANY(${isbns}::text[])
        AND checked_at > ${new Date(Date.now() - SHOWN_FOR_MS)}
      GROUP BY isbn13
    `,
    newMedians(isbns, country),
  ]);
  const usualOf = usual;
  const checkedAt = new Map(
    checks.map((c) => [c.isbn13.trim(), new Date(c.oldest)] as const),
  );
  const known = new Map<string, { priceCents: number; checkedAt: Date }>();
  for (const [isbn, group] of groupBy(rows, (row) => row.isbn13.trim())) {
    // checks saved before a rule changed still get held to it
    // the cheapest new print copy, by what a reader pays, of those shown
    const paid = shownCopies(
      // too old to show: not a price to put on a page (priceAge.ts)
      currentOf(group, looked.get(isbn), country).filter((o) =>
        stillShown(o.fetchedAt),
      ),
      usualOf.get(isbn),
      country,
    )
      .filter((o) => o.condition === "new" && o.format === "print")
      .map(deliveredCents)
      .filter((cents) => cents !== null);
    const priceCents = paid.length ? Math.min(...paid) : null;
    // a volume priced only by the owner (owner/ownerPrices.ts) has no
    // check: it's as of now
    const at =
      checkedAt.get(isbn) ??
      (group.some((r) => r.source === "owner") ? new Date() : undefined);
    if (priceCents !== null && at)
      known.set(isbn, { priceCents, checkedAt: at });
  }
  return known;
}

// the store offer behind each volume's known price (getKnownPrices): the
// same pick, so the store and the price always agree. The /deals page links
// a deal straight to it
export async function getKnownOffers(
  isbns: string[],
  country: Country = "us",
  // only copies in stock: a sold-out one that's cheaper isn't a deal
  inStockOnly = false,
  // how old a price may be (priceAge.ts)
  forMs = SHOWN_FOR_MS,
): Promise<Map<string, CurrentRow>> {
  if (!isbns.length) return new Map();
  const [rows, looked, usual] = await Promise.all([
    currentRows(isbns, country),
    lookedAt(isbns, country),
    newMedians(isbns, country),
  ]);
  const offers = new Map<string, CurrentRow>();
  for (const [isbn, group] of groupBy(rows, (row) => row.isbn13.trim())) {
    const shown = currentOf(group, looked.get(isbn), country).filter((o) =>
      stillShown(o.fetchedAt, Date.now(), forMs),
    );
    // by what a reader pays, as getKnownPrices picks
    const cheapest = shownCopies(shown, usual.get(isbn), country)
      .filter((o) => o.condition === "new" && o.format === "print")
      .filter((o) => deliveredCents(o) !== null)
      .filter((o) => o.inStock || !inStockOnly)
      .sort(
        (x, y) =>
          deliveredCents(x)! - deliveredCents(y)! ||
          Number(isEbayStore(x.store)) - Number(isEbayStore(y.store)),
      )[0];
    if (cheapest) offers.set(isbn, cheapest);
  }
  return offers;
}

export type RecentPrice = {
  isbn13: string;
  title: string;
  coverUrl: string | null;
  priceCents: number;
  fetchedAt: Date;
  avgCents: number;
  samples: number;
};

// for each volume: the last time a store had it new, in print and in stock,
// and how many stores (ebooks aside) looked at it in the last month. What
// "Hard to find new" goes by (prices/hardToFind.ts). Database only
export async function getNewSightings(
  isbns: string[],
  country: Country = "us",
): Promise<Map<string, NewSightings>> {
  const out = new Map<string, NewSightings>();
  if (!isbns.length) return out;
  const { samples, checks } = tablesOf(country);
  const since = new Date(Date.now() - NO_NEW_FOR_DAYS * 24 * 60 * 60 * 1000);
  const [news, looks] = await Promise.all([
    prisma.$queryRaw<{ isbn13: string; last: Date }[]>`
      SELECT isbn13, MAX(fetched_at) AS last FROM ${samples}
      WHERE isbn13 = ANY(${isbns}::text[])
        AND condition = 'new' AND format = 'print' AND in_stock
        AND ${shownSamples(country)}
      GROUP BY isbn13
    `,
    prisma.$queryRaw<{ isbn13: string; stores: bigint }[]>`
      SELECT isbn13, COUNT(DISTINCT source) AS stores FROM ${checks}
      WHERE isbn13 = ANY(${isbns}::text[])
        AND checked_at >= ${since} AND source <> 'ebooks'
      GROUP BY isbn13
    `,
  ]);
  const lastNew = new Map(news.map((row) => [row.isbn13.trim(), row.last]));
  for (const row of looks)
    out.set(row.isbn13.trim(), {
      lastNewAt: lastNew.get(row.isbn13.trim()) ?? null,
      storesLooked: Number(row.stores),
    });
  return out;
}
