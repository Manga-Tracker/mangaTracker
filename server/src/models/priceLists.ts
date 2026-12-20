// The lists the price home and the deals page show: recently checked
// volumes and the ones well under their usual price. Part of the price
// queries (priceQueries.ts lists the parts).
import { prisma } from "../config/prisma.js";
import { Prisma } from "../../generated/prisma/client.js";
import { isEbayStore } from "../prices/shipping.js";
import { type RecentPrice } from "./priceHistory.js";
import {
  deliveredSql,
  shownSamples,
  knownShopSql,
  tablesOf,
  withoutEbayShipping,
  type Country,
} from "./priceTables.js";

// recently checked volumes with their latest best price and their average,
// so the price home page can show deals and recent checks for free
// it reads every saved price, and the home page asks on each load: kept a few
// minutes
const RECENT_MS = 5 * 60 * 1000;
const recent = new Map<number, { at: number; rows: Promise<RecentPrice[]> }>();
export function getRecentBestPrices(limit = 40): Promise<RecentPrice[]> {
  const hit = recent.get(limit);
  if (hit && Date.now() - hit.at < RECENT_MS) return hit.rows;
  const rows = queryRecentBestPrices(limit);
  recent.set(limit, { at: Date.now(), rows });
  // a failure isn't kept
  rows.catch(() => recent.delete(limit));
  return rows;
}

async function queryRecentBestPrices(limit: number): Promise<RecentPrice[]> {
  return prisma.$queryRaw<RecentPrice[]>`
    -- each check's cheapest new print copy, and whether the check went past
    -- the free sources (eBay, Books-A-Million, Better World Books: they alone
    -- look again every few days)
    WITH best AS (
      SELECT isbn13, fetched_at, MIN(price_cents) AS p,
             bool_or(source IS NULL OR source NOT IN ('ebay', 'books-a-million', 'better-world-books')) AS full_check
      FROM price_samples
      WHERE condition = 'new' AND format = 'print' AND ${withoutEbayShipping}
        AND ${shownSamples("us")}
      GROUP BY isbn13, fetched_at
    ),
    -- each volume's cheapest new print copy among its prices now (each
    -- source group's last check)
    latest AS (
      -- dated by the oldest of its source checks, as its page says "checked",
      -- so eBay or Books-A-Million looking again every few days doesn't move
      -- it to the top
      SELECT ps.isbn13,
             (SELECT MIN(s2.checked_at) FROM price_source_checks s2
               WHERE s2.isbn13 = ps.isbn13) AS fetched_at,
             MIN(ps.price_cents) AS p
      FROM price_source_checks sc
      JOIN price_samples ps
        ON ps.isbn13 = sc.isbn13 AND ps.source = sc.source
       AND ps.fetched_at = sc.checked_at
      WHERE ps.condition = 'new' AND ps.format = 'print'
        AND ${shownSamples("us", "ps")}
      GROUP BY ps.isbn13
    ),
    -- the usual price: from the full checks, or eBay's when it's all there is
    averages AS (
      SELECT isbn13,
             COALESCE(AVG(p) FILTER (WHERE full_check), AVG(p)) AS avg_p,
             COALESCE(NULLIF(COUNT(*) FILTER (WHERE full_check), 0), COUNT(*))::int AS n
      FROM best GROUP BY isbn13
    )
    SELECT b.isbn13, b.title, b.cover_url AS "coverUrl", l.p::int AS "priceCents",
           l.fetched_at AS "fetchedAt", ROUND(a.avg_p)::int AS "avgCents",
           a.n AS "samples"
    FROM latest l
    JOIN averages a USING (isbn13)
    JOIN books b USING (isbn13)
    -- only US English editions on the price home page
    WHERE l.isbn13 ~ '^(9780|9781|9798)'
      AND b.title !~ '[぀-ヿ一-鿿]'
      -- numbered volumes only: keeps other books that share a name out
      AND b.title ~* 'vol(ume)?[.]?[[:space:]]*[0-9]'
      -- not one only the background pricing has looked at (a reader's
      -- shelf, not a lookup): it shows once someone opens it
      AND NOT EXISTS (
        SELECT 1 FROM price_checks pc
        WHERE pc.isbn13 = l.isbn13 AND 'fill' = ANY(pc.sources)
      )
    ORDER BY l.fetched_at DESC
    LIMIT ${limit}
  `;
}

// volumes whose cheapest new print copy now is well under their usual new
// price (the /deals page): any priced volume, not just recent lookups, as
// long as its price was checked in the last weeks. Biggest discount first.
// Cached a few minutes like the recent ones, since the page asks on every load
const DEALS_MS = 5 * 60 * 1000;
// a fifth off at least: nearer its usual price it's mostly a store's everyday
// one (Books-A-Million's $7.49 on a $9 book), not a deal
const DEAL_SHARE = 0.8;
// the same, for a price checked again after the query (pagesService.ts)
export const isDealPrice = (priceCents: number, usualCents: number) =>
  priceCents <= usualCents * DEAL_SHARE;
// A deal is shown while its price was checked this lately: one eBay copy
// sells, and its link is dead. Older ones are still known, so they're
// checked again (collector/filler.ts dealDue) and can come back
const DEALS_SHOWN_FOR_MS = 7 * 24 * 60 * 60 * 1000;
export const dealStillShown = (checkedAt: Date, now = Date.now()) =>
  now - checkedAt.getTime() <= DEALS_SHOWN_FOR_MS;
const DEALS_KNOWN_DAYS = 21;
// `onEbay`: whether its price is an eBay copy's, which its usual price
// (avgCents) depends on; `otherAvgCents` is the usual price for the other kind
// of store. `source`: the store's group, as price_source_checks has it
export type DealPrice = RecentPrice & {
  onEbay: boolean;
  otherAvgCents: number | null;
  source: string;
};
let deals: { at: number; rows: Promise<DealPrice[]> } | null = null;

export const forgetDealPrices = () => (deals = null);

export function getDeals(limit = 60): Promise<DealPrice[]> {
  if (deals && Date.now() - deals.at < DEALS_MS) return deals.rows;
  const rows = queryDeals(limit);
  deals = { at: Date.now(), rows };
  rows.catch(() => (deals = null));
  return rows;
}

// What a volume usually costs new, in SQL: the one rule for every place that
// says "usually $X" (the Deals page, the weekly email, the phone's price
// drops). `usual` ends with a price for an eBay copy and one for a shop's
// `isbns`: these alone, or every volume
const usualPrices = (country: Country, isbns?: string[]) => Prisma.sql`
    -- by what a reader pays: eBay's shipping counted, an eBay copy whose
    -- shipping isn't known passed over (prices/shipping.ts)
    best AS (
      SELECT isbn13, fetched_at, MIN(${deliveredSql()}) AS p,
             MIN(price_cents) FILTER (WHERE in_stock AND store !~* '^ebay([^a-z]|$)') AS shop_p,
             MIN(price_cents) FILTER (WHERE in_stock AND store !~* '^ebay([^a-z]|$)' AND ${knownShopSql(country)}) AS known_p,
             bool_or(source IS NULL OR source NOT IN ('ebay', 'books-a-million', 'better-world-books')) AS full_check
      FROM ${tablesOf(country).samples}
      WHERE condition = 'new' AND format = 'print' AND ${withoutEbayShipping}
        AND ${shownSamples(country)}
        ${isbns ? Prisma.sql`AND isbn13 = ANY(${isbns}::text[])` : Prisma.empty}
      GROUP BY isbn13, fetched_at
    ),
    averages AS (
      SELECT isbn13, AVG(known_p) AS known_avg,
             AVG(shop_p) AS shop_avg, COUNT(shop_p)::int AS shop_n,
             COALESCE(AVG(p) FILTER (WHERE full_check), AVG(p)) AS avg_p,
             COALESCE(NULLIF(COUNT(p) FILTER (WHERE full_check), 0), COUNT(p))::int AS n
      FROM best GROUP BY isbn13
    ),
    -- The usual price. An eBay copy's is what bookstores ask, at every look
    -- (its own price in the average made a deal wear itself away as it was
    -- looked at again); where no store we know has had it, what its looks
    -- found, from two on. A shop's is what shops asked, from two looks on:
    -- beside one dear eBay seller, or a dear shop Google found, its everyday
    -- price looked like a deal (every Books-A-Million one was)
    settled AS (
      SELECT isbn13, true AS on_ebay, n,
             CASE WHEN known_avg IS NOT NULL THEN known_avg
                  WHEN n >= 2 THEN avg_p END AS avg_p
      FROM averages
      UNION ALL
      SELECT isbn13, false, shop_n, CASE WHEN shop_n >= 2 THEN shop_avg END
      FROM averages
    ),
    -- never more than the cover price, where a trusted book says it
    usual AS (
      SELECT s.isbn13, s.on_ebay, s.n, LEAST(s.avg_p, t.list_cents) AS avg_p
      FROM settled s LEFT JOIN trusted_books t
        ON t.isbn13 = s.isbn13 AND ${country === "us"}
      WHERE s.avg_p IS NOT NULL
    )
`;

// The usual price of each volume, for an eBay copy and for a shop's: which
// one counts goes by the store selling it (usualAt)
export type UsualPrices = { ebay: number | null; shop: number | null };
export async function getUsualPrices(
  isbns: string[],
  country: Country,
): Promise<Map<string, UsualPrices>> {
  if (!isbns.length) return new Map();
  const rows = await prisma.$queryRaw<
    { isbn13: string; onEbay: boolean; cents: number }[]
  >`
    WITH ${usualPrices(country, isbns)}
    SELECT isbn13, on_ebay AS "onEbay", ROUND(avg_p)::int AS cents FROM usual`;
  const usual = new Map<string, UsualPrices>();
  for (const { isbn13, onEbay, cents } of rows) {
    const isbn = isbn13.trim();
    const both = usual.get(isbn) ?? { ebay: null, shop: null };
    usual.set(isbn, { ...both, [onEbay ? "ebay" : "shop"]: cents });
  }
  return usual;
}
export const usualAt = (
  store: string,
  usual: UsualPrices | undefined,
): number | null => usual?.[isEbayStore(store) ? "ebay" : "shop"] ?? null;

async function queryDeals(limit: number): Promise<DealPrice[]> {
  return prisma.$queryRaw<DealPrice[]>`
    WITH ${usualPrices("us")},
    -- each volume's cheapest copy now, with its own store and check: how
    -- old a deal is goes by the price it shows, not by another store's
    latest AS (
      SELECT DISTINCT ON (ps.isbn13) ps.isbn13, ps.fetched_at, ps.source,
             ${deliveredSql("ps")} AS p,
             ps.store ~* '^ebay([^a-z]|$)' AS on_ebay
      FROM price_source_checks sc
      JOIN price_samples ps
        ON ps.isbn13 = sc.isbn13 AND ps.source = sc.source
       AND ps.fetched_at = sc.checked_at
      WHERE ps.condition = 'new' AND ps.format = 'print' AND ps.in_stock
        AND ${deliveredSql("ps")} IS NOT NULL
        AND ${shownSamples("us", "ps")}
      -- (at the same price a shop before eBay, as getKnownOffers picks)
      ORDER BY ps.isbn13, ${deliveredSql("ps")}, on_ebay, ps.fetched_at DESC
    )
    SELECT b.isbn13, b.title, b.cover_url AS "coverUrl", l.p::int AS "priceCents",
           l.fetched_at AS "fetchedAt", ROUND(a.avg_p)::int AS "avgCents",
           a.n AS "samples", l.on_ebay AS "onEbay", l.source,
           ROUND(o.avg_p)::int AS "otherAvgCents"
    FROM latest l
    JOIN usual a ON a.isbn13 = l.isbn13 AND a.on_ebay = l.on_ebay
    LEFT JOIN usual o ON o.isbn13 = l.isbn13 AND o.on_ebay <> l.on_ebay
    JOIN books b ON b.isbn13 = l.isbn13
    WHERE l.isbn13 ~ '^(9780|9781|9798)'
      AND b.title !~ '[぀-ヿ一-鿿]'
      AND b.title ~* 'vol(ume)?[.]?[[:space:]]*[0-9]'
      AND l.p <= a.avg_p * ${DEAL_SHARE}
      AND l.fetched_at > now() - make_interval(days => ${DEALS_KNOWN_DAYS})
    ORDER BY l.p / a.avg_p ASC
    LIMIT ${limit}
  `;
}
